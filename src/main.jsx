// ###################################################
// File Name : main.jsx
// Author : Hibiya Haraki
// Date : July 2026
// ###################################################
// Purpose : main.jsx
// Description : 
// ###################################################

// React
import React, { useCallback, useEffect, useState } from "react";
import ReactDOM from "react-dom/client";

// JSXs
import Menu from "./Menu"; // Menu Component
import HASM_Markdown_Editor from "./HASM_Markdown_Editor"; // HASM Markdown Editor Component
import AssetWindow from "./AssetWindow";
import {
  COLOR_PATTERN_OPTIONS,
  DEFAULT_COLOR_PATTERN,
  getMarkdownThemeVariables,
  getPatternById,
  getThemeVariables,
  isValidColorPattern,
} from "./hasm_color_pattern/src/index.js";

// CSS
import "./main.css";

// Bootstrap
import "bootstrap/dist/css/bootstrap.min.css";
import { Alert, Button, Container, Modal, ProgressBar, Stack } from "react-bootstrap";
import { EVENTS, Joyride } from "react-joyride";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";

// Logger
import { traceLog, debugLog, infoLog, warnLog, errorLog } from "./hasm_logger/src/react/logger.js";

const BACKEND_THEME_MODES = {
  sand: "Light",
  classic: "Dark",
  "high-contrast": "High-Contrast",
};
const isTauriRuntime = typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
const EMPTY_MARKDOWN = "# HASM Markdown\n\nCreate or open a workspace to begin.";
const EVALUATION_FIXTURE = {
  uuid: "eval-md-02",
  targetType: "Folder",
  tempDirPath: "C:/eval/temporal/eval-md-02",
  targetPath: "C:/eval/workspace",
  lastSavedContent: "![present](asset:present)\n![deleted](asset:deleted)",
  manifest: {
    version: "1",
    assets: {
      present: { uuid: "present.png", resolvedPath: "C:/eval/assets/present.png" },
      second: { uuid: "second.png", resolvedPath: "C:/eval/assets/second.png" },
      deleted: { uuid: "deleted.png", resolvedPath: "C:/eval/assets/deleted.png", isDeleted: true },
    },
  },
  missingAssets: [{ alias: "unknown", expectedRelativePath: "assets/unknown.png", referencedLines: [2] }],
};
const ASSET_EVALUATION_FIXTURE = {
  uuid: "eval-md-03",
  targetType: "Folder",
  tempDirPath: "C:/eval/temporal/eval-md-03",
  lastSavedContent: "# Assets\n\n![deleted](asset:deleted)",
  manifest: {
    version: "1",
    assets: {
      active: { uuid: "active.png", resolvedPath: "C:/eval/assets/active.png" },
      deleted: { uuid: "deleted.png", resolvedPath: "C:/eval/assets/deleted.png", isDeleted: true },
    },
  },
  missingAssets: [{ alias: "deleted", expectedRelativePath: "assets/deleted.png", referencedLines: [3] }],
  warnings: [],
};
const SAVE_EVALUATION_FIXTURE = {
  uuid: "eval-md-04",
  targetType: "Folder",
  tempDirPath: "C:/eval/temporal/eval-md-04",
  targetPath: "C:/eval/workspace",
  lastSavedContent: "# Save fixture",
  manifest: { version: "1", assets: {} },
  missingAssets: [],
  warnings: [],
};
const CLOSE_EVALUATION_FIXTURE = {
  uuid: "eval-md-05",
  targetType: "Folder",
  tempDirPath: "C:/eval/temporal/eval-md-05",
  targetPath: "C:/eval/workspace",
  lastSavedContent: "# Close fixture",
  manifest: { version: "1", assets: {} },
  missingAssets: [],
  warnings: [],
};
const evaluationMode = typeof window !== "undefined"
  ? new URLSearchParams(window.location.search).get("eval")
  : null;
const isEditorEvaluation = evaluationMode === "md02";
const isAssetEvaluation = evaluationMode === "md03";
const isSaveEvaluation = evaluationMode === "md04";
const isCloseEvaluation = evaluationMode === "md05";
const DEMO_MODEL = {
  uuid: "demo-model",
  targetType: "Folder",
  tempDirPath: "Demo model",
  targetPath: "No external folder or archive",
  lastSavedContent: "# Field Notes\n\nA quiet place for observations.\n\n![HASM Markdown](asset:morning-light)\n\n## Checklist\n\n- [x] Record a detail\n- [ ] Note a question\n- [ ] Try an asset",
  rawContent: "# Field Notes\n\nA quiet place for observations.\n\n![HASM Markdown](asset:morning-light)\n\n## Checklist\n\n- [x] Record a detail\n- [ ] Note a question\n- [ ] Try an asset",
  isLoaded: true,
  isDirty: false,
  isDemo: true,
  manifest: {
    version: "1",
    assets: {
      "morning-light": {
        uuid: "morning-light",
        resolvedPath: "/favicon.png",
      },
    },
  },
  missingAssets: [],
  warnings: [],
};

