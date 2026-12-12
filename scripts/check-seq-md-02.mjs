import { spawn, spawnSync } from "node:child_process";
import http from "node:http";
import { chromium } from "playwright";
import { createAssetMarkdownIt, findMissingAssetLines } from "../src/assetResolverPlugin.js";
import { editMarkdown, findMatches } from "../src/editorCommands.js";
import { COLOR_PATTERN_OPTIONS } from "../src/hasm_color_pattern/src/index.js";

const root = process.cwd();
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const targetUrl = "http://127.0.0.1:4174/?eval=md02";
const GREEN = "\x1b[32m";
const RED = "\x1b[31m";
const RESET = "\x1b[0m";
const results = [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function record(id, name, check) {
  try {
    await check();
    results.push({ id, name, pass: true, detail: "" });
  } catch (error) {
    results.push({ id, name, pass: false, detail: error.stack || String(error) });
  }
}

async function checkResolverContract() {
  await record("TC-MD-02-EDIT-001", "Markdown transformations and literal search", () => {
    const bold = editMarkdown("before text after", 7, 11, "bold");
    assert(bold.text === "before **text** after" && bold.start === 9 && bold.end === 13, "bold selection was not preserved");
    assert(editMarkdown(bold.text, bold.start, bold.end, "bold").text === "before text after", "bold did not toggle off");
    assert(editMarkdown("a\nb\nc", 0, 4, "bullet").text === "- a\n- b\nc", "selection ending at a newline included the next line");
    assert(editMarkdown("a\nb", 0, 3, "ordered").text === "1. a\n2. b", "numbered list was not generated");
    assert(editMarkdown("1. a\n2. b", 0, 9, "ordered").text === "a\nb", "numbered list did not toggle off");
    assert(editMarkdown("# Title", 0, 7, "heading3").text === "### Title", "heading conversion failed");
    assert(editMarkdown("- [x] done", 10, 10, "enter").text === "- [x] done\n- [ ] ", "task did not continue unchecked");
    assert(editMarkdown("9) item", 7, 7, "enter").text === "9) item\n10) ", "ordered list did not increment");
    const indented = editMarkdown("a\nb", 0, 3, "indent");
    assert(editMarkdown(indented.text, indented.start, indented.end, "outdent").text === "a\nb", "indent round trip failed");
    assert(JSON.stringify(findMatches("A.b a.b Axb", "a.b")) === JSON.stringify([{ start: 0, end: 3 }, { start: 4, end: 7 }]), "search was not literal and case insensitive");
  });
  await record("TC-MD-02-EDIT-002", "Empty lists, code fences and empty queries", () => {
    assert(editMarkdown("- ", 2, 2, "enter").text === "", "empty list did not exit");
    assert(editMarkdown("- [ ] ", 6, 6, "enter").text === "", "empty task did not exit");
    assert(editMarkdown("```\n- code", 10, 10, "enter").text === "```\n- code\n", "code acquired a list marker");
    assert(editMarkdown("~~~js\n- code", 12, 12, "enter").text === "~~~js\n- code\n", "tilde code acquired a list marker");
    assert(editMarkdown("a\nb", 0, 3, "outdent").text === "a\nb", "outdent removed non-indentation");
    assert(findMatches("text", "").length === 0 && findMatches("Text", "text", true).length === 0, "empty query or case-sensitive miss matched");
    assert(findMatches("\u0130text TEXT", "text")[0].start === 1, "Unicode search shifted offsets");
    assert(editMarkdown("```", 0, 3, "fence").text === "````\n```\n````", "embedded fences were not protected");
    assert(editMarkdown("a`b", 0, 3, "code").text === "``a`b``", "embedded backticks were not protected");
    const backward = editMarkdown("word", 4, 0, "bold");
    assert(backward.text === "**word**", "backward selection was not normalized");
  });
  await record("TC-MD-02-REACT-001", "Archive Streaming Asset Protocol", () => {
    const archive = createAssetMarkdownIt({
      uuid: "package-1",
      targetType: "Archive",
      manifest: { assets: { diagram: { uuid: "diagram.png", resolvedPath: "asset-stream://package-1/diagram.png" } } },
      missingAssets: [],
    });
    assert(archive.render("![diagram](asset:diagram)").includes('src="asset-stream://package-1/diagram.png"'), "archive asset protocol was not rendered");
  });

  await record("TC-MD-02-REACT-002", "Local Asset Protocol", () => {
    const local = createAssetMarkdownIt({
      targetType: "Folder",
      manifest: { assets: { diagram: { uuid: "diagram.png", resolvedPath: "C:/workspace/assets/diagram.png" } } },
      missingAssets: [],
    });
    assert(local.render("![diagram](asset:diagram)").includes('src="asset://C:/workspace/assets/diagram.png"'), "local asset protocol was not rendered");
  });

  await record("TC-MD-02-REACT-003", "Missing and Soft-Deleted Asset Warnings", () => {
    const missing = createAssetMarkdownIt({
      manifest: { assets: { deleted: { isDeleted: true } } },
      missingAssets: [{ alias: "unknown" }],
    });
    const missingHtml = missing.render("![deleted](asset:deleted)\n![unknown](asset:unknown)");
    assert((missingHtml.match(/missing-asset-warning/g) ?? []).length === 2, "missing and deleted assets were not warned");
    assert(missingHtml.includes("Missing File"), "missing-asset warning text does not match the evaluation contract");
  });

  await record("TC-MD-02-REACT-006", "Missing Asset Warning Escapes HTML", () => {
    const renderer = createAssetMarkdownIt({ manifest: { assets: {} }, missingAssets: [] });
    const html = renderer.render("![<script>](asset:missing)");
    assert(html.includes("missing-asset-warning"), "missing asset was not marked");
    assert(html.includes("&lt;script&gt;"), "missing asset warning did not escape the image text");
    assert(!html.includes("<script>"), "missing asset warning injected an HTML element");
  });

  await record("TC-MD-02-REACT-004-LINES", "Missing Asset Line Detection", () => {
    const lines = findMissingAssetLines("![ok](asset:ok)\n![bad](asset:unknown)", { assets: { ok: {} } }, [{ alias: "unknown" }]);
    assert(lines.has(2) && lines.size === 1, "missing asset line detection is incorrect");
  });

  await record("TC-MD-02-E2E-002-PERF", "Live Resolver Responsiveness", () => {
    const missing = createAssetMarkdownIt({ manifest: { assets: {} }, missingAssets: [] });
    const measure = (markdown) => {
      const startedAt = performance.now();
      missing.render(markdown);
      findMissingAssetLines(markdown, { assets: {} }, []);
      return performance.now() - startedAt;
    };
    const typicalEditMarkdown = Array.from({ length: 5 }, (_, index) => `![asset-${index}](asset:unknown-${index})`).join("\n");
    const stressMarkdown = Array.from({ length: 100 }, (_, index) => `![asset-${index}](asset:unknown-${index})`).join("\n");

    // Warm parser and regex paths before collecting samples from a normal edit-sized document.
    for (let index = 0; index < 3; index += 1) measure(typicalEditMarkdown);
    const samples = Array.from({ length: 5 }, () => measure(typicalEditMarkdown)).sort((left, right) => left - right);
    const medianDurationMs = samples[Math.floor(samples.length / 2)];
    const stressDurationMs = measure(stressMarkdown);

    assert(medianDurationMs < 100, `typical asset parsing and warning detection median was ${medianDurationMs.toFixed(2)}ms; expected under 100ms`);
    assert(stressDurationMs < 500, `100-asset parsing and warning detection took ${stressDurationMs.toFixed(2)}ms; expected under 500ms`);
  });
}

function waitForServer(url, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const attempt = () => {
      const request = http.get(url, (response) => {
        response.resume();
        resolve();
      });
      request.on("error", () => {
        if (Date.now() - start > timeoutMs) reject(new Error(`Timed out waiting for ${url}`));
        else setTimeout(attempt, 250);
      });
    };
    attempt();
  });
}

