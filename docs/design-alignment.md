# HASM and HASM Markdown design alignment

HASM and HASM Markdown are sibling applications. For equivalent UI surfaces,
compare with the host's `src/App.css` and `src/pages/PanelCard.css` before
changing the Markdown implementation. The host remains independently owned;
this mapping does not require either application to import the other's files.

| Surface | HASM reference | HASM Markdown implementation | Alignment / intentional difference |
| --- | --- | --- | --- |
| Application chrome | Gothic stack and lined `.app-shell` in `src/App.css` | `.Main` and theme variables in `src/main.css` | Same Gothic chrome and lined shell. Markdown reading surfaces retain serif typography. |
| Selection, loading and error | `.panel-layout` / `.panel-card` in `src/pages/PanelCard.css` | `.BootScreen` / `.BootScreen_Panel` in `src/main.css` | Same 620px maximum, border, theme-aware surface, shadow, and responsive padding, including 28px 22px at 560px or narrower. |
| Theme and controls | Shared color-pattern APIs and themed Bootstrap controls | `src/hasm_color_pattern` and themed controls in `src/main.css` | Both use the shared color patterns; readable accent tokens protect contrast in Markdown. |
| Main workflow | Model navigation and entity views | Split editor, preview and off-canvas workspace menu | Different tasks require different layouts; preserve shared typography, spacing, borders and theme behavior rather than duplicating host navigation. |

Use [design-policy.md](./design-policy.md) for editor-specific requirements.
The responsive selection evaluator `TC-MD-01-DESIGN-001` checks the panel
geometry in light and dark themes. It does not establish full visual parity for
every page, dialog, theme or breakpoint; compare those surfaces when changed.
