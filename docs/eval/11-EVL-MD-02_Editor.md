# EVL-MD-02: Text Editing, Dynamic Asset Path Resolution, Live Missing/Deleted Red-Highlighting, and Local Autosave Evaluation Specification

This document defines the comprehensive test matrix, acceptance criteria, and traceability mapping for validating custom `markdown-it` asset resolution (`resolvedPath`), live red-text warning rendering for missing/soft-deleted assets (`isDeleted`), code editor warning decorators, diff tracking (`isDirty`), explicit unbinding of manual save shortcuts (`Ctrl+S`), independent editor appearance/syntax colors, and 3-second periodic local-only autosaves inside the `App Local` sandbox.

The executable evaluation command is `npm run check:seq-md-02`. It runs pure resolver checks, a warmed five-reference median responsiveness check capped at 100 ms, a 100-reference stress guard capped at 500 ms, a Playwright browser fixture with multiple active/missing/soft-deleted assets, deterministic fake-IPC autosave success/failure checks including post-autosave diagnostics monitoring, and the editor interaction checks. Rust storage checks run through `npm run check:tauri-build` and include an inline valid `.hasmmd` archive fixture with two manifest-backed assets.

---

## Efficient authoring regression cases

All cases below execute in `npm run check:seq-md-02`. Transformation cases use
the production helper; interaction cases mount the actual React editor and
drive browser selection, controls and keyboard events. Existing autosave cases
continue to check the actual frontend invoke payload with mocked IPC. No new
backend command is introduced, and these tests do not claim native webview
or filesystem coverage.

| Test ID | Trace Requirement ID | Test Type | Scenario and expected result |
| --- | --- | --- | --- |
| **`TC-MD-02-EDIT-001`** <a name="tc-md-02-edit-001"></a> | `REQ-MD-02-110` `REQ-MD-02-111` `REQ-MD-02-112` | Positive | Verify formatting/toggle offsets, selected-line boundaries, ordered/task continuation, heading conversion, indentation round trip, and literal case-insensitive search. |
| **`TC-MD-02-EDIT-002`** <a name="tc-md-02-edit-002"></a> | `REQ-MD-02-110` `REQ-MD-02-111` `REQ-MD-02-112` | Negative | Empty lists exit; fenced code does not continue lists; outdent preserves unindented text; empty/unmatched queries do not match; Unicode does not shift offsets; embedded backticks remain protected; backward selections are normalized. |
| **`TC-MD-02-EDIT-003`** <a name="tc-md-02-edit-003"></a> | `REQ-MD-02-110` | Positive | Format a backward selection with the toolbar, verify preview, undo/redo, Ctrl and Meta shortcuts, link placeholder selection and heading control. |
| **`TC-MD-02-EDIT-004`** <a name="tc-md-02-edit-004"></a> | `REQ-MD-02-111` `REQ-MD-02-110` | Positive / Negative | Continue/exit a list, indent/outdent selected lines without touching the next line, replace a selection with Enter, ignore a composing Enter event and undo the replacement; typing after a terminal newline stays on the new line. |
| **`TC-MD-02-EDIT-005`** <a name="tc-md-02-edit-005"></a> | `REQ-MD-02-112` | Positive | Open find by shortcut; verify counts and wrap navigation; replace literal dots with literal `$&`; undo Replace all as one edit; check case-sensitive and empty single replacement. |
| **`TC-MD-02-EDIT-006`** <a name="tc-md-02-edit-006"></a> | `REQ-MD-02-112` | Negative | Empty and unmatched queries disable actions and preserve content; Escape closes the panel. |
| **`TC-MD-02-EDIT-007`** <a name="tc-md-02-edit-007"></a> | `REQ-MD-02-110` | Positive / Negative | Type after syntax refresh; undo/redo restores text; paste with conflicting HTML imports only literal plain text and normalizes newlines; undo removes the paste. |
| **`TC-MD-02-EDIT-008`** <a name="tc-md-02-edit-008"></a> | `REQ-MD-02-110` | Positive | Verify every icon-only formatting/find control has an accessible name, hover label, and icon; invoke each formatting action in the real editor, verify exact Markdown and dirty state, and undo each transformation; no browser exceptions occur. |
| **`TC-MD-02-EDIT-009`** <a name="tc-md-02-edit-009"></a> | `REQ-MD-02-110` `REQ-MD-02-112` `REQ-MD-03-041` | Positive / Negative | Check foreground/background contrast of new controls, focused inputs, disabled actions and heading options at 4.5:1 or above in every application palette. With find and assets open at 390px width, controls do not overflow and the editor remains usable. |
| **`TC-MD-02-EDIT-010`** <a name="tc-md-02-edit-010"></a> | `REQ-MD-02-110` | Positive | Apply heading formatting through the mounted toolbar and verify the exact transformed content reaches `save_local_markdown_buffer` through frontend IPC. |
| **`TC-MD-03-EDIT-001`** <a name="tc-md-03-edit-001"></a> | `REQ-MD-03-041` | Positive | Search aliases with different casing in both asset surfaces; insert the chosen existing reference at a cursor retained across search/menu focus; undo shelf insertion. |
| **`TC-MD-03-EDIT-002`** <a name="tc-md-03-edit-002"></a> | `REQ-MD-03-041` | Negative | Deleted/unmatched searches expose no insertion actions, announce no matching assets, and clearing search restores active entries. |

