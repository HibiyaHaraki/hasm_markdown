export function parseResults(output) {
  const plain = output.replace(/\x1b\[[0-9;]*m/g, "");
  const results = [];
  let current;
  for (const line of plain.split(/\r?\n/)) {
    const match = line.match(/^(PASS|FAIL|SKIP)\s+(TC-MD-[A-Za-z0-9-]+)\s+(.+)$/);
    if (match) {
      current = { status: match[1], id: match[2], name: match[3] };
      results.push(current);
    } else if (current?.status === "FAIL") {
      current.detail = `${current.detail ?? ""}${line}\n`;
    }
  }
  for (const result of results) if (result.detail) result.detail = result.detail.trim();
  return results;
}

export function caseStatus(testCase, results) {
  const matches = results.filter((result) => result.id === testCase.id);
  if (matches.some((result) => result.status === "FAIL")) return "FAIL";
  if (matches.some((result) => result.status === "SKIP")) return "SKIP";
  if (matches.some((result) => result.status === "PASS")) return "PASS";
  return "UNMAPPED";
}

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const displayStatus = (status) => ({ PASS: "passed", FAIL: "failed", SKIP: "skipped", UNMAPPED: "unmapped" })[status];

export function renderReport(trace, results, commands) {
  const source = (item) => `<a href="../${escape(item.file.split("/").map(encodeURIComponent).join("/"))}">${escape(`${item.file}:${item.line}`)}</a>`;
  const badge = (status) => `<span class="badge ${status}">${status.toUpperCase()}</span>`;
  const sections = trace.requirements.map((requirement) => {
    const cases = trace.testCases.filter((test) => test.reqs.includes(requirement.id));
    const statuses = cases.map((test) => caseStatus(test, results));
    const status = statuses.includes("FAIL") ? "failed" : !statuses.length || statuses.includes("UNMAPPED") ? "unmapped"
      : statuses.includes("SKIP") ? "skipped" : "passed";
    const code = trace.codeItems.filter((item) => item.reqs.includes(requirement.id));
    return `<article class="trace-row" data-requirement data-status="${status}">
      <svg class="connections" aria-hidden="true"></svg>
      <section class="trace-column"><h3>Requirement</h3><div class="node requirement">
        <div class="node-heading"><strong>${escape(requirement.id)}</strong>${badge(status)}</div>${source(requirement)}
      </div></section>
      <section class="trace-column"><h3>Code <span>${code.length}</span></h3>
        ${code.map((item) => `<div class="node code"><strong>${escape(item.name)}</strong><div>${source(item)}</div></div>`).join("") || '<div class="empty">No code tag</div>'}
      </section>
      <section class="trace-column"><h3>Documented tests <span>${cases.length}</span></h3>
        ${cases.map((test) => {
          const matches = results.filter((result) => result.id === test.id);
          const testStatus = displayStatus(caseStatus(test, results));
          const type = [test.positive && "Positive", test.negative && "Negative"].filter(Boolean).join(" / ") || "Other";
          return `<div class="node test" data-case data-status="${testStatus}">
            <div class="node-heading"><strong>${escape(test.id)}</strong>${badge(testStatus)}</div>
            <div>${type} &middot; ${source(test)}</div>
            <ul>${matches.map((item) => `<li>${badge(displayStatus(item.status))} ${escape(item.source ?? "Evaluation")}: ${escape(item.name)}${item.detail ? `<pre>${escape(item.detail)}</pre>` : ""}</li>`).join("") || "<li>No exact executed-test match</li>"}</ul>
          </div>`;
        }).join("") || '<div class="empty">No documented test</div>'}
      </section></article>`;
  }).join("\n");
  const count = (status) => results.filter((result) => result.status === status).length;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>HASM Markdown test and traceability report</title><style>
  :root{color-scheme:light;--ink:#24313b;--muted:#51616d;--paper:#f6f5f0;--panel:#fffefa;--border:#cbd2d1;--accent:#285b72}
  *{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:14px/1.55 system-ui,sans-serif}
  header{background:#e8edeb;border-bottom:1px solid var(--border)}.wrap{max-width:1500px;margin:auto;padding:1.5rem}
  h1,h2,h3,p{margin:0}h1{font-size:1.5rem}h2{font-size:1.15rem}h3{font-size:.78rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin-bottom:.55rem}
  h3 span{font-weight:normal}.subtitle,.meta{color:var(--muted)}.subtitle{margin-top:.25rem}
  .summary{display:flex;flex-wrap:wrap;gap:.65rem;margin:1.2rem 0}.metric{background:var(--panel);border:1px solid var(--border);padding:.6rem .9rem;min-width:8rem}
  .metric strong{display:block;font-size:1.25rem}.metric span{color:var(--muted);font-size:.8rem}
  .notice{border-left:3px solid #a48b56;padding:.6rem 1rem;background:#efeee5;margin-bottom:1.25rem}
  .toolbar{display:flex;flex-wrap:wrap;gap:.8rem;align-items:end;margin:1rem 0}.search{flex:1;min-width:15rem}
  label{display:block;font-weight:600;margin-bottom:.3rem}input{width:100%;padding:.55rem;border:1px solid #8a9a9e;background:var(--panel);color:var(--ink);font:inherit}
  .filters{display:flex;flex-wrap:wrap;gap:.3rem}button{font:inherit;padding:.45rem .7rem;border:1px solid #8a9a9e;background:var(--panel);color:var(--ink);cursor:pointer}
  button[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:#fffefa}button:focus-visible,input:focus-visible,a:focus-visible{outline:3px solid #a67525;outline-offset:2px}
  a{color:#20566d;overflow-wrap:anywhere}.trace-row{position:relative;display:grid;grid-template-columns:1fr 1fr 1.4fr;gap:2.5rem;border-top:1px solid var(--border);padding:1rem 0}
  .connections{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
  .connections path{fill:none;stroke-width:2}.connections .passed{stroke:#25613b}.connections .failed{stroke:#a12626}
  .connections .skipped,.connections .unmapped{stroke:#785400;stroke-dasharray:4 3}
  .trace-column{position:relative;min-width:0;pointer-events:none}.trace-column>*{pointer-events:auto}
  .node{background:var(--panel);border:1px solid var(--border);border-left:3px solid #77919a;padding:.7rem;margin-bottom:.5rem;overflow-wrap:anywhere}
  .requirement{border-left-color:#536e84}.code{border-left-color:#537c81}.test{border-left-color:#7d8d6a}.node-heading{display:flex;justify-content:space-between;align-items:start;gap:.5rem}
  .badge{display:inline-block;font-size:.7rem;font-weight:700;letter-spacing:.03em;padding:.1rem .4rem;border:1px solid currentColor;white-space:nowrap}
  .passed{color:#25613b}.failed{color:#a12626}.skipped,.unmapped{color:#785400}.empty{color:var(--muted);font-style:italic}
  ul{padding-left:1.2rem;margin:.5rem 0}li{margin:.35rem 0}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:.8rem}
  details{margin:1rem 0}summary{cursor:pointer;font-weight:600}table{border-collapse:collapse;width:100%;margin:1rem 0;background:var(--panel)}
  td,th{border:1px solid var(--border);padding:.6rem;text-align:left;vertical-align:top;overflow-wrap:anywhere}
  [hidden]{display:none!important}@media(max-width:800px){.wrap{padding:1rem}.trace-row{grid-template-columns:1fr;gap:.5rem;padding-left:1.5rem}table{display:block;overflow-x:auto}}
  </style></head><body><header><div class="wrap"><h1>HASM Markdown test &amp; traceability dashboard</h1>
  <p class="subtitle">Requirements, associated code and documented tests, with actual execution results</p>
  <p class="meta">Generated ${escape(new Date().toISOString())}</p></div></header><main class="wrap">
  <div class="summary" aria-label="Execution summary">
    <div class="metric"><strong>${trace.requirements.length}</strong><span>Requirements</span></div>
    <div class="metric"><strong>${count("PASS")}</strong><span>Tests passed</span></div>
    <div class="metric"><strong>${count("FAIL")}</strong><span>Tests failed</span></div>
    <div class="metric"><strong>${count("SKIP")}</strong><span>Tests skipped</span></div>
  </div>
  <p class="notice">Lines connect items through their shared requirement; they do not assert a direct code-to-test dependency.
  Only exact executed case IDs are mapped. Unmapped includes manual cases and native tests without an exact case ID; it does not mean pass.
  Requirement status summarizes documented matches, not code coverage. Mock IPC does not establish native Tauri IPC coverage.</p>
  <details open><summary>Commands and diagnostics</summary><ul>${commands.map((command) =>
    `<li>${badge(command.ok ? "passed" : "failed")} ${escape(command.name)}: ${escape(command.detail)} -
    <a href="${escape(command.log)}">full log</a></li>`).join("")}</ul>
  <details><summary>Traceability diagnostics (${trace.failures.length} errors, ${trace.warnings.length} warnings)</summary>
  <pre>${escape([...trace.failures, ...trace.warnings].join("\n"))}</pre></details></details>
  <h2>Requirement → code → documented tests</h2>
  <div class="toolbar"><div class="search"><label for="search">Search traceability and executed tests</label><input id="search" type="search" placeholder="Requirement, code, test or runner"></div>
  <div><label id="filter-label">Test result</label><div class="filters" role="group" aria-labelledby="filter-label">
  ${["all", "passed", "failed", "skipped", "unmapped"].map((status) => `<button type="button" data-filter="${status}" aria-pressed="${status === "all"}">${status[0].toUpperCase() + status.slice(1)}</button>`).join("")}
  </div></div></div>
  <p class="meta">Lines: <span class="passed">green = passed</span>, <span class="failed">red = failed</span>,
  <span class="unmapped">dashed ochre = skipped or unmapped</span>. Test branches show each case's result;
  shared lines summarize visible cases (failed takes precedence, then unmapped, then skipped).
  Requirement badges retain their overall status when filtered. Search matches the whole requirement group.</p>
  <div id="traceability">${sections}</div>
  <p id="no-requirements" class="empty" hidden>No matching requirements.</p>
  <h2>All executed tests (including tests without documentation mappings)</h2>
  <table><thead><tr><th>Result</th><th>Runner</th><th>Test name / ID</th></tr></thead><tbody>${results.map((result) =>
    `<tr data-result data-status="${displayStatus(result.status)}"><td>${badge(displayStatus(result.status))}</td><td>${escape(result.source ?? "Evaluation")}</td><td>${escape(`${result.id} ${result.name}`)}${result.detail ? `<pre>${escape(result.detail)}</pre>` : ""}</td></tr>`).join("")}</tbody></table>
  <script>
  const search = document.getElementById("search");
  const buttons = document.querySelectorAll("[data-filter]");
  const groups = document.querySelectorAll("[data-requirement]");
  const executed = document.querySelectorAll("[data-result]");
  let filter = "all";
  let pendingDraw;
  function scheduleDraw() {
    cancelAnimationFrame(pendingDraw);
    pendingDraw = requestAnimationFrame(drawConnections);
  }
  function drawConnections() {
    const mobile = window.matchMedia("(max-width: 800px)").matches;
    const drawings = [];
    groups.forEach(group => {
      const svg = group.querySelector(".connections");
      if (group.hidden) { drawings.push([svg, []]); return; }
      const base = group.getBoundingClientRect();
      const rect = node => {
        const r = node.getBoundingClientRect();
        return { left: r.left - base.left, right: r.right - base.left, middle: (r.top + r.bottom) / 2 - base.top };
      };
      const requirement = rect(group.querySelector(".requirement"));
      const codes = Array.from(group.querySelectorAll(".code"), rect);
      const tests = Array.from(group.querySelectorAll("[data-case]")).filter(test => !test.hidden);
      const statuses = tests.map(test => test.dataset.status);
      const aggregate = statuses.includes("failed") ? "failed" : statuses.includes("unmapped") ? "unmapped" :
        statuses.includes("skipped") ? "skipped" : statuses.length ? "passed" : "unmapped";
      const paths = [];
      const connect = (a, b, status, rail) => {
        let d;
        if (mobile) {
          d = "M " + a.left + " " + a.middle + " H " + rail + " V " + b.middle + " H " + b.left;
        } else {
          const x = (a.right + b.left) / 2;
          d = "M " + a.right + " " + a.middle + " C " + x + " " + a.middle + " " + x + " " + b.middle + " " + b.left + " " + b.middle;
        }
        paths.push({ d, status });
      };
      codes.forEach(code => connect(requirement, code, aggregate, 6));
      if (tests.length) {
        const testRects = tests.map(rect);
        if (codes.length) {
          if (mobile) {
            const junction = { left: 14, middle: (codes[codes.length - 1].middle + testRects[0].middle) / 2 };
            codes.forEach(code => connect(code, junction, aggregate, 14));
            testRects.forEach((test, i) => connect(junction, test, statuses[i], 14));
          } else {
            const junctionX = (codes[0].right + testRects[0].left) / 2;
            const junction = { left: junctionX, right: junctionX, middle: (codes[0].middle + testRects[0].middle) / 2 };
            codes.forEach(code => connect(code, junction, aggregate));
            testRects.forEach((test, i) => connect(junction, test, statuses[i]));
          }
        } else {
          testRects.forEach((test, i) => connect(requirement, test, statuses[i], 14));
        }
      }
      drawings.push([svg, paths]);
    });
    drawings.forEach(([svg, paths]) => {
      svg.replaceChildren(...paths.map(({ d, status }) => {
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", d);
        path.setAttribute("class", status);
        return path;
      }));
    });
  }
  function update() {
    const query = search.value.trim().toLowerCase();
    let visible = 0;
    groups.forEach(group => {
      const cases = group.querySelectorAll("[data-case]");
      cases.forEach(test => { test.hidden = filter !== "all" && test.dataset.status !== filter; });
      const statusMatch = filter === "all" || (cases.length ? Array.from(cases).some(test => !test.hidden) : filter === "unmapped");
      group.hidden = !statusMatch || !group.textContent.toLowerCase().includes(query);
      if (!group.hidden) visible++;
    });
    document.getElementById("no-requirements").hidden = visible !== 0;
    executed.forEach(row => {
      row.hidden = (filter !== "all" && row.dataset.status !== filter) || !row.textContent.toLowerCase().includes(query);
    });
    scheduleDraw();
  }
  search.addEventListener("input", update);
  buttons.forEach(button => button.addEventListener("click", () => {
    filter = button.dataset.filter;
    buttons.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    update();
  }));
  window.addEventListener("resize", scheduleDraw);
  if (document.fonts) document.fonts.ready.then(scheduleDraw);
  scheduleDraw();
  </script></main></body></html>`;
}
