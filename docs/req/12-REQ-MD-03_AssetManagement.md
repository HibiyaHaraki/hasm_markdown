# REQ-MD-03: Asset Window Operations, Single-Asset Upload Constraint, Soft-Deletion (Delete Flag), and Dynamic Path Mapping Requirements

## 1. Functional Requirements

### 1.1 Asset Window Display & State Readout

* **`REQ-MD-03-001` (Asset Window Initialization):** Upon clicking the "Assets" toolbar button, the system shall mount the Asset Window (Modal or Sidebar) and read active package metadata (`manifest`, `missingAssets`, `warnings`) from `usePackageStore`. <a name="req-md-03-001"></a>
* **`REQ-MD-03-002` (Active Asset List Filtering):** The Asset Window shall render registered assets while filtering out entries marked as `isDeleted: true`. <a name="req-md-03-002"></a>
* **`REQ-MD-03-003` (Missing and Orphan Alerts Display):** The Asset Window shall render distinct alert badges for assets listed in `missingAssets` and unregistered orphan files. <a name="req-md-03-003"></a>

---

### 1.2 Single-Asset File-Picker Upload & Custom Alias Assignment

* **`REQ-MD-03-010` (Drag-and-Drop Unavailable):** The Asset Window shall not render a drag-and-drop target or register drag-and-drop handlers. <a name="req-md-03-010"></a>
* **`REQ-MD-03-011` (Single File Picker Constraint):** The OS file dialog invoked via the themed "Select file" button shall strictly enforce single-file selection mode. <a name="req-md-03-011"></a>
* **`REQ-MD-03-012` (Alias Naming Modal Prompt):** Upon selecting a file, the system shall display an Alias Naming Modal pre-filled with the sanitized base filename. <a name="req-md-03-012"></a>
* **`REQ-MD-03-013` (Alias Collision Validation):** The system shall validate the submitted alias string against all manifest keys (including both active assets and soft-deleted entries). If a collision is detected, the modal shall reject submission and render an inline error ("Alias or reserved name already exists in workspace history."). <a name="req-md-03-013"></a>
* **`REQ-MD-03-014` (Dynamic Path Binding without Heavy Copying):** Upon alias validation, the backend shall construct a `RuntimeAssetMetadata` entry binding the source absolute path to `resolvedPath` without executing immediate ZIP re-compression or heavy archive copying. <a name="req-md-03-014"></a>
* **`REQ-MD-03-015` (Inline Markdown Text Insertion):** If an active cursor is present, registration and shelf selection shall insert `![alt](asset:<custom_alias>)` for images, or `[<custom_alias>](asset:<custom_alias>)` for other files. <a name="req-md-03-015"></a>
* **`REQ-MD-03-016` (Pre-Save Runtime Image Display):** Before save/export, the editor, preview, asset shelf, and other image surfaces shall resolve image bytes from the registered absolute local source path without requiring an immediate workspace copy. <a name="req-md-03-016"></a>
* **`REQ-MD-03-017` (Preview Path Tooltip):** Hovering or keyboard-focusing an active asset in the Asset Window or editor asset shelf shall show a Bootstrap tooltip containing only its runtime `resolvedPath`, used for preview visualization. The tooltip shall not disclose other `assets.json` fields. <a name="req-md-03-017"></a>
* **`REQ-MD-03-041` (Search and Reuse Existing Assets):** Both the editor shelf and Asset Window shall offer labeled, case-insensitive alias substring search, ignoring surrounding search whitespace. Filtering shall never modify the manifest or include soft-deleted assets. Unmatched searches shall display an explicit empty-result message; clearing search shall restore active entries. The Asset Window shall provide an explicit Insert action in addition to the shelf action. Both shall insert the existing image/link `asset:` reference at the retained editor selection, even after searching or opening a menu, through the same undoable buffer-edit path without registration or filesystem I/O. <a name="req-md-03-041"></a>
* **`REQ-MD-03-040` (General File Attachments):** The single-file picker and backend shall accept readable files regardless of extension, retain their bytes on save, and resolve both image and link forms of `asset:` references. PNG, JPEG, GIF, WebP, SVG, BMP, AVIF and ICO render as images where supported by the webview. PDF, MP3, WAV, OGG, M4A, MP4 and WebM use sandboxed PDF or native media controls where supported. Supported UTF-8 text and code files render as escaped text; UTF-8 HTML renders in a sandbox without scripts or network resources. Other files and invalid UTF-8 shall have a named download placeholder. Missing, deleted or unreadable files shall show a warning rather than a download. <a name="req-md-03-040"></a>

---

### 1.3 In-Use Reference Inspection & Soft-Deletion (`isDeleted` Flag)

* **`REQ-MD-03-020` (Real-Time `main.md` Text Scan):** Upon clicking "Delete" for a selected asset, the system shall scan `usePackageStore.rawContent` for occurrences of `![*](asset:<target_alias>)`. <a name="req-md-03-020"></a>
* **`REQ-MD-03-021` (In-Use Warning Modal):** If the target alias is present in `rawContent`, the system shall display a warning dialog explicitly stating the line numbers affected before prompting for deletion confirmation. <a name="req-md-03-021"></a>
* **`REQ-MD-03-022` (Soft-Deletion Execution - `isDeleted` Flag):** Executing a delete action shall set `isDeleted: true` and attach `deletedAt: timestamp` on the target asset entry in `assets.json` and memory stores. The system shall **not** remove the metadata entry, UUID, or physical file during this action. <a name="req-md-03-022"></a>
* **`REQ-MD-03-023` (Progress Event Streaming):** During asset registration and soft-deletion operations, the Rust backend shall emit progress events (`asset_register_progress` and `asset_delete_progress`) to update the frontend UI status/spinner. <a name="req-md-03-023"></a>

---

### 1.4 State Synchronization & Missing Asset Recalculation

* **`REQ-MD-03-030` (Window Close Recalculation Trigger):** Closing or dismissing the Asset Window shall trigger a full recalculation of `missingAssets` and `warnings` arrays. <a name="req-md-03-030"></a>
* **`REQ-MD-03-031` (Soft-Deleted Asset Missing State Mapping):** Any asset tag referenced in `main.md` that maps to an entry with `isDeleted: true` shall be included in `missingAssets`. <a name="req-md-03-031"></a>
* **`REQ-MD-03-032` (Editor Decorator & Preview Red-Text Sync):** Upon recalculation, the frontend shall commit updated arrays to `usePackageStore`, updating red warning line decorators in the code editor and red-text spans in the preview pane. <a name="req-md-03-032"></a>

---

## 2. Non-Functional Requirements

### 2.1 Storage Integrity and Fast UI Responsiveness

* **`REQ-MD-03-100` (Collision-Free Asset History):** Retaining soft-deleted entries in `assets.json` shall prevent alias/UUID collisions and accidental duplicate key generation throughout the workspace session. <a name="req-md-03-100"></a>
* **`REQ-MD-03-101` (Instant Registration SLA):** Registering a new asset via absolute path binding (`resolvedPath`) shall complete within 10ms without blocking user UI interaction. <a name="req-md-03-101"></a>