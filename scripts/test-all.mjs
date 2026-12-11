import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { collect, root } from "./traceability.mjs";
import { parseResults, renderReport } from "./test-report.mjs";

const output = path.join(root, "test-results");
fs.mkdirSync(output, { recursive: true });
const commands = [
  ...["01", "01-guard", "02", "03", "04", "05", "06"].map((id) =>
    ({ name: `node scripts/check-seq-md-${id}.mjs`, command: process.execPath, args: [`scripts/check-seq-md-${id}.mjs`] })),
  { name: "node scripts/check-normal-workflow.mjs", command: process.execPath, args: ["scripts/check-normal-workflow.mjs"] },
  { name: "cargo test --no-fail-fast", command: "cargo", args: ["test", "--no-fail-fast"], cwd: path.join(root, "src-tauri") },
  { name: "node --test tests/traceability.test.mjs tests/test-report-browser.test.mjs", command: process.execPath, args: ["--test", "tests/traceability.test.mjs", "tests/test-report-browser.test.mjs"] },
  { name: "node scripts/check-traceability.mjs", command: process.execPath, args: ["scripts/check-traceability.mjs"] },
];
const results = [];
const executed = [];
for (const [index, command] of commands.entries()) {
  const result = spawnSync(command.command, command.args, {
    cwd: command.cwd ?? root, encoding: "utf8", timeout: 240000, maxBuffer: 32 * 1024 * 1024,
  });
  const text = `${result.stdout ?? ""}\n${result.stderr ?? ""}${result.error ? `\n${result.error.stack}` : ""}`;
  const log = `${String(index + 1).padStart(2, "0")}-runner.log`;
  fs.writeFileSync(path.join(output, log), text);
  const cases = parseResults(text).map((item) => ({ ...item, source: command.name }));
  results.push(...cases);
  const ok = result.status === 0 && !cases.some((item) => item.status === "FAIL");
  const detail = result.error?.message ?? `exit ${result.status ?? "unknown"}`;
  executed.push({ name: command.name, ok, detail, log });
  console.log(`${ok ? "PASS" : "FAIL"} RUNNER-${index + 1} ${command.name} (${detail})`);
}
const trace = collect();
fs.writeFileSync(path.join(output, "traceability.json"), JSON.stringify({ trace, results, commands: executed }, null, 2));
fs.writeFileSync(path.join(output, "index.html"), renderReport(trace, results, executed));
if (executed.some((command) => !command.ok)) process.exitCode = 1;
