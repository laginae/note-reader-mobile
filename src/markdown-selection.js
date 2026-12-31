'use strict';

const { maskMarkdownNonSpeech } = require('@laginae/note-reader-core/markdown-syntax');

function previewRoot(view) {
  return view.contentEl?.querySelector?.('.markdown-preview-view') || view.previewMode?.containerEl || view.contentEl;
}

function previewSelection(view) {
  const root = previewRoot(view);
  const selection = (root?.ownerDocument || globalThis.window)?.getSelection?.();
  if (!selection || selection.isCollapsed) return null;
  const text = String(selection).trim();
  if (!text) return null;
  const inside = node => {
    const element = node?.nodeType === 1 ? node : node?.parentElement;
    if (!node || node.isConnected === false || !root?.contains(node) || !view.contentEl?.contains(node)) return false;
    if (element?.closest?.('.markdown-source-view, .cm-editor, .cm-content, [hidden], [aria-hidden="true"], .markdown-embed, .metadata-container')) return false;
    for (let el = element; el && el !== view.contentEl; el = el.parentElement) {
      if (el.hidden || el.style?.display === 'none' || el.style?.visibility === 'hidden') return false;
    }
    return true;
  };
  if ((selection.rangeCount != null && selection.rangeCount !== 1)
    || !inside(selection.anchorNode) || !inside(selection.focusNode)) return { invalid: true };
  return { rendered: true, text, root, view, file: view.file };
}

// A preview substring must identify exactly one visible span in the whole
// document. Never resolve an ambiguous selection using a hidden editor cursor.
function previewOffset(raw, text, preserveCode) {
  if (typeof raw !== 'string' || !text) return -1;
  const visible = maskMarkdownNonSpeech(raw, { preserveCode });
  const from = visible.indexOf(text);
  return from >= 0 && visible.indexOf(text, from + 1) < 0 && raw.startsWith(text, from) ? from : -1;
}

module.exports = { previewRoot, previewSelection, previewOffset };
