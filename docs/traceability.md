# Requirement / test / code traceability

HASM Markdown follows the host HASM traceability model: requirement definitions
in `docs/req/` use `REQ-MD-nn-nnn`, evaluation table rows in `docs/eval/` name
their requirement IDs and positive or negative type, and exported JavaScript
functions, classes and components, Rust public functions, structs and enums, and
Tauri commands carry requirement tags in the comment block directly above the
declaration (Rust attributes may intervene). Nested Git submodules are excluded.

Use a contiguous comment block with no blank line before the declaration. For
a named declaration exported later with `export default Name`, put the tag
above the declaration, not the export statement. Private helpers are covered
by their exported parent.

```jsx
// [REQ-MD-03-001] Display the active workspace's asset window.
function AssetWindow() { /* ... */ }
export default AssetWindow;
```

```rust
/// [REQ-MD-02-023] Persist the local Markdown buffer.
#[tauri::command]
pub fn save_local_markdown_buffer() { /* ... */ }
```

As in HASM, associate only requirements that the item implements or supports.
A tag records an association, not proof that the complete requirement is
satisfied. Do not attach an unrelated tag to make the gate pass. In particular,
the legacy full-archive extraction and non-atomic save paths do not by
themselves establish the selective-import or atomic-save requirements; their
unmapped items remain visible until an applicable requirement is established
or the implementation is reconciled.

Run `npm run test:traceability` to check the links and
`npm run build:traceability` to regenerate
[traceability-matrix.md](./traceability-matrix.md). The commands fail for
untagged scanned items, unknown requirement references, missing positive or
negative cases, and fewer than two distinct case IDs. A requirement without a
code tag produces a warning. A combined positive/negative case counts for both
types, but does not replace the two-distinct-cases rule.

The matrix links requirement and case IDs to named anchors on their respective
documentation rows. Preserve these anchors when editing the definitions or
cases; IDs must be unique within each document. The same test may be documented
in different evaluation files when it verifies multiple requirements.

The checker is a line-oriented audit, not a language parser: it covers declared
JavaScript exports and default exports of named declarations, and Rust `pub`
functions, structs, enums and Tauri command functions. It does not prove that a
tag is semantically correct or that a documented case is executable. Review
links and coverage when changing code. Existing gaps are intentionally reported
as failures; do not add speculative tags or scenarios merely to silence them.

Run `npm run test:all` to execute each sequence evaluator, the route guard
evaluator, the normal workflow, Rust tests, tooling tests and the traceability
gate. The command attempts all stages, writes runner logs and machine-readable
data under ignored `test-results/`, and creates `test-results/index.html`.
Each stage has a ten-minute timeout to accommodate a cold Rust build.
The self-contained dashboard follows HASM's three-column requirement, tagged
code, and documented-test view. Connections represent associations through a
shared requirement, not direct code-to-test dependencies. Green indicates
passed, red indicates failed, and dashed ochre indicates skipped or unmapped.
Search filters requirement groups and executed tests; result buttons filter
individual cases, while the requirement badge keeps its overall status.
Connections are redrawn after filtering and resizing, including narrow windows.
The dashboard lists failure details, runner logs and traceability diagnostics.
The report associates evaluation results only by exact case ID; cases without
an exact result, including manual and native-only scenarios, are **UNMAPPED**.
Unmapped is not a pass. Failure takes precedence over unmapped, then skipped,
then passing results. The command exits nonzero if any stage fails or cannot
start. A passing mocked browser IPC test is not evidence that the actual Tauri
command is registered or works.

Browser evaluation requires installed Node dependencies, Playwright Chromium
and available local ports; Rust execution requires the Rust and Tauri toolchain.
The test runner does not install these prerequisites.
