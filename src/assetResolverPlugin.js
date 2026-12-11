import MarkdownIt from "markdown-it";

const ASSET_TAG_PATTERN = /!?\[[^\]]*\]\(asset:([^\s)]+)(?:\s+[^)]*)?\)/g;

function assetIsMissing(alias, manifest, missingAssets) {
  const metadata = manifest?.assets?.[alias];
  return !metadata || metadata.isDeleted === true || missingAssets.some((asset) => asset.alias === alias);
}

// [REQ-MD-02-004][REQ-MD-02-005] Locate references needing editor warnings.
export function findMissingAssetLines(markdown, manifest, missingAssets) {
  const lines = new Set();
  const lineStarts = [0];
  for (let index = 0; index < markdown.length; index += 1) {
    if (markdown[index] === "\n") lineStarts.push(index + 1);
  }

  for (const match of markdown.matchAll(ASSET_TAG_PATTERN)) {
    if (!assetIsMissing(match[1], manifest, missingAssets)) continue;
    const line = lineStarts.findLastIndex((start) => start <= match.index) + 1;
    lines.add(line);
  }
  return lines;
}

// [REQ-MD-02-002][REQ-MD-02-003][REQ-MD-03-040] Resolve asset references and flag missing files.
export function assetResolverPlugin(md, { manifest = { assets: {} }, missingAssets = [], assetSources = {}, uuid = "", targetType = "Unbound" } = {}) {
  const defaultImage = md.renderer.rules.image ?? ((tokens, index, options, env, self) => self.renderToken(tokens, index, options));

  const renderAsset = (alias, label, imageSyntax) => {
    const escape = md.utils.escapeHtml;
    const metadata = manifest?.assets?.[alias];
    if (assetIsMissing(alias, manifest, missingAssets)) {
      return `<span class="missing-asset-warning">${escape(`${imageSyntax ? "!" : ""}[${label}](asset:${alias})`)} - Missing File</span>`;
    }
    const source = assetSources[alias];
    if (source?.error) return `<span class="missing-asset-warning">${escape(alias)} - Asset could not be read</span>`;
    const mime = (metadata.mimeType ?? "").toLowerCase();
    const isImage = mime.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg|bmp|avif|ico)$/i.test(metadata.uuid ?? "");
    const resolved = metadata.resolvedPath ?? "";
    const fallback = isImage && resolved
      ? (/^(asset-stream:|https?:|\/)/.test(resolved) ? resolved : `asset://${resolved}`)
      : "";
    const url = (typeof source === "string" ? source : source?.url) || fallback;
    if (!url) return `<span class="asset-attachment">${escape(alias)} - Loading asset</span>`;
    const safeUrl = escape(url);
    const download = `<a href="${safeUrl}" download="${escape(alias)}">Download ${escape(alias)}</a>`;
    if (isImage) return `<span class="asset-attachment"><img src="${safeUrl}" alt="${escape(label)}">${download}</span>`;
    if (mime.startsWith("audio/") || mime.startsWith("video/")) {
      const element = mime.startsWith("audio/") ? "audio" : "video";
      return `<span class="asset-attachment"><${element} controls preload="metadata" src="${safeUrl}"></${element}>${download}</span>`;
    }
    if (mime === "application/pdf") return `<span class="asset-attachment"><iframe title="${escape(alias)}" sandbox="" src="${safeUrl}"></iframe>${download}</span>`;
    if (source?.text !== undefined) {
      if (mime === "text/html") {
        const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`;
        return `<span class="asset-attachment"><iframe title="${escape(alias)}" sandbox="" srcdoc="${escape(csp + source.text)}"></iframe>${download}</span>`;
      }
      return `<span class="asset-attachment"><pre><code>${escape(source.text)}</code></pre>${download}</span>`;
    }
    return `<span class="asset-attachment"><span>${escape(label || alias)} (file attachment)</span> ${download}</span>`;
  };

  md.renderer.rules.image = (tokens, index, options, env, self) => {
    const token = tokens[index];
    const source = token.attrGet("src") ?? "";
    const assetMatch = source.match(/^asset:(.+)$/);
    if (!assetMatch) return defaultImage(tokens, index, options, env, self);

    return renderAsset(assetMatch[1], token.content ?? "", true);
  };

  md.core.ruler.after("inline", "asset_links", (state) => {
    for (const block of state.tokens) {
      if (!block.children) continue;
      const children = block.children;
      for (let index = 0; index < children.length; index += 1) {
        const token = children[index];
        const match = token.type === "link_open" && (token.attrGet("href") ?? "").match(/^asset:(.+)$/);
        if (!match) continue;
        let end = index + 1;
        while (end < children.length && children[end].type !== "link_close") end += 1;
        if (end === children.length) continue;
        const label = children.slice(index + 1, end).map((child) => child.content).join("");
        const replacement = new state.Token("html_inline", "", 0);
        replacement.content = renderAsset(match[1], label, false);
        children.splice(index, end - index + 1, replacement);
      }
    }
  });
}

// [REQ-MD-02-001] Configure Markdown rendering with the workspace asset resolver.
export function createAssetMarkdownIt(options) {
  const md = new MarkdownIt({ html: false, linkify: true });
  assetResolverPlugin(md, options);
  return md;
}
