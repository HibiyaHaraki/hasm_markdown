import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { renderReport } from "../scripts/test-report.mjs";

test("TC-TRACE-006 dashboard links, filters and responsive layout", async () => {
  const trace = {
    requirements: [
      { id: "REQ-MD-01-001", file: "docs/req/spec.md", line: 1 },
      { id: "REQ-MD-01-002", file: "docs/req/spec.md", line: 2 },
      { id: "REQ-MD-01-003", file: "docs/req/spec.md", line: 3 },
    ],
    codeItems: [{ name: "openWorkspace", file: "src/main.jsx", line: 3, reqs: ["REQ-MD-01-001"] }],
    testCases: [
      { id: "TC-MD-01-PASS", file: "docs/eval/cases.md", line: 1, reqs: ["REQ-MD-01-001"], positive: true },
      { id: "TC-MD-01-FAIL", file: "docs/eval/cases.md", line: 2, reqs: ["REQ-MD-01-001"], negative: true },
      { id: "TC-MD-01-MISSING", file: "docs/eval/cases.md", line: 3, reqs: ["REQ-MD-01-001"], negative: true },
      { id: "TC-MD-01-SKIP", file: "docs/eval/cases.md", line: 4, reqs: ["REQ-MD-01-001"], negative: true },
      { id: "TC-MD-01-DIRECT", file: "docs/eval/cases.md", line: 5, reqs: ["REQ-MD-01-002"], positive: true },
    ],
    failures: ["<script>diagnostic</script>"],
    warnings: [],
  };
  const results = [
    { status: "PASS", id: "TC-MD-01-PASS", name: "opens workspace", source: "browser" },
    { status: "FAIL", id: "TC-MD-01-FAIL", name: "rejects input", source: "browser", detail: "<unsafe failure>" },
    { status: "SKIP", id: "TC-MD-01-SKIP", name: "optional case", source: "browser" },
  ];
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await page.setContent(renderReport(trace, results, [{ ok: false, name: "runner", detail: "exit 1", log: "runner.log" }]));
    const groups = page.locator("[data-requirement]");
    const first = groups.nth(0);
    await page.waitForFunction(() => document.querySelectorAll("[data-requirement]")[0].querySelectorAll("svg path").length === 6);
    assert.deepEqual(await first.locator("svg path").evaluateAll((paths) => paths.map((path) => path.getAttribute("class"))),
      ["failed", "failed", "passed", "failed", "unmapped", "skipped"]);
    assert.equal(await first.getAttribute("data-status"), "failed");
    assert.equal(await first.locator(".code a").getAttribute("href"), "../src/main.jsx");
    assert.match(await first.textContent(), /<unsafe failure>/);
    assert.equal(await page.locator('a[href="runner.log"]').count(), 1);
    assert.equal(await groups.nth(1).locator("svg path.unmapped").count(), 1);
    assert.equal(await groups.nth(2).locator("svg path").count(), 0);

    await page.locator('[data-filter="passed"]').click();
    await page.waitForFunction(() => document.querySelectorAll("[data-requirement]")[0].querySelectorAll("svg path").length === 3);
    assert.deepEqual(await first.locator("svg path").evaluateAll((paths) => paths.map((path) => path.getAttribute("class"))),
      ["passed", "passed", "passed"]);
    assert.equal(await first.locator(".requirement .badge").textContent(), "FAILED");
    assert.equal(await first.locator("[data-case]:visible").count(), 1);
    assert.equal(await page.locator("[data-result]:visible").count(), 1);

    await page.locator('[data-filter="unmapped"]').click();
    assert.equal(await groups.nth(2).isVisible(), true);
    assert.equal(await first.locator("[data-case]:visible").count(), 1);
    await page.locator("#search").fill("openWorkspace");
    assert.equal(await first.isVisible(), true);
    assert.equal(await groups.nth(2).isVisible(), false);
    await page.locator("#search").fill("no matching item");
    assert.equal(await page.locator("#no-requirements").isVisible(), true);

    await page.locator("#search").fill("");
    await page.locator('[data-filter="all"]').click();
    await page.setViewportSize({ width: 360, height: 800 });
    await page.waitForFunction(() => document.querySelector("[data-requirement] svg path")?.getAttribute("d").includes(" H 6 V "));
    assert.match(await groups.nth(1).locator("svg path").getAttribute("d"), / H 14 V /);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  } finally {
    await browser.close();
  }
});
