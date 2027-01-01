const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeSettings } = require('../src/config');
const { sanitizeAcademicTextForSpeech: clean } = require('../src/speech-text');
const { splitTextForSpeechChunks } = require('../src/sentence-chunker');
const { markdownBlocks, mapSpeechBlocks, markdownHighlightSource, pdfHighlightBlocks } = require('../src/highlight-source');
const { ReadingHighlights } = require('../src/reading-highlights');

test('line-start inline code does not merge later headings or paragraphs', () => {
  const text = '```sample```\n\nFirst.\n\n# Second\nLast.';
  assert.deepEqual(markdownBlocks(text).map(b => b.text.trim()), ['```sample```','First.','# Second','Last.']);
  assert.equal(markdownBlocks('~~~~js\n\n~~~\n\nContent\n~~~~\n\nNext').length,2);
});

test('highlighting is on by default and can be disabled without persisting source data', () => {
  assert.equal(normalizeSettings({}).readingHighlight, true);
  const settings = normalizeSettings({ readingHighlight: false, highlightSource: 'private' });
  assert.equal(settings.readingHighlight, false); assert.equal(settings.highlightSource, undefined);
});

test('mobile shadowing narrows unique literal cues but not ambiguous phrases',()=>{
  const text='One. Two. One.',file={path:'public.md'};
  const view={file,editor:{getValue:()=>text}};
  const p={settings:{readingHighlight:true},queue:{items:[{}],currentIndex:0,status:'playing'},
    practice:{sentences:true,unit:'Two.'},getSourceLeaf:()=>({view})};
  const h=new ReadingHighlights(p);
  h.session={kind:'markdown',file,path:file.path,text,ranges:[[{kind:'markdown',from:0,to:text.length}]]};
  assert.equal(h.current().targets[0].from,5);
  p.practice.unit='One.';
  assert.equal(h.current().targets[0].to,text.length);
  view.file={path:'other.md'};
  assert.equal(h.current(),null);
});

test('ordered source mapping distinguishes repeated paragraphs without changing speech chunks', () => {
  const raw = '# Public sample\n\nSame passage.\n\nA different passage.\n\nSame passage.';
  const chunks = ['Public sample', 'Same passage.', 'A different passage.', 'Same passage.'];
  const source = markdownHighlightSource(raw, chunks, clean, { sourceText: raw, sourceOffset: 0 });
  assert.equal(source.ranges[1][0].from, raw.indexOf('Same passage.'));
  assert.equal(source.ranges[3][0].from, raw.lastIndexOf('Same passage.'));
  assert.deepEqual(chunks, ['Public sample', 'Same passage.', 'A different passage.', 'Same passage.']);
});

test('ambiguous selections are hidden but an explicit editor offset identifies the correct occurrence', () => {
  const text = 'Same passage.\n\nSame passage.';
  assert.equal(markdownHighlightSource('Same passage.', ['Same passage.'], clean, { sourceText: text }), null);
  const source = markdownHighlightSource('Same passage.', ['Same passage.'], clean, { sourceText: text, sourceOffset: 15 });
  assert.equal(source.ranges[0][0].from, 15);
});

test('rendered selections preserve source markup and omit comments or complex formulas safely', () => {
  const raw = '# Note\n\n<!-- hidden\n\nmetadata -->\n\nRead **this passage** now.\n\n$$\n\\sum_{i=1}^{n} x_i\n$$\n\nLast passage.';
  const chunks = splitTextForSpeechChunks(clean(raw), [60]);
  const source = markdownHighlightSource(raw, chunks, clean, { sourceText: raw });
  assert.ok(source.ranges.flat().some(r => raw.slice(r.from, r.to).includes('this passage')));
  assert.ok(source.ranges.flat().every(r => !raw.slice(r.from, r.to).includes('metadata')));
  const selected = markdownHighlightSource('Read this passage now.', ['Read this passage now.'], clean, { sourceText: raw });
  assert.match(raw.slice(selected.ranges[0][0].from, selected.ranges[0][0].to), /\*\*this passage\*\*/);
  assert.equal(markdownBlocks(raw).filter(b => b.text.includes('metadata')).length, 1);
});

