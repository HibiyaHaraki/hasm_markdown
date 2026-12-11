import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { collect, matrix, parseCases, parseItems, parseRequirements, root } from "../scripts/traceability.mjs";
import { caseStatus, parseResults, renderReport } from "../scripts/test-report.mjs";

const file = path.join(root, "fixture.md");

test("TC-TRACE-001 requirement definitions exclude references", () => {
  const result = parseRequirements("* **`REQ-MD-02-001` (Title):** text\nSee `REQ-MD-02-002`.", file);
  assert.deepEqual(result.map((item) => item.id), ["REQ-MD-02-001"]);
});

test("TC-TRACE-002 classify the type column, including combined positive and negative", () => {
  const result = parseCases("| `TC-MD-01-DESIGN-002` | `REQ-MD-01-006` | Positive/Negative | Negative input |\n| `TC-MD-01-001` | `REQ-MD-01-001` | Positive | reject |", file);
  assert.equal(result[0].positive, true);
  assert.equal(result[0].negative, true);
  assert.equal(result[1].negative, false);
});

test("TC-TRACE-003 require adjacent tags, skip test-only Rust modules", () => {
  const source = "/// [REQ-MD-02-001] text\n#[tauri::command]\nfn test_command() {}\n\npub fn untagged() {}\n#[cfg(test)]\nmod tests {\n pub fn helper() {}\n}\n";
  const items = parseItems(source, file, true);
  assert.deepEqual(items.map((item) => [item.name, item.reqs]), [["test_command", ["REQ-MD-02-001"]], ["untagged", []]]);
});

test("TC-TRACE-004 execution mapping requires exact case ID and failure takes precedence", () => {
  const results = parseResults("\u001b[32mPASS\u001b[0m TC-MD-02-E2E-001 Name\nFAIL TC-MD-02-E2E-001 Failure\nError: broken\nPASS TC-MD-02-E2E-001-EXTRA Different\nSKIP TC-MD-02-E2E-003 Optional");
  assert.equal(caseStatus({ id: "TC-MD-02-E2E-001" }, results), "FAIL");
  assert.equal(caseStatus({ id: "TC-MD-02-E2E-002" }, results), "UNMAPPED");
  assert.equal(caseStatus({ id: "TC-MD-02-E2E-003" }, results), "SKIP");
  assert.equal(results[1].detail, "Error: broken");
});

test("TC-TRACE-005 report escapes untrusted test output", () => {
  const html = renderReport({ requirements: [], failures: [], warnings: [] }, [{ status: "FAIL", id: "TC-MD-01-001", name: "<script>alert(1)</script>" }], []);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
});

test("TC-TRACE-007 matrix links each requirement and case to its documented anchor", () => {
  const trace = collect();
  const output = matrix(trace);
  const anchors = new Set();
  for (const entry of [...trace.requirements, ...trace.testCases]) {
    const anchor = entry.id.toLowerCase();
    const key = `${entry.file}#${anchor}`;
    assert.ok(!anchors.has(key), `Duplicate anchor: ${key}`);
    anchors.add(key);
    const text = fs.readFileSync(path.join(root, entry.file), "utf8").split(/\r?\n/)[entry.line - 1];
    assert.ok(text.includes(`<a name="${anchor}"></a>`), `Missing anchor: ${key}`);
    assert.ok(output.includes(`](./${entry.file.replace(/^docs\//, "")}#${anchor})`), `Missing matrix link: ${key}`);
  }
  for (const requirement of trace.requirements) {
    const row = output.split("\n").find((line) => line.startsWith(`| [${requirement.id}]`));
    assert.ok(row, `Missing matrix row: ${requirement.id}`);
    for (const testCase of trace.testCases.filter((item) => item.reqs.includes(requirement.id))) {
      assert.ok(row.includes(`[${testCase.id}](./${testCase.file.replace(/^docs\//, "")}#${testCase.id.toLowerCase()})`),
        `Missing case ${testCase.id} for ${requirement.id}`);
    }
  }
});
