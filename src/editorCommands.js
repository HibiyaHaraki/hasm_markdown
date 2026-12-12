function replaceRange(text, start, end, insertion, selectionStart = start + insertion.length, selectionEnd = selectionStart) {
  return { text: text.slice(0, start) + insertion + text.slice(end), start: selectionStart, end: selectionEnd };
}

function lineRange(text, start, end) {
  const first = text.lastIndexOf("\n", start - 1) + 1;
  const last = text.indexOf("\n", end > start && text[end - 1] === "\n" ? end - 1 : end);
  return { first: start === 0 ? 0 : first, last: last < 0 ? text.length : last };
}

// [REQ-MD-02-110][REQ-MD-02-111] Pure transformations preserve raw Markdown and return the new selection.
export function editMarkdown(text, start, end, command) {
  [start, end] = [Math.min(start, end), Math.max(start, end)];
  const selected = text.slice(start, end);
  if (command === "linebreak") return replaceRange(text, start, end, "\n");
  const markers = { bold: "**", italic: "*", code: "`" };
  if (markers[command]) {
    let marker = markers[command];
    if (command === "code") {
      const runs = selected.match(/`+/g) ?? [];
      marker = "`".repeat(runs.reduce((length, run) => Math.max(length, run.length), 0) + 1);
    }
    if (selected && selected.startsWith(marker) && selected.endsWith(marker) && selected.length >= marker.length * 2) {
      const content = selected.slice(marker.length, -marker.length);
      return replaceRange(text, start, end, content, start, start + content.length);
    }
    if (text.slice(start - marker.length, start) === marker && text.slice(end, end + marker.length) === marker) {
      return replaceRange(text, start - marker.length, end + marker.length, selected, start - marker.length, end - marker.length);
    }
    const content = selected || (command === "code" ? "code" : "text");
    const padding = command === "code" && (/^`|`$/.test(content)) ? " " : "";
    return replaceRange(text, start, end, `${marker}${padding}${content}${padding}${marker}`,
      start + marker.length + padding.length, start + marker.length + padding.length + content.length);
  }
  if (command === "link") {
    const label = selected || "link text";
    return replaceRange(text, start, end, `[${label}](https://)`, start + label.length + 3, start + label.length + 11);
  }
  if (command === "fence" || command === "table") {
    const before = start > 0 && text[start - 1] !== "\n" ? "\n" : "";
    const after = end < text.length && text[end] !== "\n" ? "\n" : "";
    if (command === "table") {
      const table = "| Column 1 | Column 2 |\n| --- | --- |\n| Cell | Cell |";
      return replaceRange(text, start, end, before + table + after, start + before.length + 2, start + before.length + 10);
    }
    const fenceLength = (selected.match(/`+/g) ?? []).reduce((length, run) => Math.max(length, run.length), 2) + 1;
    const fence = "`".repeat(fenceLength);
    const content = selected || "code";
    return replaceRange(text, start, end, `${before}${fence}\n${content}\n${fence}${after}`,
      start + before.length + fence.length + 1, start + before.length + fence.length + 1 + content.length);
  }
  if (command === "enter") {
    const lineStart = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
    const line = text.slice(lineStart, start);
    // SEQ-MD-02: Do not create list markers inside fenced code.
    let openFence = null;
    for (const previous of text.slice(0, lineStart).split("\n")) {
      const fence = previous.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (!fence) continue;
      if (!openFence) openFence = fence[1];
      else if (fence[1][0] === openFence[0] && fence[1].length >= openFence.length && !fence[2].trim()) openFence = null;
    }
    const list = !openFence && line.match(/^([ \t]*)(?:([-+*]) |(\d+)([.)]) )(\[[ xX]\] )?(.*)$/);
    if (list) {
      if (!list[6].trim() && start === end && (start === text.length || text[start] === "\n")) {
        return replaceRange(text, lineStart, end, "");
      }
      const marker = list[2] ? `${list[2]} ` : `${Number(list[3]) + 1}${list[4]} `;
      return replaceRange(text, start, end, `\n${list[1]}${marker}${list[5] ? "[ ] " : ""}`);
    }
    return replaceRange(text, start, end, "\n");
  }
  if (command === "indent" && start === end) return replaceRange(text, start, end, "  ");
  const { first, last } = lineRange(text, start, end);
  const lines = text.slice(first, last).split("\n");
  if (command === "indent" || command === "outdent") {
    const changed = lines.map((line) => command === "indent" ? `  ${line}` : line.replace(/^( {1,2}|\t)/, ""));
    const delta = changed.join("\n").length - (last - first);
    const firstDelta = changed[0].length - lines[0].length;
    return replaceRange(text, first, last, changed.join("\n"),
      Math.max(first, start + firstDelta), Math.max(first, end + delta));
  }
  const prefix = command.startsWith("heading") ? `${"#".repeat(Number(command.slice(-1)))} `
    : { quote: "> ", bullet: "- ", ordered: "1. ", task: "- [ ] " }[command];
  if (!prefix) throw new Error(`Unknown Markdown command: ${command}`);
  const remove = lines.every((line, index) => line.startsWith(command === "ordered" ? `${index + 1}. ` : prefix));
  const changed = lines.map((line, index) => {
    if (remove) return line.slice(command === "ordered" ? `${index + 1}. `.length : prefix.length);
    if (command.startsWith("heading")) return prefix + line.replace(/^#{1,6} /, "");
    return (command === "ordered" ? `${index + 1}. ` : prefix) + line;
  }).join("\n");
  return replaceRange(text, first, last, changed, first, first + changed.length);
}

// [REQ-MD-02-112] Literal, non-overlapping search; empty queries have no matches.
export function findMatches(text, query, matchCase = false) {
  if (!query) return [];
  // Escaped Unicode regex keeps match offsets in the original UTF-16 buffer.
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...text.matchAll(new RegExp(escaped, matchCase ? "gu" : "giu"))]
    .map((match) => ({ start: match.index, end: match.index + match[0].length }));
}

// [REQ-MD-02-110][REQ-MD-03-041] DOM ranges are normalized, including backward selections.
export function getEditorSelectionOffsets(element) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || !element.contains(selection.anchorNode) || !element.contains(selection.focusNode)) return null;
  const range = selection.getRangeAt(0);
  const measure = (node, offset) => {
    const before = document.createRange();
    before.selectNodeContents(element);
    before.setEnd(node, offset);
    // Native input can temporarily create block lines before syntax normalization.
    const read = (container) => {
      let text = "";
      for (const child of container.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) text += child.textContent;
        else if (child.nodeName === "BR") text += child.hasAttribute("data-editor-sentinel") ? "" : "\n";
        else {
          const block = child.nodeName === "DIV" || child.nodeName === "P";
          if (block && text && !text.endsWith("\n")) text += "\n";
          text += read(child);
          if (block && child.nextSibling && !text.endsWith("\n")) text += "\n";
        }
      }
      return text;
    };
    return read(before.cloneContents()).length;
  };
  return { start: measure(range.startContainer, range.startOffset), end: measure(range.endContainer, range.endOffset) };
}

// [REQ-MD-02-110][REQ-MD-03-041] Restore a selection after syntax spans change.
export function setEditorSelectionOffsets(element, start, end) {
  const locate = (offset) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let remaining = Math.max(0, offset);
    let node = walker.nextNode();
    while (node) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (remaining <= node.textContent.length) return { node, offset: remaining };
        remaining -= node.textContent.length;
      } else if (node.nodeName === "BR" && !node.hasAttribute("data-editor-sentinel")) {
        if (remaining <= 1) {
          return { node: node.parentNode, offset: [...node.parentNode.childNodes].indexOf(node) + remaining };
        }
        remaining -= 1;
      }
      node = walker.nextNode();
    }
    return { node: element, offset: element.childNodes.length };
  };
  const range = document.createRange();
  const first = locate(start);
  const last = locate(end);
  range.setStart(first.node, first.offset);
  range.setEnd(last.node, last.offset);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}