test('context-sensitive mismatches only resume at unique ordered blocks', () => {
  const blocks = ['Same', 'Same', 'Final'].map((speech, id) => ({ speech, target: { id } }));
  assert.deepEqual(mapSpeechBlocks(blocks, ['Formula. Same Final']), [[{ id: 2 }]]);
  assert.deepEqual(mapSpeechBlocks([{ speech: 'different', target: {} }], ['Actual']), [[]]);
});

test('PDF targets retain page coordinates across columns and pages, without marking omission-only lines', () => {
  const rect = [10, 20, 90, 30];
  const pages = [{ pageNumber: 1, layout: { lines: [{ text: 'First line.', highlightRect: rect }, { text: 'Formula.', highlightRect: rect }] } },
    { pageNumber: 2, layout: { lines: [{ text: 'Next line.', highlightRect: [100, 500, 180, 510] }] } }];
  const blocks = pdfHighlightBlocks(pages, x => x);
  assert.equal(blocks.filter(block => block.target).length, 2);
  const ranges = mapSpeechBlocks(blocks, ['First line. Formula. Next line.']);
  assert.deepEqual(ranges[0].map(r => r.page), [1, 2]);
  assert.deepEqual(ranges[0][0].rect, rect);
});

test('PDF speech pauses and coordinates survive repeated short source lines', () => {
  const r = [15,120,300,130];
  const lines = ['Begin here','x','Then read','x'].map((text,i)=>({text,xMin:15,y:150-i*12,highlightRect:r}));
  const page = {pageNumber:1,layout:{lines},mathChanges:[{source:'x',xMin:15,y:138,text:'. Formula.'}]};
  const blocks=pdfHighlightBlocks([page],x=>x);
  assert.equal(blocks.map(b=>b.speech).join(''),'Beginhere.Formula.Thenreadx');
  assert.equal(blocks[1].target,null);
  assert.deepEqual(blocks[3].target.rect,r);
});

test('paper highlights use only verified changes and preserve duplicate prose labels', () => {
  const lines=['Blue','Blue','Green'].map((text,i)=>({text,xMin:12,y:300-i*18,highlightRect:[12,20,40,40]}));
  const page={pageNumber:1,layout:{lines},text:'Blue\nBlue\nGreen',
    paper:new Map([[lines[0],{kind:'figure',text:''}],[lines[2],{kind:'figure',text:''}]])};
  const blocks=pdfHighlightBlocks([page],x=>x);
  assert.deepEqual(blocks.map(b=>b.speech),['Blue','Blue']);
});

test('PDF partial selection maps inside a line, real ranges move between identical words and pause on gaps',t=>{
  const {JSDOM}=require('jsdom');
  const win=new JSDOM('<main><div><div class="textLayer"><span>See go go now</span></div></div></main>').window;
  const root=win.document.querySelector('main'), page=root.firstChild;
  page.getBoundingClientRect=()=>({left:0,top:0,width:400,height:600});
  page.querySelector('span').getBoundingClientRect=()=>({left:30,top:60,width:150,height:14});
  win.Range.prototype.getClientRects=function(){return [{left:30+this.startOffset*10,top:60,width:(this.endOffset-this.startOffset)*10,height:14}];};
  const file={path:'public.pdf',extension:'pdf',stat:{mtime:3}};
  const view={file,contentEl:root,viewer:{child:{pdfViewer:{getPageView:()=>({div:page,viewport:{convertToViewportRectangle:r=>r}})}}}};
  const p={settings:{readingHighlight:true,highlightDetail:'dual'},queue:{items:[{text:'go go'}],currentIndex:0,status:'playing'},getSourceLeaf:()=>({view})};
  const c=new ReadingHighlights(p);t.after(()=>{c.dispose();win.close();});
  const ranges=mapSpeechBlocks([{speech:'Seegogonow',target:{page:1,kind:'pdf',rect:[30,60,180,74],literalLength:10}}],['go go']);
  c.begin(null,['go go'],{file,highlightRanges:ranges},clean);
  const sentence={start:0,end:5};
  c.showBoundary({word:{start:0,end:2},sentence});
  const word=root.querySelector('.cozycat-pdf-word');
  assert.ok(word);assert.equal(parseFloat(word.style.left),17.5);
  c.showBoundary({word:{start:3,end:5},sentence});
  assert.equal(parseFloat(word.style.left),25);
  c.endWord(true);assert.equal(root.querySelector('.cozycat-pdf-word'),null);
  assert.ok(root.querySelector('.cozycat-pdf-sentence'));
  view.file={path:'other.pdf'};c.update();
  assert.equal(root.querySelector('.cozycat-pdf-ink'),null);
});

