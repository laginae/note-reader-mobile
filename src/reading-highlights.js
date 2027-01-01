'use strict';

const { academicOptions } = require('@laginae/note-reader-core');
const { compact, mapSpeechBlocks, markdownHighlightSource } = require('./highlight-source');
const { extractHtmlTree, htmlReaderDocument, isHtmlFile } = require('./html-text');
const { locateReadingTarget, watchReadingBrowse, pdfViewer } = require('./reading-follow');
const { WordPaint } = require('@laginae/note-reader-core/word-paint');
const { alignSentence, compactSpan, wantsWords, sectionOffset } = require('@laginae/note-reader-core/word-sync');
const MARK = 'note-reader-mobile-speaking';
const OVERLAY = 'note-reader-mobile-pdf-highlight';

function htmlSource(doc, options, chunks, clean, expected) {
  if (!doc?.body) return null;
  const text = extractHtmlTree(doc.body, null, options).text;
  if (expected !== undefined && text !== expected) return null;
  const selector = 'p,h1,h2,h3,h4,h5,h6,li,pre,td,th,blockquote,div';
  const elements = [...doc.body.querySelectorAll(selector)]
    .filter(el => !el.closest('nav,footer,form,template,[hidden],[aria-hidden="true"]')
      && el.getClientRects().length && doc.defaultView.getComputedStyle(el).visibility === 'visible'
      && !el.querySelector(selector));
  const blocks = elements.map(element => ({ speech: compact(clean(extractHtmlTree(element, null, options).text)), target: { kind: 'html', element } }));
  return { kind: 'html', doc, text, options, chunks, clean, ranges: mapSpeechBlocks(blocks, chunks) };
}

