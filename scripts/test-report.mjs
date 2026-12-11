export function parseResults(output) {
  const plain = output.replace(/\x1b\[[0-9;]*m/g, "");
  return plain.split(/\r?\n/).flatMap((line) => {
    const match = line.match(/^(PASS|FAIL)\s+(TC-MD-[A-Za-z0-9-]+)\s+(.+)$/);
    return match ? [{ status: match[1], id: match[2], name: match[3] }] : [];
  });
}

export function caseStatus(testCase, results) {
  const matches = results.filter((result) => result.id === testCase.id);
  if (matches.some((result) => result.status === "FAIL")) return "FAIL";
  if (matches.some((result) => result.status === "PASS")) return "PASS";
  return "UNMAPPED";
}

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

export function renderReport(trace, results, commands) {
  const source = (item, label) => `<a href="${escape(encodeURI(`../${item.file}`))}">${escape(label)}</a> (${escape(item.file)}:${item.line})`;
  const sections = trace.requirements.map((requirement) => {
    const cases = trace.testCases.filter((test) => test.reqs.includes(requirement.id));
    const statuses = cases.map((test) => caseStatus(test, results));
    const status = statuses.includes("FAIL") ? "FAIL" : !statuses.length || statuses.includes("UNMAPPED") ? "UNMAPPED" : "PASS";
    const code = trace.codeItems.filter((item) => item.reqs.includes(requirement.id));
    return `<section><h2>${escape(requirement.id)} <span class="${status}">${status}</span></h2>
      <p>${source(requirement, "Requirement source")}</p>
      <p>Code: ${code.map((item) => source(item, item.name)).join(", ") || "No code tag"}</p>
      <ul>${cases.map((test) => `<li><strong class="${caseStatus(test, results)}">${caseStatus(test, results)}</strong> ${source(test, test.id)}</li>`).join("") || "<li>No documented cases</li>"}</ul></section>`;
  }).join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HASM Markdown traceability</title>
  <style>body{font:15px/1.6 sans-serif;background:#f4f3ee;color:#26343a;max-width:1100px;margin:auto;padding:1.5rem}section{border-top:1px solid #aeb9b9;padding:1rem 0}h2{font-size:1.1rem}pre{white-space:pre-wrap;overflow-wrap:anywhere}.PASS{color:#25613b}.FAIL{color:#a12626}.UNMAPPED{color:#785400}</style></head>
  <body><h1>HASM Markdown test and traceability report</h1>
  <p>Only exact executed case IDs are mapped. Unmapped includes manual cases and native tests without an exact case ID; it does not mean pass. Mock IPC does not establish native Tauri IPC coverage.</p>
  <h2>Commands</h2><ul>${commands.map((command) => `<li><strong class="${command.ok ? "PASS" : "FAIL"}">${command.ok ? "PASS" : "FAIL"}</strong> ${escape(command.name)}: ${escape(command.detail)} — <a href="${escape(command.log)}">log</a></li>`).join("")}</ul>
  <details><summary>Traceability diagnostics (${trace.failures.length} errors, ${trace.warnings.length} warnings)</summary><pre>${escape([...trace.failures, ...trace.warnings].join("\n"))}</pre></details>
  <h2>Executed cases</h2><ul>${results.map((result) => `<li class="${result.status}">${escape(`${result.status} ${result.id} ${result.name}`)}</li>`).join("") || "<li>No case results collected</li>"}</ul>
  <h2>Requirements</h2>${sections}</body></html>`;
}