test('PDF viewport supports point-only PDF.js versions, rotation and unsupported viewers',()=>{
  const {viewportRect}=require('../src/pdf-words');
  const rect=[10,20,30,40];
  assert.deepEqual(viewportRect({convertToViewportPoint:(x,y)=>[y,600-x]},rect),[20,590,40,570]);
  assert.deepEqual(viewportRect({convertToViewportRectangle:r=>r},rect),rect);
  assert.equal(viewportRect({},rect),null);
  assert.equal(viewportRect({convertToViewportPoint:()=>[NaN,0]},rect),null);
});

function controllerFixture() {
  const text = '# Example\n\nFirst passage.\n\nSecond passage.';
  const classes = () => { const values = new Set(); return { values, add: v => values.add(v), remove: v => values.delete(v) }; };
  const sections = markdownBlocks(text).map(block => ({ start: { offset: block.from }, end: { offset: block.to },
    el: { isConnected: true, classList: classes(), querySelector: () => null } }));
  const file = { path: 'public-example.md', extension: 'md', stat: { mtime: 1 } };
  const view = { file, getMode: () => 'preview', editor: { getValue: () => text }, previewMode: { renderer: { sections } }, contentEl: {} };
  const plugin = { settings: { readingHighlight: true }, getSourceLeaf: () => ({ view }), prepareText: clean,
    queue: { items: [{}, {}, {}], currentIndex: 1, status: 'playing' } };
  const controller = new ReadingHighlights(plugin);
  controller.begin(text, ['Example', 'First passage.', 'Second passage.'], { file, sourceText: text, sourceOffset: 0 }, clean);
  return { plugin, controller, sections, view, file };
}

test('native word events paint only verified Markdown, hold sentences between passes and clear on file switch', t => {
  const {JSDOM}=require('jsdom');
  const {controller:c,plugin:p,sections,view}=controllerFixture();
  const win=new JSDOM('<section>First <b>passage</b>.</section>').window;
  win.CSS.highlights=new Map();win.Highlight=class extends Set {};
  sections[1].el=win.document.querySelector('section');
  p.settings.highlightDetail='dual';p.queue.items[1].text='First passage.';
  const word=()=>[...(win.CSS.highlights.get('cozycat-word')||[])].map(String);
  const sentence={start:0,end:14};
  t.after(()=>c.dispose());
  c.showBoundary({sentence,word:{start:0,end:5}});
  assert.deepEqual(word(),['First']);assert.equal(win.CSS.highlights.size,2);
  c.showBoundary({sentence,word:{start:6,end:13}});
  assert.deepEqual(word(),['passage']);
  c.endWord(true);assert.deepEqual(word(),[]);assert.equal(win.CSS.highlights.size,1);
  p.settings.highlightDetail='word';c.showBoundary({sentence,word:{start:0,end:5}});
  assert.deepEqual(word(),['First']);assert.equal(win.CSS.highlights.size,1);
  view.file={path:'new.md'};c.update();assert.equal(win.CSS.highlights.size,0);
});

test('preview highlighting follows chunk changes, remains on pause, clears on stop and can be toggled', () => {
  const { controller: c, plugin: p, sections } = controllerFixture();
  const active = () => sections.map(s => s.el.classList.values.has('note-reader-mobile-speaking'));
  c.update(); assert.deepEqual(active(), [false, true, false]);
  p.queue.status = 'paused'; c.update(); assert.deepEqual(active(), [false, true, false]);
  p.queue.currentIndex = 2; c.update(); assert.deepEqual(active(), [false, false, true]);
  p.settings.readingHighlight = false; c.update(); assert.deepEqual(active(), [false, false, false]);
  p.settings.readingHighlight = true; c.update(); assert.deepEqual(active(), [false, false, true]);
  p.queue.status = 'complete'; c.update(); assert.deepEqual(active(), [false, false, false]);
  c.dispose(); assert.equal(c.session, null);
});

test('editing the note or switching files clears all old marks without affecting playback', () => {
  for (const change of [f => { f.view.editor.getValue = () => 'Changed'; }, f => { f.view.file = { path: 'elsewhere.md' }; }]) {
    const f = controllerFixture(); f.controller.update(); change(f); f.controller.update();
    assert.ok(f.sections.every(s => s.el.classList.values.size === 0));
    assert.equal(f.plugin.queue.status, 'playing');
  }
});

