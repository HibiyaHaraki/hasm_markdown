# HASM Markdown 🌟

A desktop markdown editor built around a simple idea: keep the document, its media, and its save flow in one portable package.

## 📝 Project Notice

Thank you for your interest in the HASM project. This repository represents early-stage research and development. The project is still in its infancy, with significant architectural work and refinement ongoing. 

We are developing this project thoughtfully at our own pace, prioritizing stability and careful design decisions over rapid expansion. **At this time, we are not accepting external contributions.** We appreciate your understanding as we establish a solid foundation for future growth.

For detailed architectural information and design decisions, please refer to the [documentation](docs/arch/).

## 🧭 Architecture at a glance

```mermaid
flowchart LR
    A[Markdown editor] --> B[Local temp workspace]
    B --> C[main.md + assets.json + assets/]
    C --> D[Save / Export]
    D --> E[.hasmmd archive or folder]
    E --> F[Portable package]
```

| Layer | Purpose | Notes |
|---|---|---|
| Temp workspace | Live editing | Fast local save and asset mapping |
| Package target | Final storage | `.hasmmd` archive or regular folder |
| CLI | Validation and preview | `verify`, `preview`, `open` |

## ✅ Current status

Progress verified from the repository history on **2026-08-14**:

| Area | Status |
|---|---|
| Editor editing and revision behavior | ✅ |
| Markdown preview and missing-asset warnings | ✅ |
| Asset registration, aliases, and soft deletion | ✅ |
| Archive and folder open/save/export flow | ✅ |
| Workspace locking and close/reopen lifecycle | ✅ |
| Automated sequence and normal-workflow evaluations | ✅ |
| Advanced metadata and broader packaging | 🚧 |

The current automated coverage validates the storage/state workflow and focused
sequence checks. Native GUI acceptance still requires running the packaged Tauri
application.

## File attachments

Use **Assets → Select file** to register one file at a time. Images are inserted
as `![alt](asset:alias)` and other files as `[alias](asset:alias)`; either form
can reference any registered file.

- Images: PNG, JPEG, GIF, WebP, SVG, BMP, AVIF and ICO.
- Text: UTF-8 `.txt`, `.log`, source code and other listed text extensions appear
  as literal text. HTML is rendered in a sandbox without scripts or network access.
- PDF, MP3, WAV, OGG, M4A, MP4 and WebM use the webview's viewer or media
  controls when available.
- Other files, including unrecognized binary formats and invalid UTF-8 text,
  appear as downloadable attachments. Every readable attachment also has a
  download link.

Preview support depends on the webview's codecs and PDF viewer. Asset bytes are
loaded into memory, so available memory and webview limits constrain file size.
See the [asset management architecture](docs/arch/12-SEQ-MD-03_AssetManagement.md)
for the complete text-extension list and storage behavior.

## Efficient writing

- Use the editor toolbar for headings, bold/italic, links, inline/fenced code,
  quotes, lists, task lists and table templates. Selected text stays selected
  across toolbar focus.
- Shortcuts: `Ctrl/Cmd+B` (bold), `I` (italic), `K` (link), `E` (inline code),
  `F` or `H` (find/replace), `Z` (undo), `Shift+Z` (redo); `Ctrl+Y` also redoes.
  `Ctrl/Cmd+S` remains disabled; package saving is an explicit menu action.
- Enter continues lists and unchecked tasks; Enter on an empty item exits it.
  Shift+Enter inserts a plain newline. Tab/Shift+Tab indent/outdent with two spaces.
- Find/replace is literal with optional case matching, wraparound navigation,
  live counts and undoable Replace all. Escape closes the search panel.
- Search assets by alias in the shelf or Assets drawer. Insert reuses the
  selected asset at your retained cursor without uploading it again.
- Undo history is local to the current workspace session (up to 200 prior edits).

Run `npm run check:seq-md-02` for authoring, asset-reuse and autosave regression
coverage. See [requirements](docs/req/11-REQ-MD-02_Editor.md) and
[evaluation cases](docs/eval/11-EVL-MD-02_Editor.md).

## 🧩 Project structure

```text
hasm_markdown/
├── src/                  # React UI and editor experience
├── src-tauri/            # Tauri + Rust backend and CLI logic
├── docs/                 # architecture, requirements, evaluation docs
├── public/               # static assets
├── scripts/              # smoke/build checks
├── package.json          # frontend scripts and dependencies
├── vite.config.js        # Vite config
├── LICENSE               # GPL v3+
├── index.html            # app entry
└── README.md             # project overview
```

## 🗺️ Roadmap

| Phase | Focus |
|---|---|
| Now | editor, preview, asset diagnostics, and workspace lifecycle |
| Next | native GUI acceptance and continued save/export hardening |
| Later | metadata controls, richer packaging, sharing experience |

## 🛠️ Tech stack

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)](https://tauri.app/)
[![Rust](https://img.shields.io/badge/Rust-1.7%2B-000000?logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Bootstrap](https://img.shields.io/badge/Bootstrap-5-7952B3?logo=bootstrap&logoColor=white)](https://getbootstrap.com/)
[![Markdown](https://img.shields.io/badge/Markdown-Ready-000000?logo=markdown&logoColor=white)](https://daringfireball.net/projects/markdown/)

## 📚 Docs

- [System overview](docs/arch/01-system-overview.md)
- [Package structure](docs/arch/00-hasm_markdown-structure.md)
- [Directory structure](docs/arch/02-directory-structure.md)
- [CLI interface](docs/00-cli-interface.md)

## ▶️ Quick start

```bash
npm install
npm run tauri dev
```

For production build:

```bash
npm run build
npm run tauri build
```

## 📜 License

This project is licensed under the GNU General Public License v3.0 or later. See [LICENSE](LICENSE).

The GPL warranty disclaimer and limitation of liability are summarized in the
[Legal Notice](docs/legal-notice.md). The [LICENSE](LICENSE) remains the
controlling legal text.