class ReadingHighlights {
  constructor(plugin) { this.plugin = plugin; this.marked = new Set(); this.overlays = []; this.editors = new Set(); this.session = null; }
  begin(raw, chunks, context, clean) {
    this.dispose();
    const file = context.file;
    if (!file || context.settingsPreview) return;
    const view = this.plugin.getSourceLeaf()?.view;
    if (view?.file !== file) return;
    let source;
    if (context.highlightRanges) source = { kind: 'pdf', ranges: context.highlightRanges };
    else if (isHtmlFile(file)) {
      const doc = htmlReaderDocument(view), options = this.plugin.settings.stripMarkdown ? academicOptions(this.plugin.settings) : {};
      source = htmlSource(doc, options, chunks, clean);
    } else if (['md', 'markdown'].includes(String(file.extension).toLowerCase()) && typeof raw === 'string') {
      const text = context.sourceText ?? view.editor?.getValue?.();
      source = markdownHighlightSource(raw, chunks.map(c => typeof c === 'string' ? c : c.text), clean, {
        sourceText: text, sourceOffset: context.sourceOffset,
        ...(typeof this.plugin.settings.stripMarkdown === 'boolean' ? { preserveCode: !this.plugin.settings.stripMarkdown } : {}),
      });
      this.installEditor();
    }
    if (source) this.session = { ...source, file, path: file.path, mtime: file.stat?.mtime, size: file.stat?.size };
  }
  showBoundary(cue) {
    const p = this.plugin, s = this.session, index = p.queue.currentIndex;
    if (!s || !cue) { this.endWord(false); return; }
    if (s.kind === 'pdf') {
      this.sync = {index, sentence:cue.sentence, word:cue.word};
      this.update(); return;
    }
    if (this.sync?.index !== index || this.sync.sentence.start !== cue.sentence.start) {
      this.sync = null;
      const text = p.queue.items[index]?.text;
      for (const {block,relativeStart} of s.alignment?.[index] || []) {
        block.from = block.target.from;
        if (block.text == null) {
          block.text = s.text.slice(block.from,block.target.to);
          const masked = s.masked?.slice(block.from,block.target.to);
          if (masked && masked !== block.text) block.maskedText = masked;
        }
        const aligned = alignSentence(text,cue.sentence,block,relativeStart);
        if (aligned) {
          const span = compactSpan(text, cue.sentence);
          this.sync = { ...aligned, index, block, blockOffset: span ? span.start - relativeStart : undefined };
          break;
        }
      }
    }
    if (this.sync) this.sync.word = cue.word;
    this.update();
  }
  endWord(hold) {
    if (!this.sync) return;
    if (hold) this.sync.word = null;
    else this.sync = null;
    this.update();
  }
  current(includeUnmarked = false) {
    const p = this.plugin, s = this.session, view = p.getSourceLeaf()?.view;
    if (!s || (!includeUnmarked && p.settings.readingHighlight === false) || !p.queue.items.length || ['complete', 'error'].includes(p.queue.status)
      || (typeof document !== 'undefined' && document.hidden) || !view?.file || view.file.path !== s.path
      || (s.kind !== 'markdown' && (view.file.stat?.mtime !== s.mtime || view.file.stat?.size !== s.size
        || (view.file !== s.file && !Number.isFinite(s.mtime))))) return null;
    if (s.kind === 'markdown') {
      const doc = view.editor?.cm?.state?.doc;
      if (!doc || this.verifiedDoc !== doc) {
        if (view.editor?.getValue?.() !== s.text) return null;
        this.verifiedDoc = doc;
      }
    }
    if (s.kind === 'html') {
      const doc = htmlReaderDocument(view);
      if (!doc?.body) return null;
      if (doc !== s.doc) {
        const next = htmlSource(doc, s.options, s.chunks, s.clean, s.text);
        if (!next) return null;
        Object.assign(s, next, { invalid: false });
      }
      if (s.invalid) return null;
    }
    s.file = view.file;
    const targets=s.ranges[p.queue.currentIndex] || [];
    const detail = p.settings.highlightDetail;
    if (this.sync?.index === p.queue.currentIndex && detail && detail !== 'segment' && p.settings.readingHighlight !== false) {
      if (s.kind==='pdf') return {...s,view,targets,detail,pdfCue:this.sync};
      const sync = this.sync, word = wantsWords(detail) && sync.word;
      const mark = word && sync.wordRange(word);
      return { ...s, view, sync, word, mark, detail, targets:[{kind:'markdown', ...sync.range}], practiceOffset:sync.range.from };
    }
    const unit=p.practice?.sentences && p.practice.unit;
    if (unit && s.kind==='markdown' && targets.length===1 && typeof s.text==='string') {
      const first=targets[0];
      const block=s.text.slice(first.from,first.to);
      const at=block.indexOf(unit);
      if (at>=0 && block.indexOf(unit,at+1)<0) {
        const from=first.from+at;
        return {...s,view,targets:[{...first,from,to:from+unit.length}],practiceOffset:from};
      }
    }
    return { ...s, view, targets };
  }
  update(force = false, recheck = false) {
    try { this.draw(force, recheck); } catch { this.clear(); }
  }
  draw(force, recheck) {
    if (this.plugin.settings.readingHighlight === false || this.plugin.settings.highlightDetail === 'segment') this.sync = null;
    const data = this.current(this.plugin.settings.readingFollow === true);
    if (!data) {
      if (this.session?.kind === 'html' && htmlReaderDocument(this.plugin.getSourceLeaf()?.view) !== this.session.doc) {
        this.session.doc = null; this.session.ranges = [];
      }
      this.clear(); return;
    }
    const root = data.kind === 'html' ? data.doc.body : data.view.contentEl;
    const key = [this.plugin.queue.currentIndex, data.practiceOffset, data.detail, this.plugin.settings.readingHighlight, this.plugin.settings.readingFollow, data.view.getMode?.()].join(':');
    const changed = key !== this.key || data.view !== this.view || root !== this.root;
    if (!force && !changed) {
      this.pdfWords?.draw(data.pdfCue,data.detail,this.overlays);
      if (data.sync) { this.paint?.update(data.word); this.refreshEditors(); }
      return;
    }
    const previous = changed ? null : this.followAnchor;
    this.clear(); this.key = key; this.view = data.view; this.root = root;
    const target = data.targets[0];
    let rendered;
    const highlighting = this.plugin.settings.readingHighlight !== false;
    if (highlighting && data.kind === 'markdown') {
      if (data.view.getMode?.() === 'preview') {
        const sections = data.view.previewMode?.renderer?.sections || [];
        for (const section of sections) {
          const from = section.start?.offset, to = section.end?.offset;
          if (!section.el?.isConnected || !(to > from)) continue;
          const targets = data.targets.filter(target => target.from < to && target.to > from);
          if (!targets.length) continue;
          if (targets.includes(target)) rendered = section.el;
          if (data.sync) {
            this.paint ||= new WordPaint();
            let knownStart;
            const block = data.sync.block;
            if (block && Number.isInteger(data.sync.blockOffset) && block.target.from >= from && block.target.to <= to) {
              const renderedText = compact(section.el.textContent);
              if (renderedText === block.speech) {
                knownStart = data.sync.blockOffset;
              } else if (!section.el.querySelector('li')) {
                const masked = data.masked ?? data.text;
                const sectionText = masked.slice(from,to);
                const base = sectionOffset(sectionText,renderedText,block.target.from-from,block.speech);
                if (base !== undefined) knownStart = base + data.sync.blockOffset;
                else if (typeof this.plugin.prepareText === 'function' && compact(this.plugin.prepareText(sectionText)) === renderedText) {
                  const prefix = compact(this.plugin.prepareText(masked.slice(from, block.target.from)));
                  if (renderedText.startsWith(prefix + block.speech)) knownStart = prefix.length + data.sync.blockOffset;
                }
              }
            }
            if (this.paint.bind(section.el,data.sync.text,data.sync.sentence,data.detail,knownStart)) {
              this.paint.update(data.word);
              continue;
            }
          }
          // Do not tint a whole list when only one item is being read.
          if (section.el.querySelector('li')) {
            for (const target of targets) {
              const speech = compact(this.plugin.prepareText(data.text.slice(target.from, target.to)));
              const matches = [...section.el.querySelectorAll('li')].filter(li => !li.querySelector('li') && compact(this.plugin.prepareText(li.textContent)) === speech);
              if (matches.length === 1) this.mark(matches[0]);
            }
          } else this.mark(section.el);
        }
      }
      this.refreshEditors();
    } else if (data.kind === 'html') {
      if (extractHtmlTree(root, null, data.options).text !== data.text) { this.session.invalid = true; return; }
      if (highlighting) {
        const style = data.doc.createElement('style');
        style.textContent = `.${MARK}{background-color:rgba(232,182,53,.22)!important;box-shadow:inset 3px 0 rgba(184,137,20,.65)!important}`;
        data.doc.head?.append(style); this.htmlStyle = style;
        for (const target of data.targets) if (target.element.isConnected && root.contains(target.element)) this.mark(target.element);
      }
    } else if (highlighting) {
      const viewer = pdfViewer(data.view);
      const {MobilePdfWords,viewportRect}=require('./pdf-words');
      const groups = new Map();
      for (const target of data.targets) {
        const page = viewer?.getPageView?.(target.page - 1);
        if (!page?.div?.isConnected) continue;
        const rect = viewportRect(page.viewport,target.rect);
        if (!rect) continue;
        if (!groups.has(page)) groups.set(page, []);
        groups.get(page).push(rect);
      }
      for (const [page, rects] of groups) {
        const overlay = page.div.ownerDocument.createElement('div');
        overlay.className = OVERLAY; overlay.setAttribute('aria-hidden', 'true');
        const vw = page.viewport?.width, vh = page.viewport?.height;
        const scaled = Number.isFinite(vw) && vw > 0 && Number.isFinite(vh) && vh > 0;
        for (const rect of rects) {
          const mark = overlay.ownerDocument.createElement('div');
          const left = Math.min(rect[0], rect[2]), top = Math.min(rect[1], rect[3]);
          const width = Math.abs(rect[2] - rect[0]), height = Math.abs(rect[3] - rect[1]);
          if (scaled) {
            mark.style.left = `${(left / vw) * 100}%`; mark.style.top = `${(top / vh) * 100}%`;
            mark.style.width = `${(width / vw) * 100}%`; mark.style.height = `${(height / vh) * 100}%`;
          } else {
            mark.style.left = `${left}px`; mark.style.top = `${top}px`;
            mark.style.width = `${width}px`; mark.style.height = `${height}px`;
          }
          overlay.append(mark);
        }
        page.div.append(overlay); this.overlays.push(overlay);
      }
      if (data.pdfCue && viewer) {
        this.pdfWords=new MobilePdfWords(viewer,data.targets,this.plugin.queue.items[data.pdfCue.index].text);
        this.pdfWords.draw(data.pdfCue,data.detail,this.overlays);
      }
    }
    const win = root?.ownerDocument?.defaultView;
    this.unwatchBrowse = watchReadingBrowse(this, root, this.session);
    if (target && this.plugin.settings.readingFollow && !this.session.followPaused) {
      // Rebuild marks after DOM changes without repeatedly jumping to the same
      // passage. A remounted PDF page or editor has a new scroll destination.
      let anchor;
      if (target.kind === 'pdf') {
        anchor = pdfViewer(data.view)?.getPageView(target.page - 1)?.div || root;
        rendered = this.overlays[0]?.firstElementChild;
      } else if (target.kind === 'html') anchor = rendered = target.element;
      else if (data.view.getMode?.() === 'preview') anchor = rendered || data.view.previewMode?.renderer || root;
      else anchor = data.view.editor?.cm?.scrollDOM || root;
      const bounds = root?.getBoundingClientRect?.();
      if (root?.isConnected !== false && (!bounds || (bounds.width > 0 && bounds.height > 0))) {
        let keep = previous && previous === anchor;
        if (keep && recheck && bounds) {
          const rect = rendered?.getBoundingClientRect?.() || (target.kind === 'markdown' && data.view.getMode?.() !== 'preview'
            && data.view.editor?.cm?.coordsAtPos?.(target.from));
          keep = rect && rect.bottom > bounds.top && rect.top < bounds.bottom;
        }
        if (keep || locateReadingTarget(data)) this.followAnchor = anchor;
      }
    }
    if (root && win?.MutationObserver) {
      this.observer = new win.MutationObserver(records => {
        if (data.sync && data.view.getMode?.() !== 'preview' &&
            records.every(r => r.target.closest?.('.cm-content'))) return;
        const owned = node => node.nodeType === 1 && (node.classList.contains('cozycat-pdf-ink') || node.classList.contains(OVERLAY) || node.closest(`.${OVERLAY}`));
        if (this.overlays.every(el => el.isConnected)
          && records.every(record => record.type === 'childList' && [...record.addedNodes, ...record.removedNodes].every(owned))) return;
        this.schedule();
      });
      this.observer.observe(root, { childList: true, characterData: true, subtree: true });
      if (win.ResizeObserver) {
        let width = root.clientWidth, height = root.clientHeight;
        this.resize = new win.ResizeObserver(() => {
          if (root.clientWidth === width && root.clientHeight === height) return;
          width = root.clientWidth; height = root.clientHeight; this.schedule();
        });
        this.resize.observe(root);
      }
    }
  }
  schedule() {
    if (this.pending) return;
    this.pending = setTimeout(() => { this.pending = null; this.update(true); }, 80);
  }
  restoreView() {
    clearTimeout(this.restoreTimer);
    const session = this.session;
    if (!session || (typeof document !== 'undefined' && document.hidden)) return;
    this.restoreTimer = setTimeout(() => {
      this.restoreTimer = null;
      if (this.session === session) this.update(true, true);
    }, 160);
  }
  mark(element) { element.classList.add(MARK); this.marked.add(element); }
  clear() {
    this.pdfWords?.clear(); this.pdfWords=null;
    this.paint?.clear();
    this.unwatchBrowse?.(); this.unwatchBrowse = null;
    this.observer?.disconnect(); this.observer = null; this.resize?.disconnect(); this.resize = null;
    if (this.pending) clearTimeout(this.pending); this.pending = null;
    for (const element of this.marked) element.classList.remove(MARK);
    this.marked.clear();
    for (const overlay of this.overlays) overlay.remove(); this.overlays = [];
    this.htmlStyle?.remove(); this.htmlStyle = null;
    this.key = null; this.view = null; this.root = null; this.followAnchor = null;
    this.refreshEditors();
  }
  dispose() { clearTimeout(this.restoreTimer); this.restoreTimer = null; this.session = this.verifiedDoc = this.sync = null; this.clear(); }
  refreshEditors() { for (const editor of this.editors) editor.refresh(); }
  installEditor() {
    if (this.editorInstalled || !this.plugin.registerEditorExtension) return;
    this.editorInstalled = true;
    const { StateEffect } = require('@codemirror/state');
    const { Decoration, ViewPlugin } = require('@codemirror/view');
    const { editorInfoField } = require('obsidian');
    const controller = this, effect = StateEffect.define();
    this.plugin.registerEditorExtension(ViewPlugin.fromClass(class {
      constructor(view) { this.view = view; this.decorations = Decoration.none; controller.editors.add(this); this.rebuild(); }
      ranges() {
        const data = controller.current(), info = this.view.state.field(editorInfoField, false);
        if (data?.kind !== 'markdown' || info?.file?.path !== data.file.path) return [];
        if (this.doc !== this.view.state.doc) {
          this.doc = this.view.state.doc; this.text = this.doc.toString();
        }
        if (this.text !== data.text) return [];
        if (!data.sync) return data.targets;
        const marks = data.mark && data.detail === 'word' ? [] :
          data.sync.ranges.map(r => ({...r, cls:'note-reader-mobile-sentence'}));
        if (data.mark) marks.push({...data.mark, cls:'note-reader-mobile-word'});
        return marks;
      }
      rebuild() {
        const ranges = this.ranges(); this.key = JSON.stringify(ranges);
        this.decorations = Decoration.set(ranges.filter(r => r.to > r.from).map(r => Decoration.mark({ class: r.cls || MARK }).range(r.from, r.to)), true);
      }
      update(update) { if (update.docChanged || update.transactions.some(t => t.effects.some(e => e.is(effect)))) this.rebuild(); }
      refresh() { if (JSON.stringify(this.ranges()) !== this.key) this.view.dispatch({ effects: effect.of(null) }); }
      destroy() { controller.editors.delete(this); }
    }, { decorations: value => value.decorations }));
  }
}

module.exports = { ReadingHighlights };