test('a Markdown autosave timestamp alone does not invalidate the unchanged source', () => {
  const f = controllerFixture(); f.controller.update(); f.file.stat.mtime++; f.controller.update();
  assert.ok(f.controller.current()); assert.ok(f.sections.some(s => s.el.classList.values.size > 0));
});

test('follow pauses for this source only, stays paused across redraws and resets on a new reading', () => {
  const f=controllerFixture(),calls=[];
  f.plugin.settings.readingFollow=true;
  f.view.previewMode.applyScroll=line=>calls.push(line);
  f.controller.update();assert.equal(calls.length,1);
  f.controller.session.followPaused=true;f.plugin.queue.currentIndex=2;f.controller.update();
  assert.equal(calls.length,1);
  f.controller.update(true);assert.equal(calls.length,1);
  f.controller.begin(f.view.editor.getValue(),['Example','First passage.','Second passage.'],
    {file:f.file,sourceText:f.view.editor.getValue(),sourceOffset:0},clean);
  f.controller.update();assert.equal(calls.length,2);assert.notEqual(f.controller.session.followPaused,true);
});

test('auto-follow can be enabled without painting a highlight',()=>{
  const f=controllerFixture(),calls=[];
  f.plugin.settings.readingFollow=true;f.plugin.settings.readingHighlight=false;
  f.view.previewMode.applyScroll=line=>calls.push(line);
  f.controller.update();assert.equal(calls.length,1);
  assert.ok(f.sections.every(s=>s.el.classList.values.size===0));
});

test('returning to a rebuilt Markdown file only restores marks for identical text and path', t => {
  const f = controllerFixture(); t.after(() => f.controller.dispose());
  f.plugin.settings.readingFollow = true;
  const calls = []; f.view.previewMode.applyScroll = line => calls.push(line);
  f.controller.update(); f.plugin.queue.status = 'paused';
  f.view.file = { ...f.file, path: 'other.md' }; f.controller.update();
  assert.equal(f.controller.marked.size, 0);
  f.view.file = { ...f.file, stat: { mtime: 20 } };
  f.controller.update(); assert.equal(f.controller.marked.size, 1);
  assert.deepEqual(calls, [2, 2]);
  f.view.file = { ...f.file }; f.view.editor.getValue = () => 'Edited';
  f.controller.update(); assert.equal(f.controller.marked.size, 0);
  assert.deepEqual(calls, [2, 2]);
});

test('following retries when the same view becomes measurable, not on every repaint', t => {
  const f = controllerFixture(); t.after(() => f.controller.dispose());
  f.plugin.settings.readingFollow = true;
  let height = 0;
  const calls = []; f.view.previewMode.applyScroll = line => calls.push(line);
  f.view.contentEl.getBoundingClientRect = () => ({ width: 300, height });
  f.controller.update(); assert.deepEqual(calls, []);
  height = 480;
  f.controller.update(true); f.controller.update(true);
  assert.deepEqual(calls, [2]);
  f.view.contentEl = {}; f.controller.update();
  assert.deepEqual(calls, [2, 2]);
  f.controller.session.followPaused = true; f.view.contentEl = {};
  f.controller.update(true); assert.deepEqual(calls, [2, 2]);
});

test('late PDF viewer attachment and replacement of a page retry the pending target only once', t => {
  const file = { path: 'example.pdf', stat: { mtime: 3 }, extension: 'pdf' };
  const view = { file, contentEl: {} }, calls = [];
  const plugin = { settings: { readingHighlight:false, readingFollow:true }, getSourceLeaf: () => ({view}),
    queue: { items: [{}], currentIndex: 0, status: 'paused' } };
  const c = new ReadingHighlights(plugin); t.after(() => c.dispose());
  c.begin(null, ['Test.'], { file, highlightRanges: [[{ kind:'pdf', page:3, rect:[4,100,10,130] }]] }, clean);
  c.update();
  let page = { div: { isConnected:true } };
  view.viewer = { child: { pdfViewer: { getPageView: () => page, scrollPageIntoView: o => calls.push(o.pageNumber) } } };
  c.update(true); c.update(true); assert.deepEqual(calls, [3]);
  page = { div: { isConnected:true } };
  c.update(true); assert.deepEqual(calls, [3,3]);
  file.stat.mtime++;
  c.update(true); assert.equal(c.current(true), null);
});

