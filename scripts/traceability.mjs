import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("..", import.meta.url));
const idPattern = /REQ-MD-\d{2}-\d+[A-Za-z]*/g;
const ignored = new Set(["node_modules", "dist", "target", "hasm_logger", "hasm_color_pattern"]);

function files(directory, extensions) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (ignored.has(entry.name)) return [];
    const name = path.join(directory, entry.name);
    if (entry.isDirectory()) return files(name, extensions);
    return extensions.some((extension) => entry.name.endsWith(extension)) ? [name] : [];
  });
}

function ids(text) {
  return [...new Set(text.match(idPattern) ?? [])];
}

function location(file, line) {
  return { file: path.relative(root, file).split(path.sep).join("/"), line: line + 1 };
}

export function parseRequirements(text, file) {
  return text.split(/\r?\n/).flatMap((line, index) => {
    const match = line.match(/^\s*(?:\*|-|#{1,6})\s+\*{0,2}[`\[]?(REQ-MD-\d{2}-\d+[A-Za-z]*)/);
    return match ? [{ id: match[1], ...location(file, index) }] : [];
  });
}

export function parseCases(text, file) {
  return text.split(/\r?\n/).flatMap((line, index) => {
    if (!line.trimStart().startsWith("|")) return [];
    const columns = line.split("|");
    const id = columns[1]?.match(/TC-MD-[A-Za-z0-9-]+/)?.[0];
    const reqs = ids(columns[2] ?? "");
    if (!id || !reqs.length) return [];
    const type = columns[3] ?? "";
    return [{ id, reqs, positive: /positive/i.test(type),
      negative: /negative|stress|concurrency|fault|robustness|timeout|reject/i.test(type),
      ...location(file, index) }];
  });
}

function commentAbove(lines, index) {
  const comments = [];
  for (let i = index - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (/^#\[/.test(line)) continue;
    if (/^(\/\/|\/\*|\*|\*\/)/.test(line) || line.endsWith("*/")) comments.unshift(line);
    else break;
  }
  return comments.join("\n");
}

function commandAbove(lines, index) {
  for (let i = index - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (/^#\[tauri::command\]/.test(line)) return true;
    if (!/^(#\[|\/\/|\/\*|\*|\*\/)/.test(line) && !line.endsWith("*/")) break;
  }
  return false;
}

export function parseItems(text, file, rust = false) {
  const lines = text.split(/\r?\n/);
  const items = [];
  const declarations = new Map();
  if (!rust) {
    lines.forEach((line, index) => {
      const match = line.match(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function|class|const)\s+(\w+)/);
      if (match) declarations.set(match[1], index);
    });
  }
  let inTests = false;
  let depth = 0;
  let inBlockComment = false;
  lines.forEach((line, index) => {
    if (rust && /^\s*\/\*/.test(line)) inBlockComment = true;
    if (inBlockComment) {
      if (line.includes("*/")) inBlockComment = false;
      return;
    }
    if (rust && /^\s*#\[cfg\(test\)\]/.test(line) &&
      /^\s*(?:pub\s+)?mod\s+\w+/.test(lines[index + 1] ?? "")) inTests = true;
    if (inTests) {
      depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
      if (depth === 0 && /\}/.test(line)) inTests = false;
      return;
    }
    let match = rust
      ? line.match(/^\s*pub(?:\([^)]*\))?\s+(?:(?:async|unsafe)\s+)*(?:fn|struct|enum)\s+(\w+)/)
      : line.match(/^export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const)\s+(\w+)/);
    if (rust && !match && commandAbove(lines, index)) {
      match = line.match(/^\s*(?:async\s+)?fn\s+(\w+)/);
    }
    let declaration = index;
    if (!match && !rust) {
      match = line.match(/^export\s+default\s+(\w+)\s*;/);
      if (match && declarations.has(match[1])) declaration = declarations.get(match[1]);
      else match = null;
    }
    if (!match || items.some((item) => item.name === match[1] && item.line === declaration + 1)) return;
    items.push({ name: match[1], reqs: ids(commentAbove(lines, declaration)), ...location(file, declaration) });
  });
  return items;
}

export function collect() {
  const read = (file) => fs.readFileSync(file, "utf8");
  const requirements = files(path.join(root, "docs", "req"), [".md"])
    .flatMap((file) => parseRequirements(read(file), file));
  const testCases = files(path.join(root, "docs", "eval"), [".md"])
    .flatMap((file) => parseCases(read(file), file));
  const codeItems = [
    ...files(path.join(root, "src"), [".js", ".jsx"]).flatMap((file) => parseItems(read(file), file)),
    ...files(path.join(root, "src-tauri", "src"), [".rs"]).flatMap((file) => parseItems(read(file), file, true)),
  ];
  const failures = [];
  const warnings = [];
  const known = new Set(requirements.map((requirement) => requirement.id));
  for (const requirement of requirements) {
    const cases = testCases.filter((test) => test.reqs.includes(requirement.id));
    if (!cases.some((test) => test.positive)) failures.push(`${requirement.id}: no positive case`);
    if (!cases.some((test) => test.negative)) failures.push(`${requirement.id}: no negative case`);
    if (new Set(cases.map((test) => test.id)).size < 2) failures.push(`${requirement.id}: fewer than two distinct cases`);
    if (!codeItems.some((item) => item.reqs.includes(requirement.id))) warnings.push(`${requirement.id}: no code tag`);
  }
  for (const item of codeItems) {
    if (!item.reqs.length) failures.push(`${item.file}:${item.line} ${item.name}: untagged export`);
    for (const id of item.reqs) if (!known.has(id)) failures.push(`${item.file}:${item.line}: unknown ${id}`);
  }
  for (const test of testCases) {
    for (const id of test.reqs) if (!known.has(id)) failures.push(`${test.file}:${test.line}: unknown ${id}`);
  }
  if (!requirements.length) failures.push("No requirements found");
  return { requirements, testCases, codeItems, failures, warnings };
}

export function matrix(trace) {
  const lines = [
    "# Requirement traceability matrix", "",
    "Generated by `npm run build:traceability`. Cases are documented scenarios, not evidence that they ran.", "",
    "| Requirement | Code tags | Positive cases | Negative cases |",
    "| --- | --- | --- | --- |",
  ];
  for (const req of trace.requirements) {
    const link = (entry, label) => `[${label}](./${entry.file.replace(/^docs\//, "")}#${label.toLowerCase()}) (line ${entry.line})`;
    const code = trace.codeItems.filter((item) => item.reqs.includes(req.id))
      .map((item) => `\`${item.name}\` (${item.file}:${item.line})`).join(", ") || "—";
    const cases = trace.testCases.filter((item) => item.reqs.includes(req.id));
    const list = (kind) => cases.filter((item) => item[kind]).map((item) => link(item, item.id)).join(", ") || "—";
    lines.push(`| ${link(req, req.id)} | ${code} | ${list("positive")} | ${list("negative")} |`);
  }
  return `${lines.join("\n")}\n`;
}
