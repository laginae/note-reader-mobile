'use strict';

const { markdownStructure } = require('@laginae/note-reader-core/markdown-syntax');
const { speechText, pdfChangesForRange } = require('./pdf-speech');
const compact = value => String(value || '').replace(/\s/g, '');

function uniqueIndex(text, needle) {
  const at = needle ? text.indexOf(needle) : -1;
  return at >= 0 && text.indexOf(needle, at + 1) < 0 ? at : -1;
}


// Retain source offsets without changing the text sent to speech synthesis.
function markdownBlocks(text, {propsEnd,comments} = markdownStructure(text)) {
  const blocks = [];
  let offset = 0, start = 0, fence = '', math = false;
  const flush = end => { if (end > start) blocks.push({ from: start, to: end, text: text.slice(start, end) }); start = end; };
  if (propsEnd > 0) {
    flush(propsEnd);
    offset = propsEnd;
    if (propsEnd >= text.length) return blocks;
  }
  let ci = 0;
  const inCommentAt = pos => {
    while (ci < comments.length && comments[ci][1] <= pos) ci++;
    return ci < comments.length && comments[ci][0] < pos && pos < comments[ci][1];
  };
  const lineHasOnlyComments = (from, to) => {
    let touched = false, cursor = from;
    for (let i = ci; i < comments.length && comments[i][0] < to; i++) {
      const [cs, ce] = comments[i];
      if (ce <= from) continue;
      touched = true;
      if (cs > cursor && /[^\s]/.test(text.slice(cursor, cs))) return false;
      cursor = Math.max(cursor, Math.min(ce, to));
    }
    return touched && (cursor >= to || !/[^\s]/.test(text.slice(cursor, to)));
  };
  const lines = /[^\r\n]*(?:\r\n?|\n)|[^\r\n]+$/g;
  lines.lastIndex = offset;
  let match;
  while ((match = lines.exec(text))) {
    const line = match[0], trimmed = line.trim();
    const lineEnd = offset + line.length;
    const inCommentBefore = inCommentAt(offset);
    const commentOnly = !fence && !math && lineHasOnlyComments(offset, lineEnd);
    const special = /^\s*(?:#{1,6}\s|[-+*]\s|\d+[.)]\s)/.test(line);
    if (!fence && !math && !inCommentBefore && (special || commentOnly)) flush(offset);
    const marker = trimmed.match(/^(`{3,}|~{3,})/);
    if (marker && !inCommentBefore) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = '';
    }
    const inCommentAfter = inCommentAt(lineEnd);
    const inComment = inCommentBefore || inCommentAfter;
    if (!fence && !inComment && trimmed === '$$') math = !math;
    if (!trimmed && !fence && !math && !inComment) { flush(offset); start = lineEnd; }
    offset = lineEnd;
    if (!fence && !math && !inCommentAfter && (commentOnly || (!inCommentBefore && /^\s*#{1,6}\s/.test(line)))) flush(offset);
  }
  flush(offset); return blocks;
}

function resolveSourceOffset(text, raw, requested) {
  if (Number.isInteger(requested) && requested >= 0 && requested <= text.length) {
    if (text.startsWith(raw, requested)) return requested;
    const spaces = /^\s*/.exec(text.slice(requested))[0].length;
    if (text.startsWith(raw, requested + spaces)) return requested + spaces;
  }
  return uniqueIndex(text, raw);
}

function trimMaskedEnds(text, masked, from, to) {
  let a = from, b = to;
  const lead = /^\s+/.exec(masked.slice(a, b))?.[0].length || 0;
  if (lead && text.slice(a, a + lead) !== masked.slice(a, a + lead)) a += lead;
  const trail = /\s+$/.exec(masked.slice(a, b))?.[0].length || 0;
  if (trail && text.slice(b - trail, b) !== masked.slice(b - trail, b)) b -= trail;
  return a < b ? [a, b] : [from, to];
}

function narrowBlockTarget(raw, expected, base, sliceFrom, sliceTo) {
  if (!expected || sliceFrom < 0 || sliceTo <= sliceFrom || sliceTo > expected.length) return null;
  if (/%%|<!--|\x60|\$|\|/.test(raw)) return null;
  const offsets = [];
  const formatted = compact(raw) !== expected;
  const prefix = formatted ? raw.match(/^\s*(?:#{1,6}|[-+*]|\d+[.)])\s+/)?.[0].length || 0 : 0;
  for (let i = prefix; i < raw.length; i++) {
    if (/\s/.test(raw[i]) || (formatted && /[*_~=]/.test(raw[i]) && expected[offsets.length] !== raw[i])) continue;
    if (raw[i] !== expected[offsets.length]) return null;
    offsets.push(base + i);
  }
  if (offsets.length !== expected.length) return null;
  return { kind: 'markdown', from: offsets[sliceFrom], to: offsets[sliceTo - 1] + 1 };
}

function mapSpeechBlocks(blocks, chunks, alignment) {
  const actual = chunks.map(chunk => compact(typeof chunk === 'string' ? chunk : chunk.text)).join('');
  const candidates = blocks.filter(block => block.speech);
  const entire = candidates.map(block => block.speech).join('');
  const ordered = entire === actual;
  // An exact, unique selection can begin and end inside a PDF line.
  const clipped = !ordered && candidates.some(b=>b.target?.literalLength) ? uniqueIndex(entire,actual) : -1;
  const counts = new Map();
  for (const block of candidates) counts.set(block.speech, (counts.get(block.speech) || 0) + 1);
  let cursor = clipped >= 0 ? -clipped : 0, searchBudget = 64_000_000;
  const mapped = candidates.flatMap(block => {
    if (clipped >= 0) {
      const start=cursor;
      cursor+=block.speech.length;
      const whole = start>=0 && cursor<=actual.length;
      return start<actual.length && cursor>0 && (whole || block.target?.literalLength) ? [{...block,start,end:cursor}] : [];
    }
    let start = ordered ? cursor : -1;
    // Bound ambiguous-document scans; highlighting must not hold up synthesis.
    if (!ordered && counts.get(block.speech) === 1 && searchBudget >= actual.length) {
      searchBudget -= actual.length; start = uniqueIndex(actual, block.speech);
    }
    if (start < cursor) return [];
    cursor = start + block.speech.length;
    return [{ ...block, start, end: cursor }];
  });
  cursor = 0; let blockIndex = 0;
  return chunks.map(chunk => {
    const start = cursor; cursor += compact(typeof chunk === 'string' ? chunk : chunk.text).length;
    while (blockIndex < mapped.length && mapped[blockIndex].end <= start) blockIndex++;
    const targets = [];
    const matches = [];
    for (let i = blockIndex; i < mapped.length && mapped[i].start < cursor; i++) if (mapped[i].target) {
      const {target,speech}=mapped[i];
      // A progressive batch can begin midway through its carried line.
      targets.push(target.literalLength ? {...target, start:mapped[i].start-start-(target.literalLength-speech.length)} : target);
      if (alignment) matches.push({block:mapped[i], relativeStart:mapped[i].start-start});
    }
    alignment?.push(matches);
    return targets;
  });
}

function markdownHighlightSource(raw, chunks, clean, context = {}) {
  const text = context.sourceText;
  if (typeof text !== 'string') return null;
  const preserveCode = typeof context.preserveCode === 'boolean'
    ? context.preserveCode : Boolean(compact(clean('```\ncode\n```')));
  const structure = markdownStructure(text, { preserveCode });
  const { masked } = structure;
  let offset = resolveSourceOffset(text, raw, context.sourceOffset);
  let blocks;
  if (offset >= 0) {
    blocks = markdownBlocks(text, structure).filter(block => block.from < offset + raw.length && block.to > offset).map(block => {
      const [from, to] = trimMaskedEnds(text, masked, Math.max(offset, block.from), Math.min(offset + raw.length, block.to));
      return { speech: compact(clean(masked.slice(from, to))), target: { kind: 'markdown', from, to } };
    });
  } else {
    // Rendered selections may omit Markdown markup; accept only a unique spoken range.
    const all = markdownBlocks(text, structure).map(block => {
      const [from, to] = trimMaskedEnds(text, masked, block.from, block.to);
      return { speech: compact(clean(masked.slice(from, to))), target: { kind: 'markdown', from, to } };
    });
    const whole = all.map(block => block.speech).join(''), spoken = chunks.map(compact).join('');
    offset = uniqueIndex(whole, spoken);
    if (offset < 0 || whole !== compact(clean(masked))) return null;
    let cursor = 0;
    blocks = all.flatMap(block => {
      const start = cursor; cursor += block.speech.length;
      const from = Math.max(0, offset - start), to = Math.min(block.speech.length, offset + spoken.length - start);
      if (to <= from) return [];
      const speech = block.speech.slice(from, to);
      if (from === 0 && to === block.speech.length) return [{ ...block, speech }];
      const narrowed = narrowBlockTarget(text.slice(block.target.from, block.target.to), block.speech, block.target.from, from, to);
      return [{ speech, target: narrowed || block.target }];
    });
  }
  const alignment = [];
  const ranges = mapSpeechBlocks(blocks, chunks, alignment);
  return { kind: 'markdown', text, masked, ranges, blocks, alignment };
}

function pdfHighlightBlocks(pages, clean) {
  return pages.flatMap(page => {
    // Reuse the whole-line rendering. A fresh selection per line loses leading
    // pauses and can match the wrong occurrence of a repeated equation label.
    const changes = new Map(pdfChangesForRange(page,page.text).map(c => [c.y+':'+c.xMin,c]));
    return (page.layout?.lines || []).flatMap((line, index, lines) => {
      if (!line.highlightRect) return [];
      const change = changes.get(line.y+':'+line.xMin);
      let text = change?.source === line.text ? change.text : line.text;
      if (!index) text = text.replace(/^\s*[.。]\s*(?=Formula\.|公式。)/, '');
      if (/[A-Za-z]-$/.test(text) && /^[a-z]/.test(lines[index+1]?.text || '')) text = text.slice(0,-1);
      const speech = compact(clean(speechText(text)));
      if (!speech) return [];
      if (/^(?:[.。]*)(?:Formula|公式)[.。]*$/i.test(speech)) return [{ speech, target: null }];
      const literal = !change && compact(text)===speech;
      return [{ speech, target: { kind: 'pdf', page: page.pageNumber, rect: change?.rect || line.highlightRect,
        ...(literal ? {literalLength:speech.length,joined:line.text!==text && line.text===text+'-'} : {}) } }];
    });
  });
}

module.exports = { compact, uniqueIndex, markdownBlocks, mapSpeechBlocks, markdownHighlightSource, pdfHighlightBlocks };