test('a late tab scroll restoration is corrected only when outside the viewport', t => {
  const f = controllerFixture(); t.after(() => f.controller.dispose());
  f.plugin.settings.readingFollow = true;
  const calls = []; f.view.previewMode.applyScroll = line => calls.push(line);
  f.view.contentEl.getBoundingClientRect = () => ({ top: 30, bottom: 700, width: 320, height: 670 });
  let top = 90;
  f.sections[1].el.getBoundingClientRect = () => ({ top, bottom: top + 30 });
  f.controller.update(); f.controller.update(true, true);
  assert.deepEqual(calls,[2]);
  top = 1100; f.controller.update(true);
  assert.deepEqual(calls,[2]);
  f.controller.update(true, true);
  assert.deepEqual(calls,[2,2]);
  f.controller.session.followPaused = true;
  f.controller.update(true, true);
  assert.deepEqual(calls,[2,2]);
});

test('delayed layout restore honours manual browsing and does not revive stopped sessions', async t => {
  const f = controllerFixture(); t.after(() => f.controller.dispose());
  f.plugin.settings.readingFollow = true;
  const calls = []; f.view.previewMode.applyScroll = line => calls.push(line);
  const wait = () => new Promise(resolve => setTimeout(resolve, 310));
  const original = f.view.editor.getValue;
  f.view.editor.getValue = () => '';
  f.controller.update(); f.controller.restoreView(); f.view.editor.getValue = original;
  await wait(); assert.deepEqual(calls, [2]); assert.equal(f.controller.marked.size, 1);
  f.controller.session.followPaused = true;
  f.controller.restoreView(); await wait(); assert.deepEqual(calls, [2]);
  f.controller.session.followPaused = false; f.controller.restoreView(); f.controller.dispose();
  await wait(); assert.deepEqual(calls, [2]); assert.equal(f.controller.marked.size, 0);
});

test('a new HTML renderer can reattach unchanged content, never a different page', t => {
  const { JSDOM } = require('jsdom');
  const page = value => {
    const dom = new JSDOM('<p>' + value + '</p>'); t.after(() => dom.window.close());
    dom.window.HTMLElement.prototype.getClientRects = () => [{}];
    return dom.window.document;
  };
  const file = { path: 'sample.html', extension:'html', stat:{mtime:1} };
  const frame = { contentDocument: page('Hello reading.') }, view = { file, mainView: { iframe: frame } };
  const plugin = { settings:{}, getSourceLeaf: () => ({view}), prepareText:clean, queue: { items:[{}], currentIndex:0, status:'paused' } };
  const c = new ReadingHighlights(plugin); t.after(() => c.dispose());
  c.begin('Hello reading.', ['Hello reading.'], { file }, clean); c.update();
  const old = frame.contentDocument;
  frame.contentDocument = page('Hello reading.'); c.update();
  assert.equal(old.querySelector('.note-reader-mobile-speaking'), null);
  assert.equal(frame.contentDocument.querySelector('.note-reader-mobile-speaking')?.textContent, 'Hello reading.');
  frame.contentDocument = page('Different content.'); c.update();
  assert.equal(c.marked.size, 0);
});

test('PDF overlays use the nested viewer viewport, ignore pointer events via CSS, and are removed on stop', () => {
  const document = { createElement: () => ({ style: {}, children: [], setAttribute() {}, append(child) { child.parent = this; this.children.push(child); }, remove() { this.parent.children = this.parent.children.filter(c => c !== this); }, get ownerDocument() { return document; } }) };
  const div = document.createElement(); div.isConnected = true;
  const rect = [10, 20, 80, 30]; let converted;
  const page = { div, viewport: { convertToViewportRectangle: value => { converted = value; return [20, 60, 160, 40]; } } };
  const file = { path: 'public.pdf', extension: 'pdf', stat: { mtime: 1 } };
  const view = { file, viewer: { child: { pdfViewer: { pdfViewer: { getPageView: n => n === 0 ? page : null } } } }, contentEl: {} };
  const plugin = { settings: {}, getSourceLeaf: () => ({view}), queue: { items: [{}], currentIndex: 0, status: 'playing' } };
  const controller = new ReadingHighlights(plugin);
  controller.begin(null, ['Public line.'], { file, highlightRanges: [[{ kind: 'pdf', page: 1, rect }]] }, value => value);
  controller.update(); assert.deepEqual(converted, rect); assert.equal(div.children.length, 1);
  assert.deepEqual(div.children[0].children[0].style, { left: '20px', top: '40px', width: '140px', height: '20px' });
  controller.update(); assert.equal(div.children.length, 1);
  controller.dispose(); assert.equal(div.children.length, 0);
});

