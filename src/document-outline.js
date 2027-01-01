'use strict';
const { parseHtmlSource } = require('./html-text');
const { maskMarkdownNonSpeech } = require('@laginae/note-reader-core/markdown-syntax');

function markdownOutline(source, cachedHeadings) {
  const masked = maskMarkdownNonSpeech(source);
  const lines = masked.split(/\r\n?|\n/), offsets = [0], entries = [];
  for (const nl of masked.matchAll(/\r\n?|\n/g)) offsets.push(nl.index + nl[0].length);
  const cached = Array.isArray(cachedHeadings) && cachedHeadings.length
    ? new Map(cachedHeadings.map(h => [h.position?.start?.line, h])) : null;
  for (let line = 0; line < lines.length; line++) {
    const value = lines[line], offset = offsets[line], heading = cached?.get(line);
    if (!value.trim() || (cached && !heading)) continue;
    const atx = /^ {0,3}(#{1,6})(?=[ \t]|$)/.exec(value);
    const underline = /^ {0,3}(=+|-+)[ \t]*$/.exec(lines[line + 1] || '');
    if (!atx && (!underline || /^ {0,3}(?:-+|=+)[ \t]*$/.test(value))) continue;
    const level = atx ? atx[1].length : underline[1][0] === '=' ? 1 : 2;
    let title = atx ? value.slice(atx[0].length).replace(/[ \t]+#+[ \t]*$/, '').trim() : value.trim();
    if (!title || (heading && heading.level !== level)) continue;
    // Never copy a cached title verbatim over a masked inline comment.
    if (source.slice(offset, offset + value.length) !== value) title = title.replace(/[ \t]+/g, ' ');
    entries.push({ title, level, line, offset });
  }
  return { kind: 'markdown', source: 'headings', text: source, entries };
}
function htmlOutline(source, options = {}) {
  const result = parseHtmlSource(source, options);
  return { kind: 'html', source: 'headings', text: result.text, entries: result.headings };
}
function sectionText(data, index, remaining, chinese = false) {
  const start = data.entries[index];
  if (!start) throw new Error(chinese ? '请选择一个章节。' : 'Choose a section.');
  const end = remaining ? null : data.entries.slice(index + 1).find((entry) => entry.level <= start.level);
  return data.text.slice(start.offset, end?.offset ?? data.text.length);
}
module.exports = { markdownOutline, htmlOutline, sectionText };
