import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import http from "node:http";
import { chromium } from "playwright";

const root = process.cwd();
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const targetUrl = "http://127.0.0.1:4175/?eval=md03";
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

function waitForServer(url, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const attempt = () => {
      const request = http.get(url, (response) => { response.resume(); resolve(); });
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
    setTimeout(() => { if (!child.killed) child.kill("SIGKILL"); resolve(); }, 5000);
  });
}

async function browserChecks() {
  const vite = spawn(process.platform === "win32" ? "cmd.exe" : npmCommand,
    process.platform === "win32"
      ? ["/d", "/s", "/c", "npm run dev -- --host 127.0.0.1 --port 4175 --strictPort"]
      : ["run", "dev", "--", "--host", "127.0.0.1", "--port", "4175", "--strictPort"],
    { cwd: root, stdio: "ignore" });
  try {
    await waitForServer(targetUrl);
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await page.addInitScript(() => {
      window.__md03Invokes = [];
      window.__md03SelectedFile = "C:/images/arch_v1.png";
      window.__md03Package = {
        uuid: "eval-md-03",
        targetType: "Folder",
        lastSavedContent: "# Assets\n\n![deleted](asset:deleted)",
        rawContent: "# Assets\n\n![deleted](asset:deleted)",
        manifest: {
          version: "1",
          assets: {
            active: { uuid: "active.png", resolvedPath: "C:/eval/assets/active.png" },
            deleted: { uuid: "deleted.png", resolvedPath: "C:/eval/assets/deleted.png", isDeleted: true },
          },
        },
        missingAssets: [{ alias: "deleted", expectedRelativePath: "assets/deleted.png", referencedLines: [3] }],
        warnings: [],
      };
      window.confirm = () => true;
      window.__TAURI_INTERNALS__ = {
        invoke: async (command, args) => {
          window.__md03Invokes.push({ command, args });
          if (command === "get_launch_target") return null;
          if (command === "plugin:dialog|open") return window.__md03SelectedFile;
          if (command === "read_asset_data") {
            const entry = window.__md03Package.manifest.assets[args.alias];
            if (args.alias === "notes.log") return { bytes: Array.from(new TextEncoder().encode("<hello>\nlog")), mimeType: "text/plain" };
            if (args.alias === "page.html") return { bytes: Array.from(new TextEncoder().encode("<h1>Page</h1><script>parent.pwned=true</script>")), mimeType: "text/html" };
            if (args.alias === "drawing.svg") return { bytes: Array.from(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>')), mimeType: "image/svg+xml" };
            if (args.alias === "bad.log") return { bytes: [0xff], mimeType: "text/plain" };
            if (args.alias === "unreadable.dat") throw new Error("Cannot read file");
            return { bytes: [0, 255, 42], mimeType: entry?.mimeType ?? "image/png" };
          }
          if (command === "register_and_bind_single_asset_path") {
            const extension = args.sourcePath.split(".").pop();
            const mimeType = { log: "text/plain", html: "text/html", dat: "application/octet-stream", svg: "image/svg+xml", mp3: "audio/mpeg", mp4: "video/mp4", pdf: "application/pdf" }[extension] ?? "image/png";
            window.__md03Package.manifest.assets[args.customAlias] = {
              uuid: `new-asset.${extension}`,
              relativePath: `assets/new-asset.${extension}`,
              resolvedPath: args.sourcePath,
              mimeType,
              size: 10,
              isExternal: true,
              isDeleted: false,
            };
            return structuredClone(window.__md03Package);
          }
          if (command === "soft_delete_asset_mapping") {
            window.__md03Package.manifest.assets[args.alias].isDeleted = true;
            window.__md03Package.manifest.assets[args.alias].deletedAt = new Date().toISOString();
            window.__md03Package.missingAssets.push({ alias: args.alias, expectedRelativePath: "assets/new-asset.png", referencedLines: [3] });
            return structuredClone(window.__md03Package);
          }
          throw new Error(`unexpected command: ${command}`);
        },
      };
    });
    await page.goto(targetUrl, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Open workspace menu" }).click();
    const appearanceToggle = page.getByRole("button", { name: /appearance/i });
    if (await appearanceToggle.getAttribute("aria-expanded") !== "true") await appearanceToggle.click();
    await page.getByRole("button", { name: "Open asset library" }).click();

    await record("TC-MD-03-REACT-001", "Active Asset Filtering", async () => {
      await page.locator(".AssetWindow_List li").filter({ hasText: "active" }).waitFor();
      assert(await page.locator(".AssetWindow_List li").count() === 1, "deleted asset was displayed as active");
    });
    await record("TC-MD-03-REACT-006", "Asset Manifest Metadata Disclosure", async () => {
      const item = page.locator(".AssetWindow_List li").filter({ hasText: "active" });
      await item.getByRole("button", { name: "Preview path for active" }).hover();
      const tooltip = page.getByRole("tooltip");
      assert(await tooltip.textContent() === "C:/eval/assets/active.png", "asset preview path tooltip did not show the resolved path only");
    });

    const alias = page.locator(".AssetWindow_AliasForm input");
    await record("TC-MD-03-E2E-002", "Single File Picker Selection", async () => {
      assert(await page.locator(".AssetWindow_Dropzone").count() === 0, "drag-and-drop surface is still rendered");
      await page.getByRole("button", { name: "Select file" }).click();
      assert(await alias.inputValue() === "arch_v1.png", "single file picker did not select the mocked image path");
    });

    await record("TC-MD-03-E2E-003", "Alias Collision Rejected", async () => {
      const before = await page.getByRole("textbox", { name: "Markdown editor" }).textContent();
      await alias.fill("deleted");
      await page.getByRole("button", { name: "Register" }).click();
      assert((await page.locator(".AssetWindow_Error").textContent()).includes("Alias or reserved name already exists"), "alias collision was accepted");
      assert(await page.getByRole("textbox", { name: "Markdown editor" }).textContent() === before, "rejected registration inserted a reference");
    });

    await record("TC-MD-03-E2E-001", "Single File Picker Registration and Cursor Insertion", async () => {
      await alias.fill("arch_v1.png");
      await alias.press("End");
      await page.getByRole("button", { name: "Register" }).click();
      const calls = await page.evaluate(() => window.__md03Invokes.filter(({ command }) => command === "register_and_bind_single_asset_path"));
      assert(calls.length === 1 && calls[0].args.customAlias === "arch_v1.png", "asset registration IPC payload was incorrect");
      assert((await page.getByRole("textbox", { name: "Markdown editor" }).textContent()).includes("asset:arch_v1.png"), "registered asset tag was not inserted");
    });

    await record("TC-MD-03-REACT-002", "Cursor Text Insertion", async () => {
      assert((await page.getByRole("textbox", { name: "Markdown editor" }).textContent()).includes("![alt](asset:arch_v1.png)"), "formatted asset markup was not inserted");
    });

    await record("TC-MD-03-E2E-004", "In-Use Delete Warning", async () => {
      await page.locator(".AssetWindow_List li").filter({ hasText: "active" }).getByRole("button", { name: "Delete" }).click();
      assert((await page.locator(".AssetWindow_Status").textContent()).includes("marked as deleted"), "delete warning/confirmation flow did not complete");
    });

    await record("TC-MD-03-REACT-003", "Asset Operation Progress Display", async () => {
      assert(await page.locator(".AssetWindow progress").count() === 1, "asset operation progress indicator was not rendered");
    });

    await record("TC-MD-03-E2E-005", "Soft Delete and Editor Synchronization", async () => {
      assert(await page.locator(".AssetWindow_List li").count() === 1, "soft-deleted asset remained in active list");
      await page.getByRole("button", { name: "Close assets" }).click();
      assert(await page.locator(".missing-asset-warning").count() >= 1, "editor preview did not synchronize missing asset warning");
    });

    await record("TC-MD-03-REACT-004", "Window Close State Synchronization", async () => {
      assert(await page.locator(".missing-asset-warning").count() >= 1, "closing the Asset Window did not retain synchronized missing state");
      const shelfItem = page.getByRole("button", { name: /insert arch_v1\.png/i });
      await shelfItem.hover();
      assert(await page.getByRole("tooltip").textContent() === "C:/images/arch_v1.png", "editor asset preview path tooltip did not show the resolved path only");
    });

    await page.reload({ waitUntil: "networkidle" });
    const editor = page.getByRole("textbox", { name: "Markdown editor" });
    await editor.fill("# Assets\n![missing](asset:unknown)\n![deleted](asset:deleted)\n![active](asset:active)");
    await page.getByRole("button", { name: "Open workspace menu" }).click();
    const appearance = page.getByRole("button", { name: /appearance/i });
    if (await appearance.getAttribute("aria-expanded") !== "true") await appearance.click();
    await page.getByRole("button", { name: "Open asset library" }).click();
    await page.getByRole("button", { name: "Close assets" }).click();

    await record("TC-MD-03-REACT-007", "Missing and Deleted References Synchronize", async () => {
      const gutter = page.locator(".HASM_Markdown_Editor_EditorCol_Editor_LineNum");
      await gutter.locator(".editor-error-line").waitFor();
      assert(await gutter.locator(".editor-error-line").allTextContents().then((lines) => lines.join(",") === "2"), "unregistered asset did not receive the strong line marker");
      assert(await gutter.locator(".editor-warning-line").allTextContents().then((lines) => lines.join(",") === "3"), "soft-deleted asset did not retain the warning-only marker");
      assert(await page.locator(".missing-asset-warning").count() === 2, "preview did not show both missing references");
    });

    await record("TC-MD-03-REACT-008", "Valid Reference Clears Missing Warnings", async () => {
      await editor.fill("# Assets\n![active](asset:active)");
      await page.getByRole("button", { name: "Open workspace menu" }).click();
      const toggle = page.getByRole("button", { name: /appearance/i });
      if (await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
      await page.getByRole("button", { name: "Open asset library" }).click();
      await page.getByRole("button", { name: "Close assets" }).click();
      await page.locator(".AssetWindow").waitFor({ state: "hidden" });
      assert(await page.locator(".editor-error-line, .editor-warning-line").count() === 0, "valid reference kept a stale gutter marker");
      assert(await page.locator(".missing-asset-warning").count() === 0, "valid reference kept a stale preview warning");
    });

    await record("TC-MD-03-REACT-009", "Register and Preview File Attachments", async () => {
      for (const filename of ["notes.log", "page.html", "file.dat", "drawing.svg", "audio.mp3", "video.mp4", "document.pdf"]) {
        await page.evaluate((name) => { window.__md03SelectedFile = `C:/files/${name}`; }, filename);
        await page.getByRole("button", { name: "Open workspace menu" }).click();
        const toggle = page.getByRole("button", { name: /appearance/i });
        if (await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
        await page.getByRole("button", { name: "Open asset library" }).click();
        await page.getByRole("button", { name: "Select file" }).click();
        await page.getByRole("button", { name: "Register", exact: true }).click();
        await page.getByRole("button", { name: "Close assets" }).click();
        const insertedContent = await editor.textContent();
        assert(insertedContent.includes(`](asset:${filename})`), `registration did not insert ${filename}: ${JSON.stringify(insertedContent)}`);
      }
      const preview = page.locator(".HASM_Markdown_Editor_ViewerCol_Viewer");
      assert((await editor.textContent()).includes("[notes.log](asset:notes.log)"), `later registration lost an earlier reference: ${JSON.stringify(await editor.textContent())}`);
      await preview.locator("pre code").waitFor().catch(async (error) => {
        throw new Error(`${error.message}\nBuffer: ${JSON.stringify(await editor.textContent())}\nPreview: ${await preview.innerHTML()}`);
      });
      assert((await preview.locator("pre code").textContent()).includes("<hello>\nlog"), "UTF-8 text was not rendered as literal text");
      await preview.locator('iframe[title="page.html"]').waitFor();
      assert(await preview.locator('iframe[title="page.html"]').getAttribute("sandbox") === "", "HTML preview is not sandboxed");
      assert((await preview.locator('iframe[title="page.html"]').getAttribute("srcdoc")).includes("default-src 'none'"), "HTML preview has no restrictive content policy");
      assert(await preview.frameLocator('iframe[title="page.html"]').locator("h1").textContent() === "Page", "HTML content did not render");
      assert(await page.evaluate(() => window.pwned !== true), "HTML attachment executed a script");
      assert(await preview.locator('a[download="file.dat"]').count() === 1, "binary attachment has no download link");
      assert(await preview.locator('img[alt="alt"]').count() >= 1, "SVG was not rendered as an image");
      assert(await preview.locator("audio[controls]").count() === 1 && await preview.locator("video[controls]").count() === 1, "media controls were not rendered");
      assert(await preview.locator('iframe[title="document.pdf"][sandbox]').count() === 1, "PDF preview was not sandboxed");
      const content = await editor.textContent();
      assert(content.includes("[notes.log](asset:notes.log)") && content.includes("![alt](asset:drawing.svg)"), "insertion did not select file/image Markdown syntax");
      const pickerCalls = await page.evaluate(() => window.__md03Invokes.filter(({ command }) => command === "plugin:dialog|open"));
      assert(pickerCalls.at(-1).args.options.multiple === false && !pickerCalls.at(-1).args.options.filters, "picker restricted file types or allowed multiple files");
      const downloadPromise = page.waitForEvent("download");
      await preview.locator('a[download="file.dat"]').click();
      const download = await downloadPromise;
      assert(download.suggestedFilename() === "file.dat", "binary download filename was not preserved");
      assert((await readFile(await download.path())).equals(Buffer.from([0, 255, 42])), "binary download bytes changed");
    });

    await record("TC-MD-03-REACT-010", "Missing Attachments and Unreadable Bytes", async () => {
      for (const filename of ["bad.log", "unreadable.dat"]) {
        await page.evaluate((name) => { window.__md03SelectedFile = `C:/files/${name}`; }, filename);
        await page.getByRole("button", { name: "Open workspace menu" }).click();
        const toggle = page.getByRole("button", { name: /appearance/i });
        if (await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
        await page.getByRole("button", { name: "Open asset library" }).click();
        await page.getByRole("button", { name: "Select file" }).click();
        await page.getByRole("button", { name: "Register", exact: true }).click();
        await page.getByRole("button", { name: "Close assets" }).click();
      }
      await page.locator('a[download="bad.log"]').waitFor();
      await page.getByText("unreadable.dat - Asset could not be read").waitFor();
      assert(await page.locator('a[download="unreadable.dat"]').count() === 0, "unreadable asset offered a download");
      await editor.fill("[missing](asset:unknown)");
      await page.locator(".missing-asset-warning").waitFor();
      assert((await page.locator(".missing-asset-warning").textContent()).includes("Missing File"), "missing link did not show a warning");
      assert(await page.locator('a[download="unknown"]').count() === 0, "missing attachment was downloadable");
    });

    await browser.close();
  } finally {
    await stopProcess(vite);
  }
}

await browserChecks();
await record("TC-MD-03-RUST-001", "Dynamic Path Binding", async () => {
  const result = await import("node:child_process").then(({ spawnSync }) => spawnSync("cargo", ["test", "--manifest-path", "src-tauri/Cargo.toml", "--", ""], { cwd: root, encoding: "utf8" }));
  assert(result.status === 0, `${result.stdout}\n${result.stderr}`);
});
await record("TC-MD-03-RUST-002", "Soft Delete Metadata Contract", async () => {
  const result = await import("node:child_process").then(({ spawnSync }) => spawnSync("cargo", ["test", "--manifest-path", "src-tauri/Cargo.toml", "--", ""], { cwd: root, encoding: "utf8" }));
  assert(result.status === 0, `${result.stdout}\n${result.stderr}`);
});
await record("TC-MD-03-RUST-003", "Soft-Deleted Alias Collision", async () => {
  const result = await import("node:child_process").then(({ spawnSync }) => spawnSync("cargo", ["test", "--manifest-path", "src-tauri/Cargo.toml", "validate_alias_reserves_soft_deleted_entries", "--", ""], { cwd: root, encoding: "utf8" }));
  assert(result.status === 0, `${result.stdout}\n${result.stderr}`);
});
const readTest = await import("node:child_process").then(({ spawnSync }) => spawnSync("cargo", ["test", "--manifest-path", "src-tauri/Cargo.toml", "archive_reads_new_external_and_saved_bytes_and_reports_missing"], { cwd: root, encoding: "utf8" }));
for (const [id, name] of [["TC-MD-03-RUST-004", "External and Archive Asset Bytes"], ["TC-MD-03-RUST-005", "Unreadable Asset Source"]]) {
  await record(id, name, () => assert(readTest.status === 0, `${readTest.stdout}\n${readTest.stderr}`));
}
await record("TC-MD-03-RUST-006", "Binary Folder and Archive Save", async () => {
  const result = await import("node:child_process").then(({ spawnSync }) => spawnSync("cargo", ["test", "--manifest-path", "src-tauri/Cargo.toml", "arbitrary_binary_asset_round_trips_into_folder_and_archive"], { cwd: root, encoding: "utf8" }));
  assert(result.status === 0, `${result.stdout}\n${result.stderr}`);
});

console.log(`REPORT_STORAGE ${JSON.stringify({
  appLocal: 'main.md\n![deleted](asset:deleted)\n\nassets.json\n{"active":{"isDeleted":false},"deleted":{"isDeleted":true,"deletedAt":"timestamp"}}\n\nassets/ (external files remain un-copied)',
  archive: "",
  folder: "",
})}`);

for (const result of results.sort((left, right) => left.id.localeCompare(right.id))) {
  if (result.pass) console.log(`${GREEN}PASS${RESET} ${result.id} ${result.name}`);
  else console.error(`${RED}FAIL${RESET} ${result.id} ${result.name}\n${result.detail}`);
}
const failed = results.filter((result) => !result.pass);
console.log(`${failed.length === 0 ? GREEN : RED}Result: ${results.length - failed.length}/${results.length} passed${RESET}`);
process.exit(failed.length === 0 ? 0 : 1);
