# REQ-MD-06: Global Menu Notifications, Save State Indicator, and Dynamic Color Theme Switching Requirements

## 1. Functional Requirements

### 1.1 Global Menu & Diagnostic Notifications

* **`REQ-MD-06-001` (Persistent Global Menu Accessibility):** The system shall render a persistent Global Menu trigger inside the root application shell (`AppLayout`), making it accessible across all route pages (`/select`, `/editor`, `/loading-model`, `/error-model`, `/error-app`). <a name="req-md-06-001"></a>
* The header, status, drawer, editor chrome, asset panel, and dialogs shall follow HASM's theme-aware bordered visual language while retaining the Markdown-specific controls and responsive layout.
* **`REQ-MD-06-002` (Error List Notification):** The Global Menu shall aggregate and display active error records (`missingAssets` tags referenced in `main.md` but missing physically, plus process lock conflicts) in a dedicated Error List view with badge count indicators. <a name="req-md-06-002"></a>
* **`REQ-MD-06-003` (Warning List Notification):** The Global Menu shall aggregate and display active warning records (unregistered orphan files in `assets/` and soft-deleted asset references) in a dedicated Warning List view. <a name="req-md-06-003"></a>
* **`REQ-MD-06-004` (Direct Error Navigation):** Clicking an item in the Error List shall scroll the main code editor to the relevant line decorator and highlight the missing asset tag. <a name="req-md-06-004"></a>
* **`REQ-MD-06-005` (Header Diagnostics Summary):** The header shall provide a Diagnostics control next to the hamburger menu that opens its error and warning list on hover or keyboard focus. <a name="req-md-06-005"></a>

---

### 1.2 Real-Time Save State Indicator

* **`REQ-MD-06-010` (Unsaved Changes Status Readout):** When `isDirty === true`, the header and Global Menu shall immediately render an "Unsaved Changes (*)" indicator status. <a name="req-md-06-010"></a>
* **`REQ-MD-06-011` (Active Save/Autosave Progress Readout):** When an autosave or explicit save IPC command is executing (`isSaving === true`), the system shall display a "Saving / Syncing..." indicator with a spinner animation. <a name="req-md-06-011"></a>
* **`REQ-MD-06-012` (Autosave Timestamp Readout):** Upon successful local autosave completion (`isDirty === false`), the system shall display "Autosaved Locally at HH:mm:ss" using the formatted epoch timestamp. <a name="req-md-06-012"></a>
* **`REQ-MD-06-013` (Master Target Sync Readout):** Upon successful completion of an explicit save/export (`SEQ-MD-04`), the system shall display "Master Target Synced". <a name="req-md-06-013"></a>
* **`REQ-MD-06-014` (Workspace Target Tooltip):** Hovering or keyboard-focusing the header save-state readout shall show the current workspace `targetPath`, identifying the active local folder or `.hasmmd` archive package. <a name="req-md-06-014"></a>
* **`REQ-MD-06-015` (Workspace Path and Sync Summary):** The top of the hamburger menu shall display the temporal local workspace path and active local-folder or archive target path. Each path shall have a state mark: Current/Synced, Pending, or Unavailable. A clean `Ready` workspace shall mark both paths Current/Synced. <a name="req-md-06-015"></a>

---

### 1.3 App-Wide 3-Color Theme Selector

* **`REQ-MD-06-020` (Color Pattern Support):** The system shall expose every UI color pattern exported by `src/hasm_color_pattern`, including the standardized compatibility patterns **`Light`**, **`Dark`**, and **`High-Contrast`**. <a name="req-md-06-020"></a>
* **`REQ-MD-06-021` (App-Wide Theme Application):** Selecting a theme shall dynamically update the CSS variables (`data-theme`) across the entire root application DOM without requiring a page reload or window restart. <a name="req-md-06-021"></a>
* **`REQ-MD-06-022` (High-Contrast Red Warning Accessibility):** In `High-Contrast` mode, all error decorators, missing asset warning spans, and badge indicators shall enforce pure high-visibility red (`#ff0000` text / `#ffffff` contrast background) for accessibility compliance. <a name="req-md-06-022"></a>
* **`REQ-MD-06-023` (Theme Preference Persistence):** The system shall persist the selected pattern ID in `localStorage`; standard compatibility modes shall also be passed to the Rust backend for `AppConfig` storage. Upon application boot (`SEQ-MD-01`), the saved pattern shall be applied automatically. <a name="req-md-06-023"></a>
* **`REQ-MD-06-024` (Independent Editor Appearance):** The Global Menu shall provide Light and Dark editor appearance controls persisted locally and independent from the application color-pattern selection. <a name="req-md-06-024"></a>
* **`REQ-MD-06-025` (Collapsed Drawer Sections):** File and Appearance controls shall be collapsed when the hamburger menu opens and expandable by their section controls. <a name="req-md-06-025"></a>

---

## 2. Non-Functional Requirements

### 2.1 Performance and Usability

* **`REQ-MD-06-100` (Instant Theme Switch SLA):** Theme palette switching shall complete DOM style re-calculation within **16ms (1 frame)** across all active components. <a name="req-md-06-100"></a>
* **`REQ-MD-06-101` (Non-Blocking Diagnostic Subscription):** Subscribing to store updates for live error/warning badge counts and save state readouts shall not introduce rendering lag in the main Markdown editor during continuous keystrokes. <a name="req-md-06-101"></a>

## 3. Implementation Traceability

The requirements are implemented by the root shell in `src/main.jsx`, the diagnostics/theme surface in `src/Menu.jsx`, variables consumed from `src/hasm_color_pattern`, and the `get_app_theme_config` / `update_app_theme_config` commands in `src-tauri/src/commands/mod.rs`. The shell is rendered on boot and editor states. Soft-deleted referenced assets are presented in the Warning List while physically missing or unknown aliases remain in the Error List.

---