---

## Preconditions and Verification

Preconditions describe the document and application state required for each assertion. A server HTTP response alone is insufficient; the evaluated page must also render the editor fixture.

| Precondition | Verification | Current automation status |
| --- | --- | --- |
| Node dependencies and Playwright Chromium are installed, and the evaluation Vite port is available. | CI installs dependencies/browser; the script launches Vite with `--strictPort` and polls the server URL. | Satisfied when Vite launches; a port conflict fails the command. |
| Resolver cases receive a manifest with deterministic active, missing, and soft-deleted entries. | The script constructs manifest fixtures before calling the resolver. | Satisfied. |
| Browser cases begin with a mounted editor, preview, and mock workspace payload. | The `?eval=md02` fixture registers Tauri IPC mocks before page navigation and waits for editor controls. | Satisfied by the browser fixture. |
| Autosave cases have a controllable dirty buffer and an explicit success or failure IPC response. | The fixture records `save_local_markdown_buffer` calls and returns deterministic results. | Satisfied by mocks; not a real filesystem-permission test. |
| The real App Local directory is writable for the 3-second autosave and atomic-write scenarios. | Run the desktop cases against a real Tauri workspace and inspect `<AppLocalDataDir>/<UUID>/main.md`. | Not established by the mocked browser harness. |

## 1. Desktop App Level Tests (E2E / System Integration)

| Test ID | Trace Requirement ID | Test Type | Precondition | Test Scenario | Test Steps | Expected Result |
| --- | --- | --- | --- | --- | --- | --- |
| **`TC-MD-02-E2E-001`** <a name="tc-md-02-e2e-001"></a> | `REQ-MD-02-003` `REQ-MD-02-004` | Positive (Red-Text Highlighting) | Mounted workspace contains a missing or soft-deleted asset reference. | Editor Load with Missing or Soft-Deleted Asset Tags | 1. Open workspace with `missingAssets = [{ alias: "diag.png" }]` or `isDeleted: true`. 2. Render `/editor`. | 1. Preview pane displays `<span class="missing-asset-warning">` in red text. 2. Code editor applies red background decorator to corresponding line. |
| **`TC-MD-02-E2E-002`** <a name="tc-md-02-e2e-002"></a> | `REQ-MD-02-005` | Positive (Live Typing Red-Text Update) | Mounted editor has an editable text buffer. | Type Missing Asset Tag in Live Editor | 1. Type `![missing](asset:unregistered)` into editor. | 1. Preview updates within 16ms, rendering red text span. 2. Code editor line receives red warning decorator dynamically. |
| **`TC-MD-02-E2E-003`** <a name="tc-md-02-e2e-003"></a> | `REQ-MD-02-012` | Positive (Shortcut Interception) | Mounted editor has a writable text buffer. | Attempt Manual Save via Keyboard Shortcut (Ctrl+S / Cmd+S) | 1. Modify text buffer in editor. 2. Press `Ctrl+S` (or `Cmd+S` on macOS). 3. Inspect IPC calls and disk I/O. | 1. Shortcut is intercepted and ignored. 2. Heavy archive packaging IPC is **NOT** invoked. 3. No system freeze or I/O spike occurs. |
| **`TC-MD-02-E2E-004`** <a name="tc-md-02-e2e-004"></a> | `REQ-MD-02-020` `REQ-MD-02-024` | Positive (Local Autosave Loop and Diagnostics Monitoring) | Mounted workspace has a writable App Local `main.md`. | Modify Text Buffer and Wait 3 Seconds | 1. Type text into editor (`isDirty = true`). 2. Wait 3 seconds. 3. Inspect Diagnostics. | 1. Fast local autosave triggers automatically. 2. `<UUID>/main.md` in `App Local` is updated. 3. Header status updates to "Autosaved locally at HH:mm:ss". 4. Missing/deleted asset errors are recalculated and backend warning records remain available. |
| **`TC-MD-02-E2E-005`** <a name="tc-md-02-e2e-005"></a> | `REQ-MD-02-025` | Negative (Local Autosave Fail) | Mounted workspace has a read-only App Local `main.md`. | Local Autosave Failure Due to Write Error | 1. Set `<UUID>/main.md` permissions to read-only in `App Local`. 2. Modify text in editor. 3. Wait 3 seconds. | 1. Local autosave fails gracefully. 2. `isDirty` remains `true`. 3. Warning Toast appears ("Local autosave failed: Disk write error"). |
| **`TC-MD-02-E2E-006`** <a name="tc-md-02-e2e-006"></a> | `REQ-MD-02-103` | Positive (Readable Application Typography and Layout) | Mounted editor has a Markdown document with headings, paragraphs, lists, quotations, and code. | Check HASM Chrome and Markdown Typography | 1. Open the editor and enter representative Markdown content. 2. Inspect computed application, editor, preview, and code typography and rendered elements. | 1. Application body and UI controls use Gothic sans-serif; editor, preview, and code use the serif stack. 2. Reading surfaces use 1.7–1.8 line height and at least 0.03em letter spacing. 3. Preview heading levels are visually distinct, paragraphs and lists have clear spacing, quotations are styled, and content stays within the preview width. |
| **`TC-MD-02-E2E-007`** <a name="tc-md-02-e2e-007"></a> | `REQ-MD-02-103` | Negative (Long Unbroken Text) | A regular editor fixture is open. | Check Long Markdown Text Does Not Overflow | Enter an unbroken string longer than the pane width. | The editor and preview wrap the text without horizontal overflow. |

---

## 2. React Level Tests (Frontend Component & UI Store State)

