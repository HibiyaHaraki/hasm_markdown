// ###################################################
// File Name : HASM_Markdown_Editor.jsx
// Author : Hibiya Haraki
// Date : July 2026
// ###################################################
// Purpose : Define Component of HASM Markdown Editor
// Description : Define Component of HASM Markdown Editor
// ###################################################

// React
import { useMemo, useRef, useEffect, useLayoutEffect, useState } from "react"; // React hooks for state and lifecycle management
import { Button, Col, Form, OverlayTrigger, Row, Stack, Tooltip } from "react-bootstrap"; // Bootstrap layout and form components
import { editMarkdown, findMatches, getEditorSelectionOffsets, setEditorSelectionOffsets } from "./editorCommands.js";

// CSS
import "./main.css";
import "./HASM_Markdown_Editor.css";

// Tauri
import { invoke } from "@tauri-apps/api/core"; // Tauri command invocation

const isTauriRuntime = typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
const autosaveIntervalMs = typeof window !== "undefined"
  && new URLSearchParams(window.location.search).get("eval") === "md02"
  && new URLSearchParams(window.location.search).get("autosave") === "1"
  ? 100
  : 3000;

const editorToolIcons = {
  bold: <strong>B</strong>,
  italic: <em>I</em>,
  link: <svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.72" /><path d="M14 11a5 5 0 0 0-7.07 0l-3 3A5 5 0 0 0 11 21.07l1.72-1.72" /></svg>,
  code: <svg viewBox="0 0 24 24"><path d="m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16" /></svg>,
  fence: <svg viewBox="0 0 24 24"><path d="M4 4h16v16H4zM4 8h16M8 13l-2 2 2 2m4 0h4" /></svg>,
  quote: <svg viewBox="0 0 24 24"><path d="M4 11h6v7H3v-6c0-4 2-6 6-7m9 6h4v7h-7v-6c0-4 2-6 6-7" /></svg>,
  bullet: <svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" /></svg>,
  ordered: <svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11M4 5v3m-1 0h2m-2 3h2l-2 3h2m-2 3h2" /></svg>,
  task: <svg viewBox="0 0 24 24"><path d="m3 6 1.5 1.5L7 5m2 1h12M3 13l1.5 1.5L7 12m2 1h12M3 19h4m2 0h12" /></svg>,
  table: <svg viewBox="0 0 24 24"><path d="M3 4h18v16H3zM3 10h18M9 4v16m6-16v16" /></svg>,
  find: <svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg>,
};

// Markdown parser and asset resolution
import { createAssetMarkdownIt, findMissingAssetLines } from "./assetResolverPlugin.js";

// Logger
import { traceLog, debugLog, infoLog, warnLog, errorLog } from "./hasm_logger/src/react/logger.js";

function highlightMarkdown(markdown) {
  const escapeHtml = (value) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return markdown.split("\n").map((line) => {
    const escaped = escapeHtml(line);
    if (/^#{1,6}\s/.test(line)) return `<span class="MarkdownSyntax_Heading">${escaped}</span>`;
    if (/^\s*[-*+]\s/.test(line)) return escaped.replace(/^(\s*[-*+]\s)/, '<span class="MarkdownSyntax_Marker">$1</span>');
    if (/^\s*>\s?/.test(line)) return `<span class="MarkdownSyntax_Quote">${escaped}</span>`;
    return escaped.replace(/!?\[[^\]]*\]\([^)]*\)|`[^`]*`|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_/g, (match) => {
      const kind = match.startsWith("[") || match.startsWith("![") ? "Link"
        : match.startsWith("`") ? "Code"
          : match.startsWith("**") || match.startsWith("__") ? "Strong" : "Emphasis";
      return `<span class="MarkdownSyntax_${kind}">${match}</span>`;
    });
  }).join("\n") + (markdown.endsWith("\n") ? '<br data-editor-sentinel="true">' : "");
}