function stopProcess(child) {
  return new Promise((resolve) => {
    if (!child || child.killed) return resolve();
    child.once("exit", resolve);
    if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
    else child.kill("SIGTERM");
    setTimeout(() => {
      if (!child.killed) child.kill("SIGKILL");
      resolve();
    }, 5000);
  });
}

async function checkBrowserContract() {
  const vite = spawn(process.platform === "win32" ? "cmd.exe" : npmCommand,
    process.platform === "win32"
      ? ["/d", "/s", "/c", "npm run dev -- --host 127.0.0.1 --port 4174 --strictPort"]
      : ["run", "dev", "--", "--host", "127.0.0.1", "--port", "4174", "--strictPort"],
    { cwd: root, stdio: "ignore" });

  try {
    await waitForServer(targetUrl);
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(targetUrl, { waitUntil: "networkidle" });
    const editor = page.getByRole("textbox", { name: "Markdown editor" });
    await editor.waitFor();

    await record("TC-MD-02-E2E-001", "Initial Warning Highlighting and Local Asset Rendering", async () => {
      assert(await page.locator('.missing-asset-warning').count() === 1, "soft-deleted fixture was not warned in preview");
      const markedLine = page.locator('.HASM_Markdown_Editor_EditorCol_Editor_LineNum .editor-error-line, .HASM_Markdown_Editor_EditorCol_Editor_LineNum .editor-warning-line');
      await markedLine.waitFor();
      assert(await markedLine.count() === 1, "gutter did not mark the fixture asset line");
      assert((await page.locator(".HASM_Markdown_Editor_ViewerCol_Viewer").innerHTML()).includes("asset://C:/eval/assets/present.png"), "active fixture asset did not use the local protocol");
      assert(errors.length === 0, `browser errors detected: ${errors.join("; ")}`);
    });

    await record("TC-MD-02-E2E-006", "HASM Chrome and Markdown Typography", async () => {
      await editor.fill("# Main heading\n\n## Section heading\n\nA readable paragraph.\n\n- First item\n- Second item\n\n> A quotation\n\n`inline code`");
      const preview = page.locator(".HASM_Markdown_Editor_ViewerCol_Viewer");
      const typography = await page.evaluate(() => {
        const bodyStyle = getComputedStyle(document.body);
        const buttonStyle = getComputedStyle(document.querySelector("button"));
        const editorStyle = getComputedStyle(document.querySelector(".MarkdownSyntax_Input"));
        const previewStyle = getComputedStyle(document.querySelector(".HASM_Markdown_Editor_ViewerCol_Viewer"));
        const codeStyle = getComputedStyle(document.querySelector(".HASM_Markdown_Editor_ViewerCol_Viewer code"));
        const h1 = getComputedStyle(document.querySelector(".HASM_Markdown_Editor_ViewerCol_Viewer h1"));
        const h2 = getComputedStyle(document.querySelector(".HASM_Markdown_Editor_ViewerCol_Viewer h2"));
        return {
          bodyFont: bodyStyle.fontFamily,
          buttonFont: buttonStyle.fontFamily,
          editorFont: editorStyle.fontFamily,
          editorLineHeight: Number.parseFloat(editorStyle.lineHeight) / Number.parseFloat(editorStyle.fontSize),
          editorSpacing: Number.parseFloat(editorStyle.letterSpacing) / Number.parseFloat(editorStyle.fontSize),
          previewFont: previewStyle.fontFamily,
          previewLineHeight: Number.parseFloat(previewStyle.lineHeight) / Number.parseFloat(previewStyle.fontSize),
          previewSpacing: Number.parseFloat(previewStyle.letterSpacing) / Number.parseFloat(previewStyle.fontSize),
          codeFont: codeStyle.fontFamily,
          h1Size: Number.parseFloat(h1.fontSize),
          h2Size: Number.parseFloat(h2.fontSize),
        };
      });
      assert([typography.bodyFont, typography.buttonFont].every((font) => font.toLowerCase().includes("yu gothic"))
        && [typography.editorFont, typography.previewFont, typography.codeFont].every((font) => font.toLowerCase().includes("yu mincho")),
      `application and Markdown typography do not match the design policy: ${JSON.stringify(typography)}`);
      assert(typography.editorLineHeight >= 1.7 && typography.editorLineHeight <= 1.8
        && typography.previewLineHeight >= 1.7 && typography.previewLineHeight <= 1.8, "editor or preview line height is outside the design range");
      assert(typography.editorSpacing >= 0.0299 && typography.previewSpacing >= 0.0299, "editor or preview letter spacing is too tight");
      assert(typography.h1Size > typography.h2Size, "preview heading levels are not visually differentiated");
      assert(await preview.locator("p").count() === 3 && await preview.locator("ul li").count() === 2, "Markdown paragraphs or list items were not rendered");
      assert(await preview.locator("blockquote").count() === 1 && await preview.locator("code").count() === 1, "quotation or code styles were not rendered");
      assert(await preview.evaluate((element) => element.scrollWidth <= element.clientWidth), "preview content overflows its pane");
    });

    await record("TC-MD-02-E2E-007", "Long Markdown Text Does Not Overflow", async () => {
      await editor.fill(`Long text: ${"unbroken".repeat(100)}`);
      const preview = page.locator(".HASM_Markdown_Editor_ViewerCol_Viewer");
      await preview.getByText(/^Long text:/).waitFor();
      assert(await editor.evaluate((element) => element.scrollWidth <= element.clientWidth), "long text overflowed the editor");
      assert(await preview.evaluate((element) => element.scrollWidth <= element.clientWidth), "long text overflowed the preview");
    });

    await record("TC-MD-02-E2E-002-LIVE", "Live Missing Asset Highlighting", async () => {
      const updateStart = performance.now();
      await editor.fill("![missing](asset:unknown)");
      await page.locator('.missing-asset-warning').first().waitFor();
      assert(performance.now() - updateStart < 1000, "live warning update did not complete promptly");
      assert(await page.locator('.editor-warning-line').count() === 1, "live warning gutter did not update");
    });

    await record("TC-MD-02-REACT-004-DIRTY", "Dirty Flag and Revert", async () => {
      assert((await page.locator(".Menu_Status").textContent()).includes("Unsaved Changes (*)"), "dirty status was not shown");
      assert(await page.locator(".HASM_Markdown_Editor").getAttribute("data-dirty") === "true", "dirty flag was not set");
      await editor.fill("![present](asset:present)\n![deleted](asset:deleted)");
      assert((await page.locator(".Menu_Status").textContent()).trim() === "Ready", "reverting to saved content did not clear dirty status");
      assert(await page.locator(".HASM_Markdown_Editor").getAttribute("data-dirty") === "false", "dirty flag was not cleared");
    });

    await record("TC-MD-02-E2E-003", "Manual Save Shortcut Interception", async () => {
      await editor.fill("![missing](asset:unknown)");
      await editor.press("Control+S");
      assert((await editor.textContent()) === "![missing](asset:unknown)", "Ctrl+S changed editor content");
    });

    const selectText = async (start, end, backward = false) => {
      await editor.focus();
      await editor.evaluate((element, offsets) => {
        const locate = (offset) => {
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
          let node;
          while ((node = walker.nextNode())) {
            if (offset <= node.length) return [node, offset];
            offset -= node.length;
          }
          return [element, element.childNodes.length];
        };
        const first = locate(offsets.start);
        const last = locate(offsets.end);
        window.getSelection().setBaseAndExtent(...(offsets.backward ? last : first), ...(offsets.backward ? first : last));
      }, { start, end, backward });
    };
    const expectText = async (expected) => {
      const actual = await editor.textContent();
      assert(actual === expected, `editor buffer mismatch\nExpected: ${JSON.stringify(expected)}\nActual: ${JSON.stringify(actual)}`);
    };
    await record("TC-MD-02-EDIT-003", "Toolbar, backward selection, shortcuts and undo", async () => {
      await editor.fill("before word after");
      await selectText(7, 11, true);
      await page.getByRole("button", { name: "Bold", exact: true }).click();
      await expectText("before **word** after");
      assert(await page.locator(".HASM_Markdown_Editor_ViewerCol_Viewer strong").textContent() === "word", "preview did not render bold");
      await editor.press("Control+Z");
      await expectText("before word after");
      await editor.press("Control+Shift+Z");
      await expectText("before **word** after");
      await editor.press("Control+B");
      await expectText("before word after");
      await selectText(7, 11);
      await editor.press("Meta+i");
      await expectText("before *word* after");
      await editor.press("Control+Z");
      await expectText("before word after");
      await selectText(7, 11);
      await editor.press("Control+K");
      await expectText("before [word](https://) after");
      assert(await page.evaluate(() => window.getSelection().toString()) === "https://", "link destination was not selected");
      await page.getByLabel("Heading level").selectOption("2");
      assert((await editor.textContent()).startsWith("## "), "heading selection did not affect the editor");
    });
    await record("TC-MD-02-EDIT-004", "Smart keys, replacement selection and composition guard", async () => {
      await editor.fill("- item");
      await selectText(6, 6);
      await editor.press("Enter");
      await expectText("- item\n- ");
      await editor.press("Enter");
      await expectText("- item\n");
      await editor.fill("a\nb\nc");
      await selectText(0, 4);
      await editor.press("Tab");
      await expectText("  a\n  b\nc");
      await editor.press("Shift+Tab");
      await expectText("a\nb\nc");
      await editor.fill("first LAST");
      await selectText(6, 10);
      await editor.press("Enter");
      await expectText("first \n");
      await editor.evaluate((element) => element.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, isComposing: true })));
      await expectText("first \n");
      await editor.press("Control+Z");
      await expectText("first LAST");
      await editor.fill("first");
      await selectText(5, 5);
      await editor.press("Enter");
      await editor.pressSequentially("second");
      await expectText("first\nsecond");
    });
    await record("TC-MD-02-EDIT-005", "Find navigation, literal replacement and atomic undo", async () => {
      await editor.fill("A.b a.b Axb");
      await selectText(0, 0);
      await editor.press("Control+F");
      await page.getByLabel("Find text", { exact: true }).fill("a.b");
      const search = page.getByRole("search", { name: "Find and replace" });
      assert((await search.textContent()).includes("2 matches"), "literal match count was incorrect");
      await search.getByRole("button", { name: "Next", exact: true }).click();
      assert(await page.evaluate(() => window.getSelection().toString()) === "A.b", "Next did not select the first match");
      await search.getByRole("button", { name: "Previous", exact: true }).click();
      assert(await page.evaluate(() => window.getSelection().toString()) === "a.b", "Previous did not wrap");
      await page.getByLabel("Replace with", { exact: true }).fill("$&");
      await search.getByRole("button", { name: "Replace all", exact: true }).click();
      await expectText("$& $& Axb");
      await editor.press("Control+Z");
      await expectText("A.b a.b Axb");
      await page.getByLabel("Match case", { exact: true }).check();
      assert((await search.textContent()).includes("1 matches"), "case-sensitive count was incorrect");
      await search.getByRole("button", { name: "Next", exact: true }).click();
      await page.getByLabel("Replace with", { exact: true }).fill("");
      await search.getByRole("button", { name: "Replace", exact: true }).click();
      await expectText("A.b  Axb");
      await search.getByRole("button", { name: "Close find" }).click();
    });
    await record("TC-MD-02-EDIT-006", "Empty find and no-match replacement preserve content", async () => {
      await editor.fill("unchanged");
      await editor.press("Control+F");
      const search = page.getByRole("search", { name: "Find and replace" });
      await page.getByLabel("Find text", { exact: true }).fill("");
      assert(await search.getByRole("button", { name: "Replace all" }).isDisabled(), "empty search allowed replacement");
      await page.getByLabel("Find text", { exact: true }).fill("absent");
      assert((await search.textContent()).includes("0 matches"), "no-match status was missing");
      assert(await search.getByRole("button", { name: "Next", exact: true }).isDisabled(), "no-match navigation was enabled");
      await expectText("unchanged");
      await page.getByLabel("Find text", { exact: true }).press("Escape");
      assert(await search.count() === 0, "Escape did not close find");
    });
    await record("TC-MD-03-EDIT-001", "Filtered shelf and manager insert at retained cursor", async () => {
      await editor.fill("left right");
      await selectText(5, 5);
      await page.getByLabel("Search workspace assets").fill("PRES");
      assert(await page.locator(".EditorAssetShelf_Item").count() === 1, "shelf alias search was not case-insensitive");
      await page.getByRole("button", { name: "Insert present; preview path available on hover", exact: true }).click();
      await expectText("left ![alt](asset:present)right");
      await editor.press("Control+Z");
      await expectText("left right");
      await selectText(5, 5);
      await page.getByRole("button", { name: "Open workspace menu" }).click();
      const appearance = page.getByRole("button", { name: /^Appearance/ });
      if (await appearance.getAttribute("aria-expanded") !== "true") {
        await appearance.click();
      }
      await page.getByRole("button", { name: "Open asset library", exact: true }).click();
      await page.getByLabel("Search assets", { exact: true }).fill("SECO");
      await page.getByRole("button", { name: "Insert existing asset second", exact: true }).click();
      await expectText("left ![alt](asset:second)right");
      await page.getByRole("button", { name: "Close assets", exact: true }).click();
    });
    await record("TC-MD-03-EDIT-002", "Unmatched and deleted assets cannot be inserted", async () => {
      await page.getByLabel("Search workspace assets").fill("deleted");
      assert(await page.locator(".EditorAssetShelf_Item").count() === 0, "deleted asset appeared in the shelf");
      assert((await page.locator("#editor-asset-shelf").textContent()).includes("No matching assets."), "empty result message was missing");
      await page.getByRole("button", { name: "Open workspace menu" }).click();
      const appearance = page.getByRole("button", { name: /^Appearance/ });
      if (await appearance.getAttribute("aria-expanded") !== "true") {
        await appearance.click();
      }
      await page.getByRole("button", { name: "Open asset library", exact: true }).click();
      await page.getByLabel("Search assets", { exact: true }).fill("absent");
      assert(await page.getByRole("button", { name: /^Insert existing asset/ }).count() === 0, "manager showed unmatched assets");
      await page.getByRole("button", { name: "Close assets", exact: true }).click();
      await page.getByLabel("Search workspace assets").fill("");
      assert(await page.locator(".EditorAssetShelf_Item").count() === 2, "clearing search did not restore active assets");
    });
    await record("TC-MD-02-EDIT-007", "Typing and plain-text paste share undo history", async () => {
      await editor.fill("original");
      await editor.blur();
      await selectText(8, 8);
      await editor.press("End");
      await editor.pressSequentially("X");
      await expectText("originalX");
      await editor.press("Control+Z");
      await expectText("original");
      await editor.press("Control+Y");
      await expectText("originalX");
      await editor.evaluate((element) => {
        const clipboardData = new DataTransfer();
        clipboardData.setData("text/plain", "<b>literal</b>\r\nnext");
        clipboardData.setData("text/html", "<b>not imported</b>");
        element.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData }));
      });
      await expectText("originalX<b>literal</b>\nnext");
      assert(await editor.locator("b").count() === 0, "clipboard HTML was imported");
      await editor.press("Control+Z");
      await expectText("originalX");
    });
    await record("TC-MD-02-EDIT-008", "Every formatting control updates the real editor", async () => {
      const tools = page.locator(".EditorTools .btn");
      for (let index = 0; index < await tools.count(); index += 1) {
        const tool = tools.nth(index);
        assert(await tool.getAttribute("aria-label"), "an icon-only authoring control has no accessible name");
        assert(await tool.getAttribute("title"), "an icon-only authoring control has no hover label");
        assert(await tool.locator(".EditorTools_Icon").count() === 1, "an authoring control is missing its icon");
      }
      for (const [label, expected] of [
        ["Inline code", "`word`"], ["Code block", "```\nword\n```"], ["Quote", "> word"],
        ["Bullet list", "- word"], ["Numbered list", "1. word"], ["Task list", "- [ ] word"],
        ["Table", "| Column 1 | Column 2 |\n| --- | --- |\n| Cell | Cell |"],
      ]) {
        await editor.fill("word");
        await selectText(0, 4);
        await page.getByRole("button", { name: label, exact: true }).click();
        await expectText(expected);
        assert(await page.locator(".HASM_Markdown_Editor").getAttribute("data-dirty") === "true", `${label} did not mark the buffer dirty`);
        await editor.press("Control+Z");
        await expectText("word");
      }
      assert(errors.length === 0, `browser errors detected: ${errors.join("; ")}`);
    });
    await record("TC-MD-02-EDIT-009", "Themed controls stay readable and fit narrow windows", async () => {
      await page.getByRole("button", { name: "Find / Replace", exact: true }).click();
      await page.getByLabel("Find text", { exact: true }).fill("no matches here");
      for (const { id } of COLOR_PATTERN_OPTIONS) {
        await page.getByRole("button", { name: "Open workspace menu" }).click();
        const appearance = page.getByRole("button", { name: /^Appearance/ });
        if (await appearance.getAttribute("aria-expanded") !== "true") {
          await appearance.click();
        }
        await page.getByLabel("Color pattern", { exact: true }).selectOption(id);
        await page.getByRole("button", { name: "Close menu", exact: true }).click();
        await page.getByRole("dialog", { name: "Workspace menu", exact: true }).waitFor({ state: "hidden" });
        await page.getByLabel("Find text", { exact: true }).focus();
        const failures = await page.evaluate(() => {
          const luminance = (color) => {
            const channels = color.match(/[\d.]+/g).slice(0, 3).map((value) => {
              const channel = Number(value) / 255;
              return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
            });
            return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
          };
          return [...document.querySelectorAll(".EditorTools .btn, .EditorTools .form-select, .EditorTools option, .EditorFind .form-control, .EditorFind .btn, .EditorAssetSearch .form-control")]
            .flatMap((element) => {
              const style = getComputedStyle(element);
              const backgroundChannels = style.backgroundColor.match(/[\d.]+/g);
              if (backgroundChannels.length > 3 && Number(backgroundChannels[3]) < 1) {
                return [`${element.textContent || element.id}: control surface is not opaque (${style.backgroundColor})`];
              }
              const front = luminance(style.color);
              const back = luminance(style.backgroundColor);
              const ratio = (Math.max(front, back) + 0.05) / (Math.min(front, back) + 0.05);
              return ratio < 4.5 ? [`${element.textContent || element.id}: ${ratio.toFixed(2)} (${style.color} / ${style.backgroundColor})`] : [];
            });
        });
        assert(!failures.length, `${id} controls failed WCAG AA: ${failures.join("; ")}`);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "authoring controls overflowed a narrow viewport");
      const bounds = await editor.boundingBox();
      assert(bounds.width > 0 && bounds.height >= 80, `narrow editor became unusable: ${JSON.stringify(bounds)}`);
      await page.getByRole("button", { name: "Close find", exact: true }).click();
      await page.setViewportSize({ width: 1280, height: 720 });
    });
    const autosavePage = await browser.newPage();
    await autosavePage.addInitScript(() => {
      window.__md02Invokes = [];
      window.__md02Fail = false;
      window.__TAURI_INTERNALS__ = {
        invoke: async (command, args) => {
          window.__md02Invokes.push({ command, args });
          if (command === "get_launch_target") return null;
          if (command === "save_local_markdown_buffer") {
            if (window.__md02Fail) throw new Error("disk write failed");
            await new Promise((resolve) => setTimeout(resolve, 150));
            return {
              uuid: "eval-md-02",
              targetType: "Folder",
              manifest: { version: "1", assets: {} },
              missingAssets: [],
              rawContent: args.content,
              lastSavedContent: args.content,
              isDirty: false,
            };
          }
          throw new Error(`unexpected command: ${command}`);
        },
      };
    });
    await autosavePage.goto(`${targetUrl}&autosave=1`, { waitUntil: "networkidle" });
    await autosavePage.getByRole("textbox", { name: "Markdown editor" }).waitFor();
    await record("TC-MD-02-REACT-005", "Clean Buffer Autosave Skip", async () => {
      await autosavePage.waitForTimeout(180);
      assert((await autosavePage.evaluate(() => window.__md02Invokes.filter(({ command }) => command === "save_local_markdown_buffer").length)) === 0, "clean buffer did not skip autosave");
    });

    await record("TC-MD-02-E2E-004", "Successful Local Autosave", async () => {
      await autosavePage.getByRole("textbox", { name: "Markdown editor" }).fill("![autosave](asset:autosave-unknown)");
      await autosavePage.waitForTimeout(400);
      const successfulSaves = await autosavePage.evaluate(() => window.__md02Invokes.filter(({ command }) => command === "save_local_markdown_buffer"));
      assert(successfulSaves.length === 1 && successfulSaves[0].args.content === "![autosave](asset:autosave-unknown)", "dirty buffer did not autosave exactly once");
      assert((await autosavePage.locator(".Menu_Status").textContent()).includes("Autosaved Locally at"), "autosave success status was not shown");
      await autosavePage.locator(".Menu_DiagnosticsTrigger").hover();
      assert(await autosavePage.getByText("autosave-unknown", { exact: true }).count() === 1, "autosave did not refresh error monitoring");
    });

    await record("TC-MD-02-EDIT-010", "Toolbar formatting reaches the autosave IPC boundary", async () => {
      await autosavePage.getByLabel("Heading level", { exact: true }).selectOption("2");
      await autosavePage.waitForTimeout(400);
      const saves = await autosavePage.evaluate(() => window.__md02Invokes.filter(({ command }) => command === "save_local_markdown_buffer"));
      assert(saves.length === 2 && saves[1].args.content === "## ![autosave](asset:autosave-unknown)",
        `formatted buffer did not reach local autosave: ${JSON.stringify(saves)}`);
    });

    await record("TC-MD-02-E2E-005", "Local Autosave Failure Recovery", async () => {
      await autosavePage.evaluate(() => { window.__md02Fail = true; });
      await autosavePage.getByRole("textbox", { name: "Markdown editor" }).fill("disk failure");
      await autosavePage.waitForTimeout(250);
      assert((await autosavePage.locator(".Menu_Status").textContent()).includes("Local autosave failed: Disk write error"), "autosave failure status was not shown");
      assert(await autosavePage.locator(".HASM_Markdown_Editor").getAttribute("data-dirty") === "true", "autosave failure cleared the dirty state");
    });
    await autosavePage.close();
    await browser.close();
  } finally {
    await stopProcess(vite);
  }
}

