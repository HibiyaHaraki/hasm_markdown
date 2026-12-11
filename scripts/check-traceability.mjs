import fs from "node:fs";
import path from "node:path";
import { collect, matrix, root } from "./traceability.mjs";

const trace = collect();
if (process.argv.includes("--write")) {
  fs.writeFileSync(path.join(root, "docs", "traceability-matrix.md"), matrix(trace));
}
for (const warning of trace.warnings) console.warn(`WARN ${warning}`);
for (const failure of trace.failures) console.error(`FAIL ${failure}`);
console.log(`${trace.failures.length ? "FAIL" : "PASS"} TRACEABILITY ${trace.requirements.length} requirements, ${trace.testCases.length} documented cases, ${trace.codeItems.length} exports; ${trace.failures.length} errors, ${trace.warnings.length} warnings`);
if (trace.failures.length) process.exitCode = 1;