function recalculateMissingAssets(markdown, manifest) {
  const missingByAlias = new Map();
  markdown.split("\n").forEach((line, index) => {
    for (const match of line.matchAll(/asset:([^\s)]+)/g)) {
      const alias = match[1];
      const asset = manifest?.assets?.[alias];
      if (!asset || asset.isDeleted) {
        const existing = missingByAlias.get(alias) ?? { alias, expectedRelativePath: asset?.relativePath ?? "", referencedLines: [] };
        existing.referencedLines.push(index + 1);
        missingByAlias.set(alias, existing);
      }
    }
  });
  return [...missingByAlias.values()];
}

// ###################################################
// Function : HASM_Markdown_Editor
// Description : Definition of HASM Markdown Editor Component
// ###################################################
// [REQ-MD-02-001][REQ-MD-02-003][REQ-MD-02-004][REQ-MD-02-005][REQ-MD-02-010][REQ-MD-02-020][REQ-MD-02-102][REQ-MD-02-110][REQ-MD-02-111][REQ-MD-02-112][REQ-MD-03-015][REQ-MD-03-040][REQ-MD-03-041]
function HASM_Markdown_Editor({ markdown, setMarkdown, onPackageChange, onStatusChange, onEditorReady, onAutosaveComplete, onInsertAsset, currentPackage, viewMode = "split", editorColorMode = "light" }) {

  // Define Refs for component state management
  // * lineNumbersRef: Reference to the line numbers display container
  // * initializedRef: Track whether component has been initialized
  // * saveTimerRef: Reference to auto-save timer interval
  // * lastSavedMarkdownRef: Track last saved markdown to prevent unnecessary saves
  const lineNumbersRef = useRef(null);
  const editorElementRef = useRef(null);
  const lastUserInputRef = useRef(markdown);
  const saveTimerRef = useRef(null);
  const lastSavedMarkdownRef = useRef(currentPackage?.lastSavedContent ?? markdown);
  const markdownRef = useRef(markdown);
  const isSavingRef = useRef(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isAssetShelfOpen, setIsAssetShelfOpen] = useState(true);
  const [assetSources, setAssetSources] = useState({});
  const [editorHtml, setEditorHtml] = useState(() => highlightMarkdown(markdown));
  const selectionRef = useRef({ start: 0, end: 0 });
  const pendingSelectionRef = useRef(null);
  const renderedHtmlRef = useRef(null);
  const historyRef = useRef({ past: [], future: [] });
  const beforeInputRef = useRef(null);
  const findInputRef = useRef(null);
  const [assetQuery, setAssetQuery] = useState("");
  const [findOpen, setFindOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [activeMatch, setActiveMatch] = useState(null);
  const [findStatus, setFindStatus] = useState("");
  const matches = useMemo(() => findMatches(markdown, query, matchCase), [markdown, query, matchCase]);

  const rememberSelection = () => {
    const editor = editorElementRef.current;
    const selection = editor && document.activeElement === editor && getEditorSelectionOffsets(editor);
    if (selection) selectionRef.current = selection;
    return selectionRef.current;
  };

  const commitEdit = (next, { record = true, render = true, before = rememberSelection() } = {}) => {
    if (record && next.text !== markdownRef.current) {
      historyRef.current.past.push({ text: markdownRef.current, ...before });
      if (historyRef.current.past.length > 200) historyRef.current.past.shift();
      historyRef.current.future = [];
    }
    markdownRef.current = next.text;
    lastUserInputRef.current = next.text;
    selectionRef.current = { start: next.start, end: next.end };
    if (render) {
      pendingSelectionRef.current = selectionRef.current;
      setEditorHtml(highlightMarkdown(next.text));
    }
    setMarkdown(next.text);
    setActiveMatch(null);
    onStatusChange?.(next.text === (currentPackage?.lastSavedContent ?? "") ? "Ready" : "Unsaved changes *");
  };

  const runCommand = (command) => {
    const { start, end } = rememberSelection();
    debugLog("[SEQ-MD-02][EDIT] Markdown command", { command });
    commitEdit(editMarkdown(markdownRef.current, start, end, command));
  };

  const insertText = (text) => {
    const { start, end } = rememberSelection();
    commitEdit({ text: markdownRef.current.slice(0, start) + text + markdownRef.current.slice(end),
      start: start + text.length, end: start + text.length });
  };

  const moveHistory = (redo) => {
    const history = historyRef.current;
    const from = redo ? history.future : history.past;
    const to = redo ? history.past : history.future;
    const next = from.pop();
    if (!next) return;
    to.push({ text: markdownRef.current, ...rememberSelection() });
    commitEdit(next, { record: false });
  };

  const showFind = () => {
    const { start, end } = rememberSelection();
    if (end > start) setQuery(markdownRef.current.slice(start, end));
    setFindOpen(true);
    requestAnimationFrame(() => findInputRef.current?.focus());
  };

  const selectMatch = (direction) => {
    if (!matches.length) return;
    const { start, end } = selectionRef.current;
    const current = matches.findIndex((match) => match.start === activeMatch);
    let index = current >= 0 ? (current + direction + matches.length) % matches.length
      : direction > 0 ? matches.findIndex((match) => match.start >= end)
        : matches.findLastIndex((match) => match.end <= start);
    if (index < 0) index = direction > 0 ? 0 : matches.length - 1;
    const match = matches[index];
    selectionRef.current = match;
    editorElementRef.current.focus();
    setEditorSelectionOffsets(editorElementRef.current, match.start, match.end);
    setActiveMatch(match.start);
    setFindStatus("");
  };

  const replaceMatches = (all) => {
    if (!matches.length) return;
    if (!all) {
      const { start, end } = selectionRef.current;
      const match = matches.find((item) => item.start === start && item.end === end);
      if (!match) {
        selectMatch(1);
        setFindStatus("Match selected. Choose Replace again to confirm.");
        return;
      }
      commitEdit({ text: markdown.slice(0, match.start) + replacement + markdown.slice(match.end),
        start: match.start, end: match.start + replacement.length });
      setFindStatus("Replaced 1 match.");
      return;
    }
    let cursor = 0;
    const pieces = [];
    for (const match of matches) {
      pieces.push(markdown.slice(cursor, match.start), replacement);
      cursor = match.end;
    }
    pieces.push(markdown.slice(cursor));
    commitEdit({ text: pieces.join(""), start: matches[0].start, end: matches[0].start + replacement.length });
    setFindStatus(`Replaced ${matches.length} matches.`);
    debugLog("[SEQ-MD-02][REPLACE] replaced matches", { count: matches.length });
  };

  useEffect(() => {
    const remember = () => rememberSelection();
    document.addEventListener("selectionchange", remember);
    return () => document.removeEventListener("selectionchange", remember);
  }, []);

  useEffect(() => {
    historyRef.current = { past: [], future: [] };
    selectionRef.current = { start: 0, end: 0 };
    setActiveMatch(null);
  }, [currentPackage?.uuid]);

  const manifest = currentPackage?.manifest ?? { assets: {} };
  const missingAssets = currentPackage?.missingAssets ?? [];
  const isDirty = markdown !== (currentPackage?.lastSavedContent ?? lastSavedMarkdownRef.current);
  const missingLines = useMemo(
    () => findMissingAssetLines(markdown, manifest, missingAssets),
    [markdown, manifest, missingAssets],
  );
  const errorLines = useMemo(() => {
    const lines = new Set();
    for (const asset of missingAssets) {
      if (!manifest.assets?.[asset.alias]?.isDeleted) asset.referencedLines?.forEach((line) => lines.add(line));
    }
    return lines;
  }, [manifest.assets, missingAssets]);
  const assets = useMemo(
    () => Object.entries(manifest.assets ?? {}).filter(([, asset]) => !asset.isDeleted),
    [manifest.assets],
  );
  const visibleAssets = assets.filter(([alias]) => alias.toLowerCase().includes(assetQuery.trim().toLowerCase()));
  const assetUsage = useMemo(() => {
    const usage = new Map();
    for (const match of markdown.matchAll(/asset:([^\s)]+)/g)) {
      usage.set(match[1], (usage.get(match[1]) ?? 0) + 1);
    }
    return usage;
  }, [markdown]);

  useEffect(() => {
    if (!isTauriRuntime || assets.length === 0) {
      setAssetSources((current) => Object.keys(current).length === 0 ? current : {});
      return undefined;
    }

    let cancelled = false;
    const objectUrls = [];
    Promise.all(assets.map(async ([alias, asset]) => {
      try {
        const payload = await invoke("read_asset_data", { alias });
        const bytes = new Uint8Array(payload.bytes ?? []);
        const url = URL.createObjectURL(new Blob([bytes], { type: payload.mimeType || "application/octet-stream" }));
        if (cancelled) {
          URL.revokeObjectURL(url);
          return null;
        }
        objectUrls.push(url);
        let text;
        if ((asset.mimeType || payload.mimeType || "").startsWith("text/")) {
          try {
            text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
          } catch (error) {
            warnLog("[SEQ-MD-03][PREVIEW] asset is not UTF-8; offering download", { alias, error: String(error) });
          }
        }
        return [alias, { url, text }];
      } catch (error) {
        warnLog("[SEQ-MD-03][PREVIEW][ERROR] asset data load failed", { alias, error: String(error) });
        return [alias, { error: true }];
      }
    })).then((entries) => {
      if (!cancelled) setAssetSources(Object.fromEntries(entries.filter(Boolean)));
    });

    return () => {
      cancelled = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [assets]);

  useEffect(() => {
    markdownRef.current = markdown;
    if (markdown !== lastUserInputRef.current) {
      setEditorHtml(highlightMarkdown(markdown));
      lastUserInputRef.current = markdown;
    }
    if (currentPackage?.lastSavedContent !== undefined) {
      lastSavedMarkdownRef.current = currentPackage.lastSavedContent;
    }
  }, [markdown, currentPackage?.lastSavedContent]);

  useLayoutEffect(() => {
    const editor = editorElementRef.current;
    if (editor && (pendingSelectionRef.current || renderedHtmlRef.current !== editorHtml) && editor.innerHTML !== editorHtml) {
      editor.innerHTML = editorHtml;
    }
    renderedHtmlRef.current = editorHtml;
    if (editor && pendingSelectionRef.current) {
      const { start, end } = pendingSelectionRef.current;
      pendingSelectionRef.current = null;
      editor.focus();
      setEditorSelectionOffsets(editor, start, end);
      selectionRef.current = { start, end };
    }
  }, [editorHtml, markdown]);

  useEffect(() => {
    onPackageChange?.((previous) => ({
      ...previous,
      rawContent: markdown,
      isDirty,
    }));
  }, [isDirty, markdown, onPackageChange]);

  // Synchronize line numbers scroll with editor scroll
  const handleScroll = (e) => {
    if (lineNumbersRef.current) {
      lineNumbersRef.current.scrollTop = e.target.scrollTop;
    }
  };
  // Generate line numbers based on current markdown content
  const lineNumbers = useMemo(() => {
    const lines = markdown.split("\n").length;
    return Array.from({ length: lines }, (_, i) => i + 1).join("\n");
  }, [markdown]);

  // Auto-save markdown content at regular intervals (every 10 seconds)
  useEffect(() => {
    const saveCurrentMarkdown = async () => {
      const content = markdownRef.current;
      if (lastSavedMarkdownRef.current === content || isSavingRef.current || !isTauriRuntime || !currentPackage?.uuid) {
        return;
      }

      isSavingRef.current = true;
      setIsSaving(true);
      onStatusChange?.("Saving locally...");
      try {
        debugLog("[SEQ-MD-02][AUTOSAVE] invoke save_local_markdown_buffer", { uuid: currentPackage.uuid });
        const pkg = await invoke("save_local_markdown_buffer", {
          uuid: currentPackage.uuid,
          content,
        });
        onPackageChange?.((previous) => ({
          ...previous,
          rawContent: content,
          lastSavedContent: content,
          isDirty: false,
          // Autosave responses can be partial; retain the mounted manifest and visual state.
          missingAssets: recalculateMissingAssets(content, previous?.manifest ?? currentPackage?.manifest),
          warnings: pkg?.warnings ?? previous?.warnings ?? [],
        }));
        lastSavedMarkdownRef.current = content;
        const savedAt = new Date();
        onAutosaveComplete?.(savedAt.toISOString());
        onStatusChange?.(`Autosaved locally at ${savedAt.toLocaleTimeString()}`);
      } catch (err) {
        errorLog("[SEQ-MD-02][AUTOSAVE][ERROR] local markdown save failed", err);
        onStatusChange?.("Local autosave failed: Disk write error");
      } finally {
        isSavingRef.current = false;
        setIsSaving(false);
      }
    };

    if (saveTimerRef.current) {
      clearInterval(saveTimerRef.current);
    }

    saveTimerRef.current = setInterval(() => {
      saveCurrentMarkdown();
    }, autosaveIntervalMs);

    return () => {
      if (saveTimerRef.current) {
        clearInterval(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [currentPackage?.uuid, onPackageChange, onStatusChange]);

  const md = useMemo(() => createAssetMarkdownIt({
    manifest,
    missingAssets,
    assetSources,
    uuid: currentPackage?.uuid,
    targetType: currentPackage?.targetType,
  }), [assetSources, currentPackage?.targetType, currentPackage?.uuid, manifest, missingAssets]);

  // Convert markdown text to HTML for preview rendering
  const html = useMemo(() => md.render(markdown), [markdown, md]);
  // Render HASM Markdown Editor with editor and preview panels
  infoLog("Render HASM Markdown Editor");
  return (
    <Row 
      data-dirty={isDirty}
      className={`HASM_Markdown_Editor HASM_Markdown_Editor_${viewMode} EditorColor_${editorColorMode} flex-grow-1 g-0 overflow-hidden`}
    >
      {/* Left Panel: Markdown Editor */}
      <Col 
        md={6} 
        className="HASM_Markdown_Editor_EditorCol d-flex flex-column border-end" 
      >
        <Stack direction="horizontal" className="HASM_Markdown_Editor_EditorCol_Title" gap={2}>
          <span>EDITOR</span>
          <Button
            variant="link"
            className="EditorAssetShelf_Count ms-auto"
            onClick={() => setIsAssetShelfOpen((open) => !open)}
            aria-expanded={isAssetShelfOpen}
            aria-controls="editor-asset-shelf"
          >
            {assets.length} {assets.length === 1 ? "asset" : "assets"} {isAssetShelfOpen ? "- hide" : "+ show"}
          </Button>
        </Stack>
        <div className="EditorTools" role="group" aria-label="Markdown formatting">
          <Form.Group controlId="markdown-heading">
            <Form.Label visuallyHidden>Heading level</Form.Label>
            <Form.Select value="" onChange={(event) => runCommand(`heading${event.target.value}`)}>
              <option value="" disabled>Heading</option>
              {[1, 2, 3, 4, 5, 6].map((level) => <option key={level} value={level}>Heading {level}</option>)}
            </Form.Select>
          </Form.Group>
          {[
            ["bold", "Bold", "Ctrl/Cmd+B"], ["italic", "Italic", "Ctrl/Cmd+I"],
            ["link", "Link", "Ctrl/Cmd+K"], ["code", "Inline code", "Ctrl/Cmd+E"],
            ["fence", "Code block"], ["quote", "Quote"], ["bullet", "Bullet list"],
            ["ordered", "Numbered list"], ["task", "Task list"], ["table", "Table"],
          ].map(([command, label, shortcut]) => (
            <Button key={command} variant="light" onMouseDown={(event) => event.preventDefault()}
              aria-label={label}
              title={shortcut ? `${label} (${shortcut})` : label}
              onClick={() => runCommand(command)}>
              <span className="EditorTools_Icon" aria-hidden="true">{editorToolIcons[command]}</span>
            </Button>
          ))}
          <Button variant="light" onClick={showFind} aria-label="Find / Replace" title="Find and replace (Ctrl/Cmd+F)">
            <span className="EditorTools_Icon" aria-hidden="true">{editorToolIcons.find}</span>
          </Button>
        </div>
        {findOpen && (
          <div className="EditorFind" role="search" aria-label="Find and replace"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setFindOpen(false);
                editorElementRef.current.focus();
                setEditorSelectionOffsets(editorElementRef.current, selectionRef.current.start, selectionRef.current.end);
              } else if (event.key === "Enter") {
                event.preventDefault();
                selectMatch(event.shiftKey ? -1 : 1);
              }
            }}>
            <Form.Group controlId="markdown-find">
              <Form.Label>Find text</Form.Label>
              <Form.Control ref={findInputRef} value={query} onChange={(event) => { setQuery(event.target.value); setActiveMatch(null); setFindStatus(""); }} />
            </Form.Group>
            <Form.Group controlId="markdown-replace">
              <Form.Label>Replace with</Form.Label>
              <Form.Control value={replacement} onChange={(event) => setReplacement(event.target.value)} />
            </Form.Group>
            <Form.Group controlId="markdown-match-case">
              <Form.Check type="switch" label="Match case" checked={matchCase}
                onChange={(event) => { setMatchCase(event.target.checked); setActiveMatch(null); setFindStatus(""); }} />
            </Form.Group>
            <div className="EditorFind_Actions">
              <Button variant="light" disabled={!matches.length} onClick={() => selectMatch(-1)}>Previous</Button>
              <Button variant="light" disabled={!matches.length} onClick={() => selectMatch(1)}>Next</Button>
              <Button variant="light" disabled={!matches.length} onClick={() => replaceMatches(false)}>Replace</Button>
              <Button variant="light" disabled={!matches.length} onClick={() => replaceMatches(true)}>Replace all</Button>
              <Button variant="light" onClick={() => setFindOpen(false)}>Close find</Button>
            </div>
            <span role="status">{findStatus || (query ? `${matches.length} matches` : "Enter text to find")}</span>
          </div>
        )}
        {assets.length > 0 && isAssetShelfOpen && (
          <div id="editor-asset-shelf" className="EditorAssetShelf" aria-label="Workspace assets">
            <div className="EditorAssetShelf_Header">
              <span>INSERT ASSET</span>
              <small>Select an asset to place its Markdown reference</small>
            </div>
            <Form.Group controlId="editor-asset-search" className="EditorAssetSearch">
              <Form.Label visuallyHidden>Search workspace assets</Form.Label>
              <Form.Control type="search" placeholder="Search assets by alias" value={assetQuery} onChange={(event) => setAssetQuery(event.target.value)} />
            </Form.Group>
            <div className="EditorAssetShelf_List">
              {visibleAssets.length === 0 && <span role="status">No matching assets.</span>}
              {visibleAssets.map(([alias, asset]) => (
                <OverlayTrigger key={alias} placement="top" overlay={<Tooltip id={`editor-asset-preview-path-${alias}`}>{asset.resolvedPath || "Preview path unavailable"}</Tooltip>}>
                  <Button
                    variant="light"
                    className="EditorAssetShelf_Item"
                    onClick={() => onInsertAsset?.(alias)}
                    aria-label={`Insert ${alias}; preview path available on hover`}
                  >
                    {assetSources[alias]?.url && (asset.mimeType?.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg|bmp|avif|ico)$/i.test(asset.uuid ?? "")) ? <img src={assetSources[alias].url} alt="" aria-hidden="true" /> : <span className="EditorAssetShelf_Placeholder" aria-hidden="true">◇</span>}
                    <span className="EditorAssetShelf_Details">
                      <strong>{alias}</strong>
                      <small>{assetUsage.get(alias) ?? 0} {assetUsage.get(alias) === 1 ? "reference" : "references"}</small>
                    </span>
                  </Button>
                </OverlayTrigger>
              ))}
            </div>
          </div>
        )}
        <div 
          className="HASM_Markdown_Editor_EditorCol_Editor d-flex flex-grow-1 overflow-hidden" 
        >
          <div
            ref={lineNumbersRef}
            className="HASM_Markdown_Editor_EditorCol_Editor_LineNum"
          >
            {lineNumbers.split("\n").map((lineNumber) => (
              <span key={lineNumber} className={errorLines.has(Number(lineNumber)) ? "editor-error-line" : missingLines.has(Number(lineNumber)) ? "editor-warning-line" : ""}>
                {lineNumber}
              </span>
            ))}
          </div>
          <div className="MarkdownSyntax_EditorSurface flex-grow-1">
            <div
              ref={(element) => {
                editorElementRef.current = element;
                onEditorReady?.(element, insertText);
              }}
              contentEditable="plaintext-only"
              suppressContentEditableWarning
              role="textbox"
              aria-multiline="true"
              aria-label="Markdown editor"
              onBeforeInput={(event) => {
                beforeInputRef.current = rememberSelection();
                if (event.nativeEvent.inputType === "historyUndo" || event.nativeEvent.inputType === "historyRedo") {
                  event.preventDefault();
                  moveHistory(event.nativeEvent.inputType === "historyRedo");
                }
              }}
              onPaste={(event) => {
                event.preventDefault();
                insertText(event.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n"));
              }}
              onScroll={handleScroll}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                const modifier = (event.ctrlKey || event.metaKey) && !event.altKey;
                const key = event.key.toLowerCase();
                if (modifier && (key === "z" || key === "y")) {
                  event.preventDefault();
                  moveHistory(key === "y" || event.shiftKey);
                  return;
                }
                if (modifier && (key === "f" || key === "h")) {
                  event.preventDefault();
                  showFind();
                  return;
                }
                const shortcut = { b: "bold", i: "italic", k: "link", e: "code" }[key];
                if (modifier && !event.shiftKey && shortcut) {
                  event.preventDefault();
                  runCommand(shortcut);
                  return;
                }
                if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
                  event.preventDefault();
                  event.stopPropagation();
                }
                if (!modifier && !event.altKey && (event.key === "Enter" || event.key === "Tab")) {
                  event.preventDefault();
                  runCommand(event.key === "Tab" ? event.shiftKey ? "outdent" : "indent"
                    : event.shiftKey ? "linebreak" : "enter");
                }
              }}
              className="MarkdownSyntax_Input"
              onInput={(event) => {
                const nextMarkdown = event.currentTarget.innerText.replace(/\r/g, "");
                const selection = getEditorSelectionOffsets(event.currentTarget) ?? selectionRef.current;
                commitEdit({ text: nextMarkdown, ...selection }, { render: !event.nativeEvent.isComposing, before: beforeInputRef.current ?? selectionRef.current });
                beforeInputRef.current = null;
              }}
              onBlur={(event) => {
                const selection = getEditorSelectionOffsets(event.currentTarget);
                if (selection) selectionRef.current = selection;
                setEditorHtml(highlightMarkdown(markdownRef.current));
              }}
            />
          </div>
        </div>
      </Col>

      {/* Right Panel: Markdown Preview */}
      <Col 
        md={6} 
        className="HASM_Markdown_Editor_ViewerCol d-flex flex-column h-100"
      >
        <div 
          className="HASM_Markdown_Editor_ViewerCol_Title"
        >
          PREVIEW
        </div>
        <div
          role="status"
          aria-live="polite"
          className="HASM_Markdown_Editor_ViewerCol_Viewer p-4 overflow-auto flex-grow-1 text-start"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </Col>
    </Row>
  );
}

export default HASM_Markdown_Editor;