const DEMO_TOUR_STEPS = [
  {
    target: ".HASM_Markdown_Editor_EditorCol_Title",
    title: "Write Markdown",
    content: "Edit the sample text in the editor. This demo is temporary and does not save to an external workspace.",
  },
  {
    target: ".HASM_Markdown_Editor_ViewerCol_Title",
    title: "Review the preview",
    content: "The preview renders your Markdown as you write. Use the workspace menu to change the view and text size.",
  },
  {
    target: ".EditorAssetShelf_Count",
    title: "Insert assets",
    content: "Show the asset shelf and select an alias to insert its asset: Markdown reference at the cursor.",
  },
  {
    target: ".Menu_Toggle",
    title: "Workspace menu",
    content: "Use the menu for file actions, themes, focus modes, and the asset library. Create or open a workspace from the selection page to save your own work.",
  },
];

function DemoTourTooltip({ step, index, size, isLastStep, tooltipProps, backProps, primaryProps, skipProps }) {
  return (
    <div {...tooltipProps} role="dialog" aria-labelledby="demo-tour-title" aria-describedby="demo-tour-content" className="DemoTour">
      <h2 id="demo-tour-title">{step.title}</h2>
      <p className="DemoTour_Progress" aria-live="polite">Step {index + 1} of {size}</p>
      <p id="demo-tour-content">{step.content}</p>
      <div className="DemoTour_Actions">
        <Button {...skipProps} variant="outline-secondary">Skip tour</Button>
        <Button {...backProps} variant="outline-secondary" disabled={index === 0}>Back</Button>
        <Button {...primaryProps} variant="primary">{isLastStep ? "Finish" : "Next"}</Button>
      </div>
    </div>
  );
}

function getRelativeLuminance(hexColor) {
  const hex = String(hexColor).replace("#", "");
  if (hex.length !== 6) return 0.5;
  const channels = [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const linear = channels.map((channel) => channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return (0.2126 * linear[0]) + (0.7152 * linear[1]) + (0.0722 * linear[2]);
}

function getEditorSelectionOffsets(element) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || !element.contains(selection.anchorNode)) return { start: 0, end: 0 };
  const measure = (node, offset) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    range.setEnd(node, offset);
    return range.toString().length;
  };
  return { start: measure(selection.anchorNode, selection.anchorOffset), end: measure(selection.focusNode, selection.focusOffset) };
}