test('PDF passage overlays use percentage coordinates when viewport dimensions are present', () => {
  const document = { createElement: () => ({ style: {}, children: [], setAttribute() {}, append(child) { child.parent = this; this.children.push(child); }, remove() { this.parent.children = this.parent.children.filter(c => c !== this); }, get ownerDocument() { return document; } }) };
  const div = document.createElement(); div.isConnected = true;
  const page = { div, viewport: { width: 400, height: 800, convertToViewportRectangle: () => [40, 200, 240, 160] } };
  const file = { path: 'scaled.pdf', extension: 'pdf', stat: { mtime: 1 } };
  const view = { file, viewer: { child: { pdfViewer: { getPageView: n => n === 0 ? page : null } } }, contentEl: {} };
  const plugin = { settings: {}, getSourceLeaf: () => ({ view }), queue: { items: [{}], currentIndex: 0, status: 'playing' } };
  const controller = new ReadingHighlights(plugin);
  controller.begin(null, ['Scaled line.'], { file, highlightRanges: [[{ kind: 'pdf', page: 1, rect: [1, 2, 3, 4] }]] }, value => value);
  controller.update();
  assert.deepEqual(div.children[0].children[0].style, { left: '10%', top: '20%', width: '50%', height: '5%' });
  controller.dispose();
});

test('a paused PDF retries missing text geometry only briefly and cancels on clear', t => {
  const { JSDOM } = require('jsdom');
  const { MobilePdfWords } = require('../src/pdf-words');
  const dom = new JSDOM('<main><div class="textLayer"><span>Sample</span></div><aside></aside></main>');
  t.after(() => dom.window.close());
  t.mock.timers.enable({apis:['setTimeout']});
  const page = dom.window.document.querySelector('main'), overlay = page.querySelector('aside');
  const rect = {left:0, top:0, width:60, height:20};
  page.getBoundingClientRect = page.querySelector('span').getBoundingClientRect = () => rect;
  let ready = false, calls = 0;
  dom.window.Range.prototype.getClientRects = () => { calls++; return ready ? [rect] : []; };
  const viewer = {getPageView:()=>({div:page, viewport:{convertToViewportRectangle:r=>r}})};
  const marks = new MobilePdfWords(viewer,[{page:1,rect:[0,0,60,20],start:0,literalLength:6}],'Sample');
  const draw = () => marks.draw({sentence:{start:0,end:6}},'sentence',[overlay]);
  draw(); ready = true; t.mock.timers.tick(80);
  assert.equal(marks.sentence.marks.length,1);
  marks.clear(); ready = false; draw(); marks.clear();
  const cleared = calls;
  t.mock.timers.tick(1000);
  assert.equal(calls,cleared);
  draw();
  for (let i=0;i<10;i++) t.mock.timers.tick(1000);
  assert.equal(calls-cleared,4);
  assert.equal(overlay.classList.contains('cozycat-pdf-muted'),false);
});

