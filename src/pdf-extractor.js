'use strict';

const { extractPdfTextLayout } = require('@laginae/note-reader-core');
const { edgeCandidates, recurringEdges, filterPageHeaders } = require('./pdf-headers');
const { outlineLayout, resolvePdfBookmarks } = require('./pdf-outline');
const { markFootnotes, needsFootnoteRules } = require('./pdf-footnotes');
const { pdfMathChanges, pdfFontNames } = require('./pdf-speech/pdf-math');
const { separateAbstract, needsGraphics, paperChanges, pdfDrawingEvidence, pdfPageBounds } = require('./pdf-paper');

const PDF_MAX_BYTES = 200 * 1024 * 1024;
const PDF_MAX_PAGES = 2000;
const PDF_MAX_TEXT_CHARS = 5_000_000;

async function extractPdfDocument(app, file, options = {}) {
  const t = (en, zh) => options.chinese ? zh : en;
  if (!file || String(file.extension || '').toLowerCase() !== 'pdf') {
    throw new Error(t('The active file is not a PDF.', '当前文件不是 PDF。'));
  }
  if (Number(file.stat && file.stat.size) > PDF_MAX_BYTES) {
    throw new Error(t('This PDF is larger than 200 MB. Split or compress it before reading.', '此 PDF 超过 200 MB，请先拆分或压缩后再朗读。'));
  }
  if (!app || !app.vault || typeof app.vault.readBinary !== 'function') {
    throw new Error(t('Obsidian could not read the active PDF.', 'Obsidian 无法读取当前 PDF。'));
  }
  if (typeof options.loadPdfJs !== 'function') {
    throw new Error(t('PDF text extraction is unavailable in this Obsidian version.', '当前 Obsidian 版本不支持 PDF 文本提取。'));
  }

  const [pdfjsLib, binary] = await Promise.all([
    options.loadPdfJs(),
    app.vault.readBinary(file),
  ]);
  if (!pdfjsLib || typeof pdfjsLib.getDocument !== 'function') {
    throw new Error(t('Obsidian PDF.js did not load correctly.', 'Obsidian PDF.js 未能正确加载。'));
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
      throw new Error(t('This PDF contains no readable pages.', '此 PDF 没有可读取的页面。'));
    }
    if (totalPages > PDF_MAX_PAGES) {
      throw new Error(t(`This PDF has more than ${PDF_MAX_PAGES} pages. Split it before reading.`, `此 PDF 超过 ${PDF_MAX_PAGES} 页，请先拆分后再朗读。`));
    }

    const requestedStart = Math.floor(Number(options.startPageNumber) || 1);
    if (options.strictRange && (requestedStart>totalPages || options.endPageNumber>totalPages)) throw new Error(t('Page unavailable.', '页面不可用。'));
    const startPageNumber = Math.max(1, Math.min(totalPages, requestedStart));
    const endPageNumber = Math.max(startPageNumber, Math.min(totalPages, Math.floor(Number(options.endPageNumber) || totalPages)));
    const encodingContext = new Set();
    const pages = [];
    const streaming = options.onBatch && endPageNumber - startPageNumber >= 5;
    const seenEdges = new Set(), repeatedEdges = new Set();
    let readable = false, lastYield=Date.now();
    const samples = [];
    let textLength = 0;

    async function readLayout(pageNumber, readMarks = true) {
      let page;
      try {
        page = await document.getPage(pageNumber);
        const content = await page.getTextContent();
        const viewport = page.getViewport?.({ scale: 1 });
        let layout = separateAbstract(extractPdfTextLayout(content?.items, { viewport }), content?.items || []);
        // Index the vertical bands once instead of scanning every glyph for every line.
        const bands = new Map();
        if (options.highlight && readMarks) for (const item of content?.items || []) {
          const y = Number(item.transform?.[5]), radius = Math.max(2, Number(item.height) * .5);
          if (!Number.isFinite(y) || !Number.isFinite(radius) || radius > 2048 || Math.abs(y)>1e7) continue;
          for (let b=Math.floor((y-radius)/16); b<=Math.floor((y+radius)/16); b++) {
            if (!bands.has(b)) bands.set(b,[]);
            bands.get(b).push(item);
          }
        }
        if (options.highlight && readMarks) layout.lines = layout.lines.map(line => {
          const sizes = (bands.get(Math.floor(line.y/16)) || []).filter(item => Math.abs(Number(item.transform?.[5]) - line.y) <= Math.max(2, Number(item.height) * .5)
            && Number(item.transform?.[4]) >= line.xMin - 2 && Number(item.transform?.[4]) <= line.xMax + 2)
            .map(item => Math.max(Math.abs(Number(item.height) || 0), Math.abs(Number(item.transform?.[3]) || 0))).filter(n => n > 0).sort((a,b) => a-b);
          const height = sizes[Math.floor(sizes.length / 2)];
          return height ? { ...line, highlightRect: [line.xMin, line.y - height * .2, line.xMax, line.y + height] } : line;
        });
        const items = content?.items || [];
        let bars, paper, rules;
        const needBars = options.mathSettings && options.mathSettings.academicMathMode !== 'skip'
          && options.mathSettings.mathReadingLanguage !== 'skip' && items.some(i => /[\u{1d400}-\u{1d7ff}]/u.test(i.str));
        const needPaper = options.mathSettings && needsGraphics(layout);
        if (readMarks && pdfPageBounds(viewport) && pdfjsLib.OPS && page.getOperatorList
          && (needBars || needPaper || needsFootnoteRules(layout,viewport,pageNumber))) {
          try {
            const list = await page.getOperatorList();
            const evidence = pdfDrawingEvidence(list,pdfjsLib.OPS);
            rules = evidence.rules;
            if (needBars) bars = require('./pdf-speech/pdf-math-bars').pdfBarOffsets(items,list,pdfjsLib.OPS,evidence);
            if (needPaper) paper = paperChanges(layout,items,list,pdfjsLib.OPS,options.mathSettings,evidence);
          }
          catch { /* Drawing information is optional; the text layer is sufficient for formula filtering. */ }
        }
        const mathChanges = options.mathSettings ? pdfMathChanges(layout, items,
          options.mathSettings, pdfFontNames(page, items), encodingContext, bars) : [];
        if (options.includeOutline) layout = outlineLayout(layout, content?.items, content?.styles, viewport);
        if (readMarks) layout = markFootnotes(layout, items, viewport, pageNumber, rules);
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

    const observe = page => {
      for (const key of new Set(page.edgeCandidates.map(item=>item.key))) {
        if (seenEdges.has(key)) repeatedEdges.add(key);
        seenEdges.add(key);
      }
    };
    if (streaming) samples.forEach(observe);
    for (let pageNumber = startPageNumber; pageNumber <= endPageNumber; pageNumber += 1) {
      if (streaming && options.beforePage) await options.beforePage();
      if (typeof options.isCancelled === 'function' && options.isCancelled()) {
        return { pages: [], bookmarks: [] };
      }
      if (typeof options.onProgress === 'function') {
        options.onProgress({ pageNumber, totalPages });
      }

      const page = await readLayout(pageNumber);
      textLength += page.text.length;
      if (textLength > PDF_MAX_TEXT_CHARS) {
        throw new Error(t('This PDF contains more than 5,000,000 extractable characters. Split it before reading.', '此 PDF 可提取字符超过 5,000,000 个，请先拆分后再朗读。'));
      }
      pages.push(page);
      if (streaming) {
        if (options.isCancelled?.()) return { pages:[], bookmarks:[] };
        readable ||= !!page.text.trim();
        observe(page);
        const last = pageNumber === endPageNumber;
        // A cover plus two odd/even pairs establish both running headers.
        const initial = options.skipHeaders !== false && pageNumber-startPageNumber < 5;
        if (pages.length >= (initial ? 5 : 3) || last) {
          const batch = pages.splice(0);
          await options.onBatch(options.skipHeaders === false ? batch : batch.map(p=>filterPageHeaders(p,repeatedEdges)),last);
          // Keep long parsing bursts interruptible without a timer per batch.
          if (!last && Date.now()-lastYield>=16) {
            if (typeof globalThis.scheduler?.yield==='function') await globalThis.scheduler.yield();
            else await new Promise(resolve=>setTimeout(resolve,0));
            lastYield=Date.now();
          }
        }
      }
      // Let mobile close/cancel gestures run even with already-resolved PDF.js pages.
      if (options.includeOutline) await new Promise((resolve) => setTimeout(resolve, 0));
    }

    if (streaming) {
      if (!readable) throw new Error(t('No extractable text was found. Try OCR. / 未提取到正文，请尝试 OCR。', '未提取到正文，请尝试 OCR。'));
      return { streamed:true, pages:[], bookmarks:[] };
    }
    if (!pages.some((page) => page.text.trim())) {
      throw new Error(t('No extractable text was found. This PDF may be scanned or image-only; run OCR first.', '未提取到可朗读文本。此 PDF 可能是扫描件或纯图片，请先运行 OCR。'));
    }
    if (options.isCancelled?.()) return { pages: [], bookmarks: [] };
    const repeated = recurringEdges([...samples, ...pages]);
    const bookmarks = options.includeOutline ? await resolvePdfBookmarks(document, options.isCancelled) : [];
    const filtered=options.skipHeaders === false ? pages : pages.map(page=>filterPageHeaders(page,repeated));
    if (options.strictRange) filtered.forEach((page,i)=>{
      const kept=new Set(page.layout.lines);
      page.skippedEdges=pages[i].layout.lines.filter(line=>!kept.has(line));
    });
    return { pages:filtered, bookmarks };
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