| Test ID | Trace Requirement ID | Test Type | Precondition | Component / Target | Test Steps | Expected Result |
| --- | --- | --- | --- | --- | --- | --- |
| **`TC-MD-02-REACT-001`** <a name="tc-md-02-react-001"></a> | `REQ-MD-02-001` `REQ-MD-02-002` | Positive (Streaming Protocol) | Mode A manifest contains an active `diagram` asset. | `MarkdownEditor.tsx` | 1. Render `![alt](asset:diagram)` in Mode A (ZIP Archive). | 1. `src` attribute is rewritten to `asset-stream://<UUID>/<asset_uuid>`. |
| **`TC-MD-02-REACT-002`** <a name="tc-md-02-react-002"></a> | `REQ-MD-02-002` | Positive (Local Protocol) | Local manifest contains an active asset with an absolute `resolvedPath`. | `MarkdownEditor.tsx` | 1. Render `![alt](asset:diagram)` with local absolute `resolvedPath`. | 1. `src` attribute is rewritten to `asset://<resolved_absolute_path>`. |
| **`TC-MD-02-REACT-003`** <a name="tc-md-02-react-003"></a> | `REQ-MD-02-003` | Positive (Soft-Deleted Asset) | Manifest contains `deleted` with `isDeleted: true`. | `MarkdownEditor.tsx` | 1. Render `![alt](asset:deleted)` where asset has `isDeleted: true`. | 1. Output HTML contains `<span class="missing-asset-warning">![alt](asset:deleted) - Missing File</span>`. |
| **`TC-MD-02-REACT-004`** <a name="tc-md-02-react-004"></a> | `REQ-MD-02-011` | Positive (Dirty Computation) | Store has matching `rawContent` and `lastSavedContent`. | `usePackageStore` | 1. Modify `rawContent`. 2. Revert `rawContent` to match `lastSavedContent`. | 1. `isDirty` becomes `true` on edit. 2. `isDirty` reverts to `false` when text matches saved state. |
| **`TC-MD-02-REACT-005`** <a name="tc-md-02-react-005"></a> | `REQ-MD-02-021` | Positive (Skip Autosave) | Autosave loop has a clean mounted workspace. | `AutosaveLoop.tsx` | 1. Trigger 3s timer with `isDirty = false`. | 1. IPC `save_local_markdown_buffer` command is NOT invoked. |
| **`TC-MD-02-REACT-006`** <a name="tc-md-02-react-006"></a> | `REQ-MD-02-003` | Negative (Untrusted Image Text) | A Markdown image references an unregistered alias and has HTML-sensitive alt text. | `scripts/check-seq-md-02.mjs` | Render the missing image and inspect the warning HTML. | The missing tag is escaped and cannot inject an HTML element. |
| **`TC-MD-02-REACT-007`** <a name="tc-md-02-react-007"></a> | `REQ-MD-02-102` | Positive (Independent Appearance and Syntax) | A mounted editor has Markdown text and the appearance menu is available. | `scripts/check-seq-md-06.mjs` | Enter headings, list markers, a link, inline code, strong and emphasis; blur the editor, then switch it dark and light. | Each syntax category is marked after blur; the application theme and raw Markdown remain unchanged. This does not measure live syntax highlighting while typing. |
| **`TC-MD-02-REACT-008`** <a name="tc-md-02-react-008"></a> | `REQ-MD-02-102` | Negative (Plain Text) | A mounted editor accepts text. | `scripts/check-seq-md-06.mjs` | Enter plain text without Markdown syntax. | The raw text is preserved without syntax markers. |
| **`TC-MD-03-REACT-007`** <a name="tc-md-03-react-007"></a> | `REQ-MD-02-006` | Positive (Distinct Missing and Deleted Markers) | Mock workspace has unregistered, soft-deleted and active image references. | `scripts/check-seq-md-03.mjs` | Close the asset window after entering all three references. | The unregistered line has a strong error marker; the deleted line has only a warning marker. |
| **`TC-MD-03-REACT-008`** <a name="tc-md-03-react-008"></a> | `REQ-MD-02-006` | Negative (Valid Reference) | Mock workspace contains an active image. | `scripts/check-seq-md-03.mjs` | Replace missing references with the active image and close the asset window. | No stale error or warning gutter marker remains. |

---

## 3. Rust Level Tests (Backend Engine & Fast Local Disk I/O)

The browser smoke check (`npm run check:react-render`) covers the editor and preview mount without a Tauri runtime. The backend check (`npm run check:tauri-build`) covers the Rust workspace tests, including metadata-only archive mounting, folder path resolution, and local markdown persistence.

| Test ID | Trace Requirement ID | Test Type | Precondition | Rust Module / Function | Test Steps | Expected Result |
| --- | --- | --- | --- | --- | --- | --- |
| **`TC-MD-02-RUST-001`** <a name="tc-md-02-rust-001"></a> | `REQ-MD-02-023` | Positive (Fast Local Write) | App Local workspace directory exists and is writable. | `commands::save_local_markdown_buffer` | 1. Invoke `save_local_markdown_buffer` with UTF-8 text payload. | 1. Atomic write executed to `<AppLocalDataDir>/<UUID>/main.md`. 2. Operation completes within 5ms without touching ZIP archives. |
| **`TC-MD-02-RUST-002`** <a name="tc-md-02-rust-002"></a> | `REQ-MD-02-023` | Positive (Atomic Local Rename) | App Local workspace directory contains `main.md`. | `HasmMarkdownPackage::save_local` | 1. Invoke local autosave action. 2. Trace file system operations. | 1. Writes buffer to `<UUID>/main.md.tmp`. 2. Executes atomic rename over `<UUID>/main.md`. |
| **`TC-MD-02-RUST-003`** <a name="tc-md-02-rust-003"></a> | `REQ-MD-02-025` | Negative (Disk Full / Error) | App Local workspace contains an existing `main.md`. | `commands::save_local_markdown_buffer` | 1. Simulate I/O error during local file write. | 1. Returns `Err(PackageError::IoError)`. 2. Existing `main.md` in `App Local` remains uncorrupted. |