test('MobilePdfWords redraws detached sentence overlays and unmutes fallback if page detaches', t => {
  const { JSDOM } = require('jsdom');
  const { MobilePdfWords } = require('../src/pdf-words');
  const dom = new JSDOM('<main><div><div class="textLayer"><span>Hello world.</span></div></div></main>');
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const page = doc.querySelector('main > div');
  page.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 600 });
  page.querySelector('span').getBoundingClientRect = () => ({ left: 20, top: 40, width: 120, height: 14 });
  dom.window.Range.prototype.getClientRects = function () {
    return [{ left: 20 + this.startOffset * 10, top: 40, width: (this.endOffset - this.startOffset) * 10, height: 14 }];
  };
  const viewer = { getPageView: () => ({ div: page, viewport: { width: 400, height: 600, convertToViewportRectangle: r => r } }) };
  const overlay = doc.createElement('div');
  page.append(overlay);
  const targets = mapSpeechBlocks([{ speech: 'Helloworld.', target: { page: 1, kind: 'pdf', rect: [20, 40, 140, 54], literalLength: 11 } }], ['Hello world.'])[0];
  const words = new MobilePdfWords(viewer, targets, 'Hello world.');
  const cue = { sentence: { start: 0, end: 12 }, word: { start: 0, end: 5 } };
  const rects = dom.window.Range.prototype.getClientRects;
  dom.window.Range.prototype.getClientRects = () => [];
  words.draw(cue, 'dual', [overlay]);
  assert.equal(words.sentence.marks.length,0);
  assert.equal(overlay.classList.contains('cozycat-pdf-muted'),false);
  dom.window.Range.prototype.getClientRects = rects;
  words.draw(cue, 'dual', [overlay]);
  const initialSentence = page.querySelector('.cozycat-pdf-sentence');
  assert.ok(initialSentence?.isConnected);
  assert.equal(overlay.classList.contains('cozycat-pdf-muted'), true);

  // Detaching the sentence mark must redraw it on the next draw for the SAME sentence.
  initialSentence.remove();
  assert.equal(page.querySelector('.cozycat-pdf-sentence'), null);
  words.draw(cue, 'dual', [overlay]);
  const redrawn = page.querySelector('.cozycat-pdf-sentence');
  assert.ok(redrawn?.isConnected);
  assert.equal(overlay.classList.contains('cozycat-pdf-muted'), true);

  // Detaching the page itself clears sentence marks and unmutes the fallback overlay.
  page.remove();
  words.draw(cue, 'dual', [overlay]);
  assert.equal(words.sentence.marks.length, 0);
  assert.equal(overlay.classList.contains('cozycat-pdf-muted'), false);
});

test('Reading View repeated sentences inside one paragraph highlight both occurrences via knownStart', t => {
  const { JSDOM } = require('jsdom');
  const text = 'Repeat this. Repeat this.';
  const dom = new JSDOM(`<section>${text}</section>`);
  t.after(() => dom.window.close());
  const win = dom.window;
  win.CSS.highlights = new Map();
  win.Highlight = class extends Set {};
  const sectionEl = win.document.querySelector('section');
  const file = { path: 'repeat.md', extension: 'md', stat: { mtime: 1 } };
  const view = {
    file, getMode: () => 'preview', editor: { getValue: () => text }, contentEl: win.document.body,
    previewMode: { renderer: { sections: [{ start: { offset: 0 }, end: { offset: text.length }, el: sectionEl }] } },
  };
  const plugin = {
    settings: { readingHighlight: true, highlightDetail: 'dual', stripMarkdown: true },
    getSourceLeaf: () => ({ view }), prepareText: clean,
    queue: { items: [{ text }], currentIndex: 0, status: 'playing' },
  };
  const controller = new ReadingHighlights(plugin);
  t.after(() => controller.dispose());
  controller.begin(text, [text], { file, sourceText: text, sourceOffset: 0 }, clean);
  const ranges = name => [...(win.CSS.highlights.get(name) || [])].map(r => [r.startOffset, r.endOffset, String(r)]);

  controller.showBoundary({ sentence: { start: 0, end: 12 }, word: { start: 0, end: 6 } });
  assert.deepEqual(ranges('cozycat-sentence'), [[0, 12, 'Repeat this.']]);
  assert.deepEqual(ranges('cozycat-word'), [[0, 6, 'Repeat']]);

  controller.showBoundary({ sentence: { start: 13, end: 25 }, word: { start: 20, end: 24 } });
  assert.deepEqual(ranges('cozycat-sentence'), [[13, 25, 'Repeat this.']]);
  assert.deepEqual(ranges('cozycat-word'), [[20, 24, 'this']]);

  // The editor knows the exact selection even if the preview has two matches.
  for (const at of [0,13]) {
    const raw = text.slice(at,at+12);
    plugin.queue.items[0].text = raw;
    controller.begin(raw,[raw],{file,sourceText:text,sourceOffset:at},clean);
    controller.showBoundary({sentence:{start:0,end:12},word:{start:7,end:11}});
    assert.deepEqual(ranges('cozycat-word'),[[at+7,at+11,'this']]);
  }
  for (const stripMarkdown of [true,false]) {
    const raw = 'Repeat this. %% demo %% Repeat this.';
    const spoken = 'Repeat this. Repeat this.';
    plugin.settings.stripMarkdown=stripMarkdown;
    plugin.queue.items[0].text=spoken;
    view.editor.getValue=()=>raw;
    view.previewMode.renderer.sections[0].end.offset=raw.length;
    controller.begin(raw,[spoken],{file,sourceText:raw,sourceOffset:0},stripMarkdown?clean:s=>s.trim());
    controller.showBoundary({sentence:{start:13,end:25},word:{start:20,end:24}});
    assert.deepEqual(ranges('cozycat-word'),[[20,24,'this']]);
    assert.equal(controller.current().mark.from,raw.lastIndexOf('this'));
  }
});

