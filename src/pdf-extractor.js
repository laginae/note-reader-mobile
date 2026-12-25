'use strict';

const { extractPdfTextLayout } = require('@laginae/note-reader-core');
const { edgeCandidates, recurringEdges, filterPageHeaders } = require('./pdf-headers');
const { outlineLayout, resolvePdfBookmarks } = require('./pdf-outline');
const { markFootnotes } = require('./pdf-footnotes');
const { pdfMathChanges, pdfFontNames } = require('./pdf-speech/pdf-math');
const { separateAbstract, needsGraphics, paperChanges } = require('./pdf-paper');

const PDF_MAX_BYTES = 200 * 1024 * 1024;
const PDF_MAX_PAGES = 2000;
const PDF_MAX_TEXT_CHARS = 5_000_000;

async function extractPdfDocument(app, file, options = {}) {
  if (!file || String(file.extension || '').toLowerCase() !== 'pdf') {
    throw new Error('The active file is not a PDF.');
  }
  if (Number(file.stat && file.stat.size) > PDF_MAX_BYTES) {
    throw new Error('This PDF is larger than 200 MB. Split or compress it before reading.');
  }
  if (!app || !app.vault || typeof app.vault.readBinary !== 'function') {
    throw new Error('Obsidian could not read the active PDF.');
  }
  if (typeof options.loadPdfJs !== 'function') {
    throw new Error('PDF text extraction is unavailable in this Obsidian version.');
  }

  const [pdfjsLib, binary] = await Promise.all([
    options.loadPdfJs(),
    app.vault.readBinary(file),
  ]);
  if (!pdfjsLib || typeof pdfjsLib.getDocument !== 'function') {
    throw new Error('Obsidian PDF.js did not load correctly.');
  }

  const data = binary instanceof Uint8Array
    ? new Uint8Array(binary.buffer, binary.byteOffset, binary.byteLength)
    : new Uint8Array(binary);
  const loadingTask = pdfjsLib.getDocument(require('./pdf-document-options').pdfDocumentOptions(data));
  let document = null;

  try {
    document = await loadingTask.promise;
    const totalPages = Math.max(0, Math.floor(Number(document.numPages) || 0));
    if (!totalPages) {
      throw new Error('This PDF contains no readable pages.');
    }
    if (totalPages > PDF_MAX_PAGES) {
      throw new Error(`This PDF has more than ${PDF_MAX_PAGES} pages. Split it before reading.`);
    }

    const requestedStart = Math.floor(Number(options.startPageNumber) || 1);
    const startPageNumber = Math.max(1, Math.min(totalPages, requestedStart));
    const endPageNumber = Math.max(startPageNumber, Math.min(totalPages, Math.floor(Number(options.endPageNumber) || totalPages)));
    const encodingContext = new Set();
    const pages = [];
    const samples = [];
    let textLength = 0;

    async function readLayout(pageNumber, readMarks = true) {
      let page;
      try {
        page = await document.getPage(pageNumber);
        const content = await page.getTextContent();
        const viewport = page.getViewport?.({ scale: 1 });
        let layout = separateAbstract(extractPdfTextLayout(content?.items, { viewport }), content?.items || []);
        if (options.highlight) layout.lines = layout.lines.map(line => {
          const sizes = (content?.items || []).filter(item => Math.abs(Number(item.transform?.[5]) - line.y) <= Math.max(2, Number(item.height) * .5)
            && Number(item.transform?.[4]) >= line.xMin - 2 && Number(item.transform?.[4]) <= line.xMax + 2)
            .map(item => Math.max(Math.abs(Number(item.height) || 0), Math.abs(Number(item.transform?.[3]) || 0))).filter(n => n > 0).sort((a,b) => a-b);
          const height = sizes[Math.floor(sizes.length / 2)];
          return height ? { ...line, highlightRect: [line.xMin, line.y - height * .2, line.xMax, line.y + height] } : line;
        });
        const items = content?.items || [];
        let bars, paper;
        const needBars = options.mathSettings && options.mathSettings.academicMathMode !== 'skip'
          && options.mathSettings.mathReadingLanguage !== 'skip' && items.some(i => /[\u{1d400}-\u{1d7ff}]/u.test(i.str));
        if (readMarks && options.mathSettings && pdfjsLib.OPS && page.getOperatorList && (needBars || needsGraphics(layout))) {
          try {
            const list = await page.getOperatorList();
            if (needBars) bars = require('./pdf-speech/pdf-math-bars').pdfBarOffsets(items,list,pdfjsLib.OPS);
            paper = paperChanges(layout,items,list,pdfjsLib.OPS,options.mathSettings);
          }
          catch { /* Drawing information is optional; the text layer is sufficient for formula filtering. */ }
        }
        const mathChanges = options.mathSettings ? pdfMathChanges(layout, items,
          options.mathSettings, pdfFontNames(page, items), encodingContext, bars) : [];
        if (options.includeOutline) layout = outlineLayout(layout, content?.items, content?.styles, viewport);
        layout = markFootnotes(layout, content?.items, viewport, pageNumber);
        if (paper?.size) {
          const marks = new Map([...paper].map(([line,mark])=>[line.y+':'+line.xMin,mark]));
          paper = new Map(layout.lines.flatMap(line => {
            const mark = marks.get(line.y+':'+line.xMin);
            return mark ? [[line,mark]] : [];
          }));
        }
        return { layout, pageNumber, text: layout.text, totalPages, mathChanges, paper,
          edgeCandidates: options.skipHeaders !== false ? edgeCandidates(layout, content?.items, viewport) : [] };
      } finally { page?.cleanup?.(); }
    }

    // Bounded local look-behind also recognizes running headers when resuming near the end.
    if (options.skipHeaders !== false || options.mathSettings) {
      for (let number = Math.max(1, startPageNumber - 3); number < startPageNumber; number += 1) {
        if (options.isCancelled?.()) return { pages: [], bookmarks: [] };
        try {
          const sample = await readLayout(number, false);
          samples.push({ pageNumber: number, edgeCandidates: sample.edgeCandidates });
        } catch { /* Optional evidence must not prevent reading the requested pages. */ }
      }
    }

    for (let pageNumber = startPageNumber; pageNumber <= endPageNumber; pageNumber += 1) {
      if (typeof options.isCancelled === 'function' && options.isCancelled()) {
        return { pages: [], bookmarks: [] };
      }
      if (typeof options.onProgress === 'function') {
        options.onProgress({ pageNumber, totalPages });
      }

      const page = await readLayout(pageNumber);
      textLength += page.text.length;
      if (textLength > PDF_MAX_TEXT_CHARS) {
        throw new Error('This PDF contains more than 5,000,000 extractable characters. Split it before reading.');
      }
      pages.push(page);
      // Let mobile close/cancel gestures run even with already-resolved PDF.js pages.
      if (options.includeOutline) await new Promise((resolve) => setTimeout(resolve, 0));
    }

    if (!pages.some((page) => page.text.trim())) {
      throw new Error('No extractable text was found. This PDF may be scanned or image-only; run OCR first.');
    }
    if (options.isCancelled?.()) return { pages: [], bookmarks: [] };
    const repeated = recurringEdges([...samples, ...pages]);
    const bookmarks = options.includeOutline ? await resolvePdfBookmarks(document, options.isCancelled) : [];
    return { pages: options.skipHeaders === false ? pages : pages.map((page) => filterPageHeaders(page, repeated)), bookmarks };
  } finally {
    if (document && typeof document.cleanup === 'function') {
      document.cleanup();
    }
    if (document && typeof document.destroy === 'function') {
      await document.destroy();
    } else if (loadingTask && typeof loadingTask.destroy === 'function') {
      await loadingTask.destroy();
    }
  }
}

async function extractPdfPages(app, file, options = {}) {
  return (await extractPdfDocument(app, file, options)).pages;
}

module.exports = {
  PDF_MAX_BYTES,
  PDF_MAX_PAGES,
  PDF_MAX_TEXT_CHARS,
  extractPdfPages,
  extractPdfDocument,
};