async function checkRustContract() {
  const rustTests = spawnSync("cargo", ["test", "--manifest-path", "src-tauri/Cargo.toml", "--", "--nocapture"], { cwd: root, encoding: "utf8" });
  const rustOutput = `${rustTests.stdout || ""}\n${rustTests.stderr || ""}`;
  await record("TC-MD-02-RUST-001", "Fast Local UTF-8 Write", () => {
    assert(rustTests.status === 0 && rustOutput.includes("local_autosave_atomically_replaces_utf8_markdown"), rustOutput);
  });
  await record("TC-MD-02-RUST-002", "Atomic Local Rename", () => {
    assert(rustTests.status === 0 && rustOutput.includes("local_autosave_atomically_replaces_utf8_markdown"), rustOutput);
  });
  await record("TC-MD-02-RUST-003", "Autosave Failure Preserves Existing File", () => {
    assert(rustTests.status === 0 && rustOutput.includes("local_autosave_preserves_existing_markdown_when_temp_write_fails"), rustOutput);
  });
}

await checkResolverContract();
await checkBrowserContract();
await checkRustContract();

console.log(`REPORT_STORAGE ${JSON.stringify({
  appLocal: 'main.md\n![present](asset:present)\n![deleted](asset:deleted)\n\nassets.json\n{"present":{"resolvedPath":"C:/eval/assets/present.png"},"deleted":{"isDeleted":true}}\n\nassets/ (not copied in archive metadata-only mode)',
  archive: 'main.md\n![present](asset:present)\n![deleted](asset:deleted)\n\nassets.json\n{"present":{"relativePath":"assets/present.png"},"deleted":{"isDeleted":true}}\n\nassets/ (streamed from archive)',
  folder: "",
})}`);

for (const result of results.sort((left, right) => left.id.localeCompare(right.id))) {
  if (result.pass) console.log(`${GREEN}PASS${RESET} ${result.id} ${result.name}`);
  else console.error(`${RED}FAIL${RESET} ${result.id} ${result.name}\n${result.detail}`);
}
const failed = results.filter((result) => !result.pass);
console.log(`${failed.length === 0 ? GREEN : RED}Result: ${results.length - failed.length}/${results.length} passed${RESET}`);
process.exit(failed.length === 0 ? 0 : 1);