test('highlight-source keeps ordered alignment with stripMarkdown:false, HR-first, BOM YAML, inline code/math, and partial comment selections', () => {
  const { maskMarkdownRange } = require('@laginae/note-reader-core/markdown-syntax');
  const rawClean = value => String(value || '').replace(/\r\n?/g, '\n').trim();

  // 1. stripMarkdown: false with YAML + %% + <!-- comments stays ordered for repeated paragraphs.
  const withHidden = '---\ntitle: Secret\n---\nSame line.\n\n%% hidden %%\n\n<!-- hidden -->\n\nSame line.';
  const chunks = splitTextForSpeechChunks(rawClean(maskMarkdownRange(withHidden, withHidden, 0, { preserveCode: true })), [15]);
  const src = markdownHighlightSource(withHidden, chunks, rawClean, { sourceText: withHidden, sourceOffset: 0, preserveCode: true });
  assert.equal(src.ranges[0][0].from, withHidden.indexOf('Same line.'));
  assert.equal(src.ranges.at(-1)[0].from, withHidden.lastIndexOf('Same line.'));

  // 2. Horizontal-rule-first note does NOT collapse into 1 frontmatter block.
  const hrFirst = '---\n\nPara 1.\n\nPara 2.';
  const hrBlocks = markdownBlocks(hrFirst);
  assert.equal(hrBlocks.length, 3);
  assert.equal(hrBlocks[1].text.trim(), 'Para 1.');
  assert.equal(hrBlocks[2].text.trim(), 'Para 2.');

  // 3. BOM + trailing whitespace + no blank line after closing --- flushes YAML cleanly.
  const bomYaml = '\uFEFF---  \r\nauthor: A\r\n---  \r\nFirst para.\r\n\r\nSecond para.';
  const yamlBlocks = markdownBlocks(bomYaml);
  assert.equal(yamlBlocks.length, 3);
  assert.match(yamlBlocks[0].text, /author: A/);
  assert.equal(yamlBlocks[1].text.trim(), 'First para.');

  // 4. Inline code (`<!--`, `%%`) and math ($50\%\%$, $x %% y$) never trigger comment swallowing.
  const codeAndMath = 'Code `<!--` and `%%` stay visible.\n\nMath $50\\%\\%$ and $x %% y$ stay visible.\n\nFinal para.';
  const cmBlocks = markdownBlocks(codeAndMath);
  assert.equal(cmBlocks.length, 3);
  assert.equal(cmBlocks[2].text, 'Final para.');

  // 5. Partial selection starting inside a comment maps cleanly to visible text only.
  const commentNote = 'Intro.\n\n%% secret\nhidden %% Visible end.';
  const partStart = commentNote.indexOf('hidden %%');
  const partRaw = commentNote.slice(partStart);
  const partChunks = [clean(maskMarkdownRange(partRaw, commentNote, partStart, { preserveCode: false }))];
  const partSource = markdownHighlightSource(partRaw, partChunks, clean, { sourceText: commentNote, sourceOffset: partStart, preserveCode: false });
  assert.equal(partSource.ranges[0][0].from, commentNote.indexOf('Visible end.'));
  assert.equal(commentNote.slice(partSource.ranges[0][0].from, partSource.ranges[0][0].to), 'Visible end.');

  // 6. Mid-block rendered selection narrows target range cleanly.
  const midDoc = 'Intro sentence. Read **second sentence** now.';
  const midSource = markdownHighlightSource('Read second sentence now.', ['Read second sentence now.'], clean, { sourceText: midDoc, preserveCode: false });
  assert.ok(midSource);
  assert.equal(midDoc.slice(midSource.ranges[0][0].from, midSource.ranges[0][0].to), 'Read **second sentence** now.');
});