function setEditorSelectionOffsets(element, start, end) {
  const locate = (offset) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let remaining = offset;
    let node = walker.nextNode();
    while (node) {
      if (remaining <= node.textContent.length) return { node, offset: remaining };
      remaining -= node.textContent.length;
      node = walker.nextNode();
    }
    return { node: element, offset: element.childNodes.length };
  };
  const range = document.createRange();
  const startPosition = locate(start);
  const endPosition = locate(end);
  range.setStart(startPosition.node, startPosition.offset);
  range.setEnd(endPosition.node, endPosition.offset);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function getContrastRatio(firstColor, secondColor) {
  const first = getRelativeLuminance(firstColor);
  const second = getRelativeLuminance(secondColor);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

function getReadableThemeColors(colors) {
  const accent = getContrastRatio(colors.mainColor, colors.textBackgroundColor) >= 4.5
    ? colors.mainColor
    : colors.textColor;
  const onAccent = getContrastRatio(colors.textColor, colors.mainColor) >= getContrastRatio(colors.textBackgroundColor, colors.mainColor)
    ? colors.textColor
    : colors.textBackgroundColor;
  return { accent, onAccent };
}

function normalizePackagePayload(result, fallbackMarkdown = EMPTY_MARKDOWN) {
  const packageValue = Array.isArray(result) ? result[0] : result;
  const markdown = Array.isArray(result)
    ? result[1]
    : packageValue?.rawContent ?? packageValue?.content ?? fallbackMarkdown;

  debugLog("[SEQ-MD-01][STATE] normalize PackageStatePayload", {
    uuid: packageValue?.uuid,
    targetType: packageValue?.targetType,
  });
  return {
    ...packageValue,
    rawContent: markdown,
    isLoaded: true,
    isDirty: false,
    targetType: packageValue?.targetType ?? "Unbound",
    tempDirPath: packageValue?.tempDirPath ?? packageValue?.temp_dir_path ?? null,
    targetPath: packageValue?.targetPath ?? packageValue?.hasmmd_local_path ?? null,
    manifest: packageValue?.manifest ?? { version: "1", assets: {} },
    missingAssets: packageValue?.missingAssets ?? [],
    warnings: packageValue?.warnings ?? [],
  };
}

function getLaunchTarget() {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  return params.get("path") ?? params.get("target");
}

function isUnknownCommandError(error) {
  const message = String(error ?? "").toLowerCase();
  return message.includes("unknown command") || message.includes("command not found");
}

function BootScreen({ phase, error, onOpen, onTutorialOpen, onDemoOpen }) {
  const isLoading = phase === "loading";
  const title = isLoading ? "Opening workspace" : phase === "error" ? "Workspace could not be opened" : "Open a workspace";
  const message = isLoading
    ? "Preparing metadata and resolving asset paths..."
    : phase === "error"
      ? error
      : "Open an archive, mount a folder, or create a new workspace.";

  return (
    <main className="BootScreen">
      <section className={`BootScreen_Panel${phase === "error" ? " BootScreen_Panel_Error" : ""}`} aria-live="polite">
        <p className="BootScreen_Kicker">HASM MARKDOWN WORKSPACE</p>
        <h1>{title}</h1>
        <p className="BootScreen_Message">{message}</p>
        {!isLoading && (
          <Stack gap={2} className="BootScreen_Actions">
            <div className="BootScreen_OpenGroup" role="group" aria-labelledby="boot-open-label">
              <span id="boot-open-label" className="BootScreen_OpenLabel">Open existing workspace</span>
              <div className="BootScreen_OpenButtons">
                <Button variant="outline-secondary" onClick={() => onOpen("folder")} disabled={!isTauriRuntime}>Open workspace folder</Button>
                <Button variant="outline-secondary" onClick={() => onOpen("archive")} disabled={!isTauriRuntime}>Open .hasmmd archive</Button>
              </div>
            </div>
            <Button variant="outline-secondary" onClick={() => onOpen("new")} disabled={!isTauriRuntime}>Create new workspace</Button>
            <Button variant="outline-secondary" onClick={onTutorialOpen}>Open Tutorial</Button>
            <Button variant="outline-secondary" onClick={onDemoOpen}>Open Demo Workspace</Button>
          </Stack>
        )}
        {!isTauriRuntime && <Alert variant="warning" className="mt-4 mb-0">Run this application in its Tauri desktop shell to open a workspace.</Alert>}
      </section>
    </main>
  );
}

function TutorialPage({ onBack, onDemoOpen }) {
  const [stepIndex, setStepIndex] = useState(0);
  const tutorialSteps = [
    {
      title: "Start with a heading",
      description: "A Markdown heading gives the document a clear title.",
      markdown: "# Field Notes",
    },
    {
      title: "Add supporting text",
      description: "Write paragraphs and short lists beneath the heading.",
      markdown: "# Field Notes\n\nA quiet place for observations.\n\n- Record a detail\n- Note a question\n- Add the next step",
    },
    {
      title: "Link an asset",
      description: "Use HASM Markdown's asset syntax to connect a registered image alias.",
      markdown: "# Field Notes\n\nA quiet place for observations.\n\n![Morning light](asset:morning-light)\n\n- Record a detail\n- Note a question\n- Add the next step",
    },
    {
      title: "Review and save",
      description: "Check the preview, then use Save or Save As before closing the workspace.",
      markdown: "# Field Notes\n\nA quiet place for observations.\n\n![Morning light](asset:morning-light)\n\n## Checklist\n\n- [x] Record a detail\n- [ ] Note a question\n- [ ] Add the next step",
    },
  ];
  const step = tutorialSteps[stepIndex];

  return (
    <main className="TutorialPage">
      <section className="TutorialPage_Panel" aria-labelledby="tutorial-title">
        <div className="TutorialPage_Header">
          <div>
            <p className="TutorialPage_Kicker">HASM MARKDOWN</p>
            <h1 id="tutorial-title">Workspace tutorial</h1>
          </div>
          <Button variant="outline-secondary" onClick={onBack}>Back to selection</Button>
        </div>
        <p className="TutorialPage_Intro">
          HASM Markdown keeps writing and assets together in a portable workspace.
        </p>
        <Stack direction="horizontal" gap={2} className="TutorialPage_Actions">
          <Button variant="primary" onClick={() => setStepIndex(0)} className="TutorialPage_Start">
            Start step-by-step tutorial
          </Button>
          <Button variant="outline-secondary" onClick={onDemoOpen}>
            Open Demo Workspace
          </Button>
        </Stack>
      </section>
      <Modal
        show
        centered
        backdrop="static"
        keyboard={false}
        onHide={onBack}
        contentClassName="TutorialModal"
        aria-label="HASM Markdown tutorial"
      >
        <Modal.Header closeButton>
          <Modal.Title>{step.title}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Stack gap={3}>
            <div className="TutorialModal_Progress">
              <span>Step {stepIndex + 1} of {tutorialSteps.length}</span>
              <ProgressBar now={((stepIndex + 1) / tutorialSteps.length) * 100} />
            </div>
            <p className="TutorialModal_Description">{step.description}</p>
            <div>
              <label className="TutorialModal_Label" htmlFor="tutorial-example">Example markdown</label>
              <pre id="tutorial-example" className="TutorialModal_Example"><code>{step.markdown}</code></pre>
            </div>
          </Stack>
        </Modal.Body>
        <Modal.Footer className="TutorialModal_Actions">
          <Button variant="outline-secondary" onClick={() => setStepIndex((current) => Math.max(0, current - 1))} disabled={stepIndex === 0}>
            Previous
          </Button>
          {stepIndex < tutorialSteps.length - 1 ? (
            <Button variant="primary" onClick={() => setStepIndex((current) => current + 1)}>
              Next
            </Button>
          ) : (
            <Button variant="primary" onClick={onBack}>
              Finish
            </Button>
          )}
        </Modal.Footer>
      </Modal>
    </main>
  );
}

function SaveProgress({ progress }) {
  if (!progress) return null;
  return (
    <Modal show centered backdrop="static" keyboard={false} contentClassName="SaveProgress" aria-label="Saving workspace">
      <Modal.Header><Modal.Title>Saving workspace</Modal.Title></Modal.Header>
      <Modal.Body>
        <Stack gap={2}>
          <span>{progress.stage}</span>
          <ProgressBar now={progress.percentage} label={`${Math.round(progress.percentage)}%`} />
        </Stack>
      </Modal.Body>
    </Modal>
  );
}

function CloseWorkspaceModal({ onSave, onDiscard, onCancel, busy }) {
  return (
    <Modal show centered backdrop="static" onHide={onCancel} contentClassName="CloseWorkspaceModal" aria-label="Unsaved changes">
      <Modal.Header closeButton={!busy}><Modal.Title>Unsaved changes</Modal.Title></Modal.Header>
      <Modal.Body>
        <Stack gap={2}>
          <strong>You have unsaved changes.</strong>
          <span>Save before closing?</span>
        </Stack>
      </Modal.Body>
      <Modal.Footer className="CloseWorkspaceModal_Actions">
        <Button variant="primary" onClick={onSave} disabled={busy}>Save</Button>
        <Button variant="outline-danger" onClick={onDiscard} disabled={busy}>Discard Changes</Button>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>
      </Modal.Footer>
    </Modal>
  );
}

// ###################################################
// Function : App
// Description : Definition of App Componentincluding all component
// ###################################################
// [REQ-MD-03-015] Insert asset references at the editor cursor.
function App() {

  // Define Markdown Status
  const initialFixture = isEditorEvaluation ? EVALUATION_FIXTURE : isAssetEvaluation ? ASSET_EVALUATION_FIXTURE : isSaveEvaluation ? SAVE_EVALUATION_FIXTURE : isCloseEvaluation ? CLOSE_EVALUATION_FIXTURE : null;
  const [markdown, setMarkdown] = useState(initialFixture?.lastSavedContent ?? EMPTY_MARKDOWN);

  // Define HASMMD Package Status
  const [currentPackage, setCurrentPackage] = useState(initialFixture);

  // Define Color Pattern Status
  const [colorPattern, setColorPattern] = useState(() => {
    if (typeof window === "undefined") return DEFAULT_COLOR_PATTERN;
    const storedTheme = localStorage.getItem("hasm_theme_preference");
    const restoredPattern = {
      Light: "sand",
      Dark: "classic",
      "High-Contrast": "high-contrast",
    }[storedTheme] ?? storedTheme;
    return isValidColorPattern(restoredPattern) ? restoredPattern : DEFAULT_COLOR_PATTERN;
  });
  const [editorStatus, setEditorStatus] = useState("Ready");
  const [textScale, setTextScale] = useState(() => localStorage.getItem("hasm_text_scale") ?? "medium");
  const [viewMode, setViewMode] = useState(() => localStorage.getItem("hasm_view_mode") ?? "split");
  const [editorColorMode, setEditorColorMode] = useState(() => localStorage.getItem("hasm_editor_color_mode") ?? "light");
  const [lastAutosavedAt, setLastAutosavedAt] = useState(null);
  const [lastMasterSyncedAt, setLastMasterSyncedAt] = useState(null);
  const [saveProgress, setSaveProgress] = useState(null);
  const [isSavingPackage, setIsSavingPackage] = useState(false);
  const [isAssetWindowOpen, setIsAssetWindowOpen] = useState(false);
  const [isClosePromptOpen, setIsClosePromptOpen] = useState(false);
  const [demoTourOpen, setDemoTourOpen] = useState(false);
  const [demoTourError, setDemoTourError] = useState("");
  const editorRef = React.useRef(null);
  const [phase, setPhase] = useState(
    initialFixture ? "editor"
      : window.location.pathname === "/tutorial" ? "tutorial"
        : isTauriRuntime || window.location.pathname === "/editor" ? "select"
          : "editor",
  );
  const [bootError, setBootError] = useState("");

  useEffect(() => {
    if (!demoTourOpen) return undefined;
    const dismiss = (event) => {
      if (event.key === "Escape") setDemoTourOpen(false);
    };
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [demoTourOpen]);

  const savePackage = useCallback(async (exportTargetPath = null) => {
    if (!isTauriRuntime || !currentPackage?.uuid || isSavingPackage) return;
    setIsSavingPackage(true);
    setSaveProgress({ stage: "Starting", percentage: 0 });
    try {
      const result = await invoke("execute_package_save_or_export", {
        uuid: currentPackage.uuid,
        exportTargetPath,
      });
      const payload = normalizePackagePayload(result, markdown);
      setCurrentPackage(payload);
      setMarkdown(payload.rawContent);
      setEditorStatus("Master Target Synced");
      setLastMasterSyncedAt(new Date().toISOString());
      return true;
    } catch (error) {
      errorLog("[SEQ-MD-04][SAVE][ERROR] package save failed", error);
      setEditorStatus(`Save failed: ${String(error)}`);
      return false;
    } finally {
      setSaveProgress(null);
      setIsSavingPackage(false);
    }
  }, [currentPackage, isSavingPackage, markdown]);

  const handleThemeChange = useCallback(async (theme) => {
    if (!isValidColorPattern(theme)) return;
    setColorPattern(theme);
    localStorage.setItem("hasm_theme_preference", theme);
    document.documentElement.dataset.theme = theme;
    infoLog("[SEQ-MD-06][THEME] color pattern applied", { pattern: theme });
    const backendTheme = BACKEND_THEME_MODES[theme];
    if (isTauriRuntime && backendTheme) {
      try {
        await invoke("update_app_theme_config", { theme: backendTheme });
      } catch (error) {
        warnLog("[SEQ-MD-06][THEME][ERROR] theme persistence failed", error);
      }
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = colorPattern.toLowerCase();
  }, [colorPattern]);

  useEffect(() => {
    if (!isTauriRuntime) return;
    invoke("get_app_theme_config")
      .then((theme) => {
        const restoredPattern = BACKEND_THEME_MODES[theme] ? {
          Light: "sand",
          Dark: "classic",
          "High-Contrast": "high-contrast",
        }[theme] : theme;
        if (isValidColorPattern(restoredPattern)) {
          setColorPattern(restoredPattern);
          localStorage.setItem("hasm_theme_preference", restoredPattern);
        }
      })
      .catch((error) => warnLog("[SEQ-MD-06][THEME][ERROR] theme restore failed", error));
  }, []);

  const saveState = isSavingPackage || currentPackage?.isSaving
    ? { label: "Saving / Syncing..." }
    : editorStatus.startsWith("Local autosave failed")
      ? { label: editorStatus }
    : currentPackage?.isDirty || markdown !== (currentPackage?.lastSavedContent ?? markdown)
      ? { label: "Unsaved Changes (*)" }
      : editorStatus.startsWith("Autosaved locally") && lastAutosavedAt
        ? { label: "Autosaved Locally", timestamp: lastAutosavedAt }
        : lastMasterSyncedAt
        ? { label: "Master Target Synced", timestamp: lastMasterSyncedAt }
        : lastAutosavedAt
          ? { label: "Autosaved Locally", timestamp: lastAutosavedAt }
          : { label: editorStatus };

  const themePattern = getPatternById(colorPattern, DEFAULT_COLOR_PATTERN);
  const readableThemeColors = getReadableThemeColors(themePattern.colors);
  const readableDanger = getContrastRatio(themePattern.colors.dangerColor, themePattern.colors.textBackgroundColor) >= 4.5
    ? themePattern.colors.dangerColor
    : themePattern.colors.textColor;
  const themeVariables = {
    ...getThemeVariables(themePattern.id),
    ...getMarkdownThemeVariables(themePattern.id),
    "--theme-warning-background": colorPattern === "high-contrast" ? "#ffffff" : themePattern.colors.softColor,
    "--theme-danger": colorPattern === "high-contrast" ? "#ff0000" : themePattern.colors.dangerColor,
    "--theme-accent-readable": readableThemeColors.accent,
    "--theme-on-accent": readableThemeColors.onAccent,
    "--theme-danger-readable": readableDanger,
    "--base-font-size": textScale === "small" ? "14px" : textScale === "large" ? "18px" : "16px",
  };

  useEffect(() => {
    Object.entries(themeVariables).forEach(([name, value]) => document.documentElement.style.setProperty(name, value));
  }, [themeVariables]);

  const handleTextScaleChange = useCallback((scale) => {
    setTextScale(scale);
    localStorage.setItem("hasm_text_scale", scale);
  }, []);

  const handleViewModeChange = useCallback((mode) => {
    setViewMode(mode);
    localStorage.setItem("hasm_view_mode", mode);
  }, []);

  const handleEditorColorModeChange = useCallback((mode) => {
    setEditorColorMode(mode);
    localStorage.setItem("hasm_editor_color_mode", mode);
  }, []);

  const saveAsPackage = useCallback(async () => {
    if (!isTauriRuntime || isSavingPackage) return;
    const selected = await save({
      filters: [{ name: "HASM Markdown", extensions: ["hasmmd"] }],
      defaultPath: currentPackage?.targetPath ?? undefined,
    });
    if (selected) await savePackage(selected.toLowerCase().endsWith(".hasmmd") ? selected : `${selected}.hasmmd`);
  }, [currentPackage?.targetPath, isSavingPackage, savePackage]);

  const exportFolder = useCallback(async () => {
    if (!isTauriRuntime || isSavingPackage) return;
    const selected = await open({ directory: true, multiple: false });
    if (selected && !Array.isArray(selected)) await savePackage(selected);
  }, [isSavingPackage, savePackage]);

  const finishClose = useCallback(async (forceDiscard = false) => {
    if (currentPackage?.isDemo) {
      setCurrentPackage(null);
      setMarkdown(EMPTY_MARKDOWN);
      setEditorStatus("Ready");
      setIsAssetWindowOpen(false);
      setIsClosePromptOpen(false);
      setPhase("select");
      window.history.replaceState({}, "", "/select");
      return;
    }
    if (!isTauriRuntime || !currentPackage?.uuid) return;
    try {
      await invoke("close_and_cleanup_workspace", { uuid: currentPackage.uuid, force_discard: forceDiscard });
      setCurrentPackage(null);
      setMarkdown(EMPTY_MARKDOWN);
      setEditorStatus("Ready");
      setIsAssetWindowOpen(false);
      setIsClosePromptOpen(false);
      setPhase("select");
      window.history.replaceState({}, "", "/select");
    } catch (error) {
      errorLog("[SEQ-MD-05][CLOSE][ERROR] workspace close failed", error);
      setEditorStatus(`Close failed: ${String(error)}`);
    }
  }, [currentPackage?.uuid]);

  const requestClose = useCallback(() => {
    const dirty = Boolean(currentPackage?.isDirty) || markdown !== (currentPackage?.lastSavedContent ?? markdown);
    if (dirty) setIsClosePromptOpen(true);
    else finishClose(false);
  }, [currentPackage, finishClose, markdown]);

  const saveAndClose = useCallback(async () => {
    const saved = await savePackage();
    if (saved) await finishClose(false);
  }, [finishClose, savePackage]);

  useEffect(() => {
    if (!isTauriRuntime) return undefined;
    let disposed = false;
    const cleanup = listen("save_progress", (event) => {
      if (!disposed) setSaveProgress(event.payload);
    });
    return () => {
      disposed = true;
      cleanup.then((dispose) => dispose());
    };
  }, []);

  const insertAssetAtCursor = useCallback((alias, asset) => {
    const editor = editorRef.current;
    const metadata = asset ?? currentPackage?.manifest?.assets?.[alias];
    const isImage = metadata?.mimeType?.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg|bmp|avif|ico)$/i.test(metadata?.uuid ?? "");
    const insertion = isImage ? `![alt](asset:${alias})` : `[${alias}](asset:${alias})`;
    if (!editor) {
      setMarkdown((value) => `${value}${value.endsWith("\n") ? "" : "\n"}${insertion}\n`);
      return;
    }
    const { start, end } = getEditorSelectionOffsets(editor);
    const next = `${markdown.slice(0, start)}${insertion}${markdown.slice(end)}`;
    setMarkdown(next);
    requestAnimationFrame(() => {
      editor.focus();
      const position = start + insertion.length;
      setEditorSelectionOffsets(editor, position, position);
    });
  }, [markdown, currentPackage?.manifest]);

  const selectDiagnostic = useCallback((asset) => {
    const editor = editorRef.current;
    const line = asset?.referencedLines?.[0];
    if (!editor || !line) return;
    const lines = markdown.split("\n");
    const start = lines.slice(0, line - 1).reduce((total, value) => total + value.length + 1, 0);
    const lineHeight = Number.parseFloat(window.getComputedStyle(editor).lineHeight) || 28.8;
    editor.focus();
    setEditorSelectionOffsets(editor, start, start + lines[line - 1].length);
    editor.scrollTop = Math.max(0, (line - 1) * lineHeight);
  }, [markdown]);

  const commitPackage = useCallback((result) => {
    const payload = normalizePackagePayload(result);
    setCurrentPackage(payload);
    setMarkdown(payload.rawContent);
    setEditorStatus("Ready");
    setPhase("editor");
    setBootError("");
  }, []);

  const loadWorkspace = useCallback(async (kind, selectedPath = null) => {
    if (!isTauriRuntime) {
      setBootError("Workspace loading requires the Tauri desktop runtime.");
      setPhase("error");
      return;
    }

    setPhase("loading");
    setBootError("");
    infoLog("[SEQ-MD-01][BOOT] begin workspace load", { kind, selectedPath });

    try {
      let path = selectedPath;
      if ((kind === "archive" || kind === "folder") && !path) {
        path = await open({
          directory: kind === "folder",
          multiple: false,
          filters: kind === "archive" ? [{ name: "HASM Markdown", extensions: ["hasmmd"] }] : undefined,
        });
        if (!path || Array.isArray(path)) {
          debugLog("[SEQ-MD-01][BOOT] selection cancelled", { kind });
          setPhase("select");
          return;
        }
      }

      let result;
      if (kind === "archive") {
        infoLog("[SEQ-MD-01][IMPORT] invoke open_archive_workspace", { path });
        result = await invoke("open_archive_workspace", { archive_path: path });
      } else if (kind === "folder") {
        infoLog("[SEQ-MD-01][IMPORT] invoke open_folder_workspace", { path });
        result = await invoke("open_folder_workspace", { folder_path: path });
      } else {
        infoLog("[SEQ-MD-01][IMPORT] invoke create_new_package");
        result = await invoke("create_new_package");
      }

      commitPackage(result);
      infoLog("[SEQ-MD-01][STATE] workspace committed; routing editor");
    } catch (error) {
      errorLog("[SEQ-MD-01][BOOT][ERROR] workspace load failed", error);
      setBootError(String(error));
      setPhase("error");
    }
  }, [commitPackage]);

  useEffect(() => {
    if (!isTauriRuntime) return;
    // SEQ-MD-01 / Phase 0: report readiness; Rust keeps the splash visible for at least 5 seconds.
    infoLog("[SEQ-MD-01][SPLASH] frontend mounted; requesting splash handoff");
    invoke("close_splashscreen").catch((error) => {
      warnLog("[SEQ-MD-01][SPLASH][ERROR] splash handoff failed", error);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadLaunchTarget = async () => {
      let launchTarget = getLaunchTarget();
      if (isTauriRuntime) {
        try {
          debugLog("[SEQ-MD-01][BOOT] reading native launch target");
          launchTarget = await invoke("get_launch_target");
        } catch (error) {
          warnLog("[SEQ-MD-01][BOOT][ERROR] failed to read launch target", error);
        }
      }
      if (!cancelled && launchTarget) {
        const kind = launchTarget.toLowerCase().endsWith(".hasmmd") ? "archive" : "folder";
        loadWorkspace(kind, launchTarget);
      }
    };

    loadLaunchTarget();
    return () => { cancelled = true; };
  }, [loadWorkspace]);

  useEffect(() => {
    if (window.location.pathname === "/editor" && phase !== "editor") {
      warnLog("[REQ-MD-01-040][GUARD] blocked unauthorized /editor navigation");
      window.history.replaceState({}, "", "/select");
    }
  }, [phase]);

  const openTutorial = useCallback(() => {
    infoLog("[SEQ-MD-01][UI] open tutorial", { from: window.location.pathname });
    setPhase("tutorial");
    window.history.pushState({}, "", "/tutorial");
  }, []);

  const closeTutorial = useCallback(() => {
    infoLog("[SEQ-MD-01][UI] close tutorial");
    setPhase("select");
    window.history.replaceState({}, "", "/select");
  }, []);

  const openDemoWorkspace = useCallback(() => {
    infoLog("[SEQ-MD-01][UI] open demo workspace");
    setCurrentPackage(DEMO_MODEL);
    setMarkdown(DEMO_MODEL.rawContent);
    setEditorStatus("Demo workspace ready");
    setDemoTourError("");
    setDemoTourOpen(true);
    setPhase("editor");
    window.history.pushState({}, "", "/editor");
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      if (window.location.pathname === "/tutorial") setPhase("tutorial");
      else if (window.location.pathname === "/select") setPhase("select");
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Return App Component
  infoLog("Render App", { phase });
  return (
    <>
      <Container fluid className={`Main theme-${themePattern.id} p-0 d-flex flex-column`} style={themeVariables}>
        <Menu
          markdown={markdown}
          currentPackage={currentPackage}
          onPackageChange={setCurrentPackage}
          setMarkdown={setMarkdown}
          colorPattern={colorPattern}
          colorPatternOptions={COLOR_PATTERN_OPTIONS}
          onColorPatternChange={handleThemeChange}
          onWorkspaceOpen={loadWorkspace}
          editorStatus={editorStatus}
          onAssetsOpen={currentPackage ? () => setIsAssetWindowOpen(true) : undefined}
          onSave={() => savePackage()}
          onSaveAs={saveAsPackage}
          onExportFolder={exportFolder}
          saveDisabled={!currentPackage || isSavingPackage}
          onCloseWorkspace={requestClose}
          saveState={saveState}
          onDiagnosticSelect={selectDiagnostic}
          textScale={textScale}
          onTextScaleChange={handleTextScaleChange}
          viewMode={viewMode}
          onViewModeChange={handleViewModeChange}
          editorColorMode={editorColorMode}
          onEditorColorModeChange={handleEditorColorModeChange}
          onReplayTour={phase === "editor" && currentPackage?.isDemo ? () => { setDemoTourError(""); setDemoTourOpen(true); } : undefined}
        />
        {phase === "editor" && demoTourError && <Alert variant="warning" role="alert">{demoTourError}</Alert>}
        {phase === "tutorial" ? <TutorialPage onBack={closeTutorial} onDemoOpen={openDemoWorkspace} />
          : phase !== "editor" ? <BootScreen phase={phase} error={bootError} onOpen={loadWorkspace} onTutorialOpen={openTutorial} onDemoOpen={openDemoWorkspace} />
          : <HASM_Markdown_Editor
          markdown={markdown}
          setMarkdown={setMarkdown}
          onPackageChange={setCurrentPackage}
          onStatusChange={setEditorStatus}
          onAutosaveComplete={setLastAutosavedAt}
          onInsertAsset={insertAssetAtCursor}
          onEditorReady={(element) => { editorRef.current = element; }}
          currentPackage={currentPackage}
          viewMode={demoTourOpen && currentPackage?.isDemo ? "split" : viewMode}
          editorColorMode={editorColorMode}
        />}
        {phase === "editor" && isAssetWindowOpen && (
          <AssetWindow
            currentPackage={currentPackage}
            markdown={markdown}
            onPackageChange={setCurrentPackage}
            onInsertAsset={insertAssetAtCursor}
            onClose={() => setIsAssetWindowOpen(false)}
          />
        )}
        {phase === "editor" && <SaveProgress progress={saveProgress} />}
        {phase === "editor" && isClosePromptOpen && (
          <CloseWorkspaceModal
            onSave={saveAndClose}
            onDiscard={() => finishClose(true)}
            onCancel={() => setIsClosePromptOpen(false)}
            busy={isSavingPackage}
          />
        )}
        {phase === "editor" && currentPackage?.isDemo && demoTourOpen && <Joyride
          run
          continuous
          steps={DEMO_TOUR_STEPS}
          tooltipComponent={DemoTourTooltip}
          floatingOptions={{ strategy: "fixed", shiftOptions: { crossAxis: true } }}
          locale={{ back: "Back", next: "Next", last: "Finish", skip: "Skip tour" }}
          options={{ skipBeacon: true, blockTargetInteraction: true, overlayClickAction: false, dismissKeyAction: false, arrowColor: "var(--theme-surface)", zIndex: 1200 }}
          onEvent={(event) => {
            if (event.type === EVENTS.TOUR_END) setDemoTourOpen(false);
            if (event.type === EVENTS.TARGET_NOT_FOUND || event.type === EVENTS.ERROR) {
              errorLog("[SEQ-MD-01][TUTORIAL][ERROR] product tour failed", event.error || event.type);
              setDemoTourError("The tour could not be displayed. Please replay it.");
              setDemoTourOpen(false);
            }
          }}
        />}
      </Container>
    </>
  );
}

// ###################################################
// App Initialization
// Description : App Initialization
// ###################################################
ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
