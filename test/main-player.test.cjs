const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const { normalizeSettings } = require('../src/config');
const { getOpenRouterPricing } = require('../src/openrouter-pricing');
const { createPlaybackQueueState } = require('@laginae/note-reader-core');
const { grantByokConsent, normalizeByokProfile } = require('../src/byok');

class Element {
  constructor(tag = 'div', options = {}) { this.tagName = tag.toUpperCase(); this.textContent = options.text || ''; this.className = options.cls || ''; this.children = []; this.events = {}; this.attrs = {}; }
  createEl(tag, options) { const el = new Element(tag, options); el.parentElement = this; this.children.push(el); return el; }
  insertBefore(el, before) {
    if (el === before) return el;
    if (el.parentElement) el.parentElement.children = el.parentElement.children.filter((child) => child !== el);
    const index = this.children.indexOf(before);
    this.children.splice(index < 0 ? this.children.length : index, 0, el);
    el.parentElement = this;
    return el;
  }
  get isConnected() { return !this.removed; }
  remove() { this.removed = true; if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((el) => el !== this); }
  contains(node) { return this.all().includes(node); }
  createDiv(options) { return this.createEl('div', options); }
  createSpan(options) { return this.createEl('span', options); }
  get firstElementChild() { return this.children[0]; }
  empty() { this.children = []; }
  addClass(name) { this.className += ` ${name}`; }
  removeClass(name) { this.className = this.className.split(' ').filter((item) => item !== name).join(' '); }
  toggleClass() {}
  setAttr(name, value) { this.attrs[name] = value; }
  setAttribute(name, value) { this.attrs[name] = value; }
  addEventListener(name, callback) { this.events[name] = callback; }
  all() { return [this, ...this.children.flatMap((el) => el.all())]; }
}
class Control {
  constructor() { this.options = {}; this.inputEl = new Element('textarea'); }
  setValue(value) { this.value = value; return this; }
  setDisabled(value) { this.disabled = value; return this; }
  onChange(callback) { this.change = callback; return this; }
  onClick(callback) { this.click = callback; return this; }
  addOption(key, value) { this.options[key] = value; return this; }
  addOptions(options) { Object.assign(this.options, options); return this; }
  setLimits() { return this; }
  setDynamicTooltip() { return this; }
  setPlaceholder() { return this; }
  setButtonText(text) { this.text = text; return this; }
  setWarning() { this.warning = true; return this; }
  setIcon() { return this; }
  setTooltip() { return this; }
}
class Setting {
  constructor(container) {
    const tab = container.className === 'note-reader-mobile-settings-panel' ? container.parentElement : container;
    tab.rows ||= []; tab.rows.push(this); this.settingEl = container.createDiv(); this.controlEl = this.settingEl.createDiv();
    this.descEl = this.settingEl.createDiv();
  }
  setName(value) { this.name = value; return this; }
  setDesc(value) { this.desc = value; return this; }
  control(callback) { this.input = new Control(); this.inputs ||= []; this.inputs.push(this.input); callback(this.input); return this; }
  addText(callback) { return this.control(callback); }
  addTextArea(callback) { return this.control(callback); }
  addSlider(callback) { return this.control(callback); }
  addDropdown(callback) { return this.control(callback); }
  addToggle(callback) { return this.control(callback); }
  addButton(callback) { return this.control(callback); }
  addExtraButton(callback) { this.extra = new Control(); callback(this.extra); return this; }
  addComponent(callback) { this.input = callback({}); return this; }
}
let synthesize = async () => ({ arrayBuffer: new ArrayBuffer(8), mimeType: 'audio/mpeg' });
let pdfLoader = async () => ({});
const originalLoad = Module._load;
let loaded;
let actualServices;
const controlNotices = [];
try {
  Module._load = function(request, parent, isMain) {
    if (request === 'obsidian') return { Plugin: class {}, ItemView: class {}, MarkdownView: class {}, Notice: class {
      constructor(message) { this.message = message; controlNotices.push(this); }
      setMessage(message) { this.message = message; }
      hide() { this.hidden = true; }
    },
      Modal: class { constructor(app) { this.app = app; this.contentEl = new Element(); this.modalEl = new Element(); } open() { this.onOpen(); } close() { this.onClose(); } },
      loadPdfJs: (...args) => pdfLoader(...args),
      PluginSettingTab: class { constructor(app) { this.app = app; this.containerEl = new Element(); } },
      Setting, SecretComponent: Control, setIcon: (element, icon) => { element.icon = icon; } };
    if (request === './speech-services') return { synthesizeOnlineChunk: (...args) => synthesize(...args), onlineConfiguration: settings => actualServices.onlineConfiguration(settings) };
    return originalLoad.call(this, request, parent, isMain);
  };
  loaded = require('../src/main');
  actualServices = require('../src/speech-services');
} finally { Module._load = originalLoad; }

function fixture(overrides = {}) {
  const plugin = new loaded.default();
  plugin.settings = normalizeSettings(overrides);
  plugin.queue = createPlaybackQueueState([{ id: 'one', text: 'First paragraph.' }, { id: 'two', text: 'Second paragraph.' }]);
  plugin.sessionId = 1; plugin.runId = 1; plugin.pauseRequested = false; plugin.resumeWaiters = [];
  plugin.sourceLabel = ''; plugin.statusDetail = ''; plugin.phaseOverride = '';
  plugin.app = { secretStorage: {}, vault: {}, workspace: { getLeavesOfType: () => [] } };
  plugin.saved = [];
  plugin.saveData = async (value) => plugin.saved.push(value);
  plugin.lastSpeechConfiguration = plugin.speechConfigurationKey();
  return plugin;
}

test('system word boundaries carry practice offsets without re-rendering the toolbar for each event', async t=>{
  const saved=[global.window,global.SpeechSynthesisUtterance];
  t.after(()=>{[global.window,global.SpeechSynthesisUtterance]=saved;});
  let utterance;
  global.window={speechSynthesis:{speak:u=>{utterance=u;},getVoices:()=>[]}};
  global.SpeechSynthesisUtterance=class {};
  const p=fixture({speechEngine:'system',highlightDetail:'dual'});
  let renders=0;
  const events=[];
  p.renderViews=()=>renders++;
  p.readingHighlights={session:{kind:'markdown'},showBoundary:cue=>events.push(cue)};
  const pending=p.playSystemChunk('Read now.',5,14);
  await new Promise(r=>setImmediate(r));
  const event={name:'word',charIndex:0,charLength:4};
  utterance.onboundary({...event,name:'sentence'});
  utterance.onboundary(event);
  utterance.onboundary({...event,charIndex:5,charLength:3});
  p.pauseRequested=true;utterance.onboundary(event);
  assert.deepEqual(events.map(e=>e.word.start),[5,10]);
  assert.equal(renders,1);
  utterance.onend();assert.equal(await pending,'ended');
  p.pauseRequested=false;utterance.onboundary(event);assert.equal(events.length,2);
});

test('reading menu and floating icon preferences do not interrupt playback', async () => {
  const plugin=fixture(); let stops=0; plugin.stopReading=()=>{stops++;};
  plugin.settings.readingContextMenu=false;
  plugin.settings.readingFloatingToolbar=true;
  plugin.settings.readingFloatingAction='from-selection';
  plugin.settings.persistentAudioCache=true;
  plugin.settings.backgroundAudio=true;
  plugin.settings.readingHighlight=false;
  plugin.settings.highlightDetail='dual';
  plugin.settings.readingFollow=true;
  plugin.settings.ocrEnabled=true;
  plugin.settings.miniOutlineMode='off';
  plugin.settings.miniOutlineSide='left';
  plugin.settings.miniOutlineHover=true;
  plugin.settings.miniOutlineDepth=6;
  plugin.settings.miniOutlineTransparent=true;
  plugin.settings.miniOutlineDoubleClick=true;
  plugin.settings.miniOutlineWidth=420;
  plugin.settings.miniOutlineTitleLines=1;
  plugin.settings.miniOutlineStartup=true;
  plugin.settings.miniOutlinePlaybackDisplay='session';
  plugin.settings.miniOutlineCollapsedStyle='rail';
  plugin.settings.floatingPauseButton=true;
  plugin.settings.floatingButtonStyle='cat-animated';
  plugin.settings.floatingStopButton=false;
  plugin.settings.floatingSpeedButtons=true;
  plugin.settings.floatingRightClickVolume=true;
  plugin.settings.floatingExtra1='practice';
  plugin.settings.practicePreset='3:match';
  await plugin.saveSettings();
  assert.equal(stops,0);
  assert.equal(plugin.saved.at(-1).readingFloatingAction,'from-selection');
});

test('playback settings put shortcuts before the compact outline group without resetting saved preferences', () => {
  const plugin=fixture({miniOutlineTitleLines:4,miniOutlineSide:'left',miniOutlineTransparent:true});
  const tab=new loaded.__test.NoteReaderMobileSettingTab(plugin.app,plugin); tab.activeTab='playback'; tab.display();
  const elements=tab.containerEl.all(), headings=elements.filter(el=>el.tagName==='H3');
  assert.deepEqual(headings.slice(0,2).map(el=>el.textContent),['Reading shortcuts','Mini outline']);
  const advanced=elements.find(el=>el.className==='cozy-mini-settings-advanced');
  const rows=elements.flatMap(el=>el.rows||[]), lines=rows.find(row=>row.name==='Heading display lines');
  assert.ok(advanced); assert.notEqual(advanced.open,true); assert.equal(advanced.contains(lines.settingEl),false);
  assert.equal(lines.input.value,'4'); assert.equal(plugin.settings.miniOutlineSide,'left'); assert.equal(plugin.settings.miniOutlineTransparent,true);
  for (const name of ['Collapsed appearance','Playback button visibility','Outline side','Default expanded levels','Transparent background','Double-click heading to read','Open outline icon on hover']) assert.ok(advanced.contains(rows.find(row=>row.name===name).settingEl),name);
});

function sourceFixture(plugin, extension = 'md') {
  const containerEl = new Element();
  containerEl.createDiv({ cls: 'view-header' });
  const contentEl = containerEl.createDiv();
  const file = { path: `public-example.${extension}`, extension, stat: { mtime: 1 } };
  const leaf = { view: { file, containerEl, contentEl, getViewType: () => extension === 'pdf' ? 'pdf' : 'markdown' } };
  plugin.app.workspace.activeLeaf = leaf;
  plugin.app.workspace.revealLeaf = async (value) => { plugin.app.workspace.activeLeaf = value; };
  return leaf;
}

test('compact controls distinguish disabled and paused follow, and keep other files out of scope', async () => {
  const plugin=fixture({settingsLanguage:'chinese',readingFollow:true, speed:1.75});
  const leaf=sourceFixture(plugin);
  const calls=[];
  const session={file:leaf.view.file,followPaused:true};
  plugin.readingHighlights={ session,update:(...args)=>calls.push(args) };
  plugin.showToolbar();
  const dock=plugin.dock;
  assert.equal(dock.scope.hidden,true);
  assert.equal(dock.follow.firstElementChild.icon,'circle-pause');
  assert.match(dock.follow.attrs['aria-label'],/已暂停/);
  assert.equal(dock.speed.value,'1.75');
  await plugin.toggleReadingFollow();
  assert.equal(plugin.saved.length,0);
  assert.equal(session.followPaused,false);assert.deepEqual(calls.at(-1),[true,true]);
  assert.equal(dock.follow.attrs['aria-pressed'],'true');
  await plugin.toggleReadingFollow();
  assert.equal(plugin.saved.length,1);assert.equal(plugin.settings.readingFollow,false);
  assert.equal(dock.follow.attrs['aria-pressed'],'false');
  assert.equal(dock.follow.firstElementChild.icon,'move-vertical');
  sourceFixture(plugin); plugin.syncToolbar();
  assert.equal(plugin.dock.follow.hidden,true);
  await plugin.toggleReadingFollow();
  assert.equal(plugin.saved.length,1);
});

test('expanded controls reuse focused elements and show non-preset speed without rounding', async () => {
  const plugin=fixture({speed:1.15});
  sourceFixture(plugin);
  const panel=new Element();
  plugin.renderView(panel);
  const refs=plugin.playerViews.get(panel);
  assert.deepEqual(refs.speedButtons.map(([n])=>n),[1,1.25,1.5,1.75,2]);
  assert.equal(refs.transport.children[2],refs.pause);
  assert.equal(refs.actions.open,false);
  const menu=panel.all().find(n=>n.className==='cozy-speed-menu');
  const select=menu.children.find(n=>n.tagName==='SELECT');
  assert.equal(select.value,'1.15');
  refs.actions.open=true;
  plugin.settings.speed=1.75;plugin.renderView(panel);
  assert.equal(select.value,'1.75');
  assert.equal(refs.actions.open,true);assert.equal(refs.speedButtons[3][1].attrs['aria-pressed'],'true');
  plugin.settings.volume=0;plugin.renderView(panel);
  assert.equal(refs.volumeIcon.icon,'volume-x');
});

test('ending playback leaves the scope usable without hiding a mobile error', () => {
  const plugin=fixture(); sourceFixture(plugin); plugin.showToolbar();
  plugin.fail(new Error('Public test failure'));
  const bar=plugin.dock;
  assert.equal(bar.scope.hidden,false);
  assert.equal(bar.scope.disabled,false);
  assert.equal(bar.outcome.textContent,'Public test failure');
  assert.equal(bar.outcome.hidden,false);
  plugin.stopReading({quiet:true});
  assert.equal(bar.outcome.hidden,true);
});

test('engine summary respects the mobile credential and permission names without exposing either',()=>{
  const plugin=fixture({settingsLanguage:'chinese',speechEngine:'openrouter',openRouterConsent:true,openRouterSecretName:'preview-reference'});
  const tab=new loaded.__test.NoteReaderMobileSettingTab(plugin.app,plugin);
  plugin.app.secretStorage.getSecret=()=>assert.fail('UI should not read credentials');
  tab.display();
  const state=tab.containerEl.all().find(e=>e.className==='cozy-engine-state');
  assert.equal(state.textContent,'配置已填');
  plugin.settings.openRouterConsent=false;tab.refreshOverview();assert.equal(state.textContent,'待授权');
  assert.ok(!tab.containerEl.all().some(e=>e.textContent.includes('preview-reference')));
  assert.equal(plugin.saved.length,0);
});

test('paused mobile navigation stays silent until resume and only then starts the chosen chunk', async () => {
  const p=fixture({speechEngine:'mimo',onlinePrefetch:true}),plays=[];
  p.resetPreparation();
  p.playOnlineParts=async text=>{plays.push(text);return 'cancelled';};
  p.pauseReading();p.moveChunk(1);p.moveChunk(-1);p.moveChunk(1);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(p.pauseRequested,true);assert.equal(p.preparationPool.paused,true);
  assert.equal(p.queue.currentIndex,1);assert.deepEqual(plays,[]);
  p.resumeReading();await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(plays,['Second paragraph.']); p.stopReading({quiet:true});
});

test('mobile time-weighted seek waits silently, then starts the right part at its fractional time', async t=>{
  const p=fixture({speechEngine:'mimo',onlinePrefetch:false}),calls=[];
  const original=global.Audio;t.after(()=>{global.Audio=original});
  global.Audio=class {
    constructor(){this.duration=70;this.readyState=1;this.paused=true;this.currentTime=0;}
    play(){this.paused=false;this.onplaying?.();return Promise.resolve()}
    pause(){this.paused=true} load(){} removeAttribute(){}
  };
  p.prepareOnlineAudio=async part=>{calls.push(part.text);return {arrayBuffer:new ArrayBuffer(8),mimeType:'audio/mpeg'}};
  p.queue=createPlaybackQueueState(['One.','Two.','Three.']);
  p.resetPreparation();p.pauseReading();
  const s=p.sessionTimeline();s.audioDurations={0:10,1:20,2:70};
  p.seekOverall(.5);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(p.queue.currentIndex,2);assert.ok(p.pauseRequested);assert.equal(calls.length,0);
  p.resumeReading();await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,['Three.']);assert.equal(p.activeAudio.currentTime,20);
  p.pauseReading();assert.ok(p.replayPart());assert.equal(p.activeAudio.currentTime,0);assert.ok(p.pauseRequested);
  p.stopReading({quiet:true});
});

test('speech terms are applied once per request without changing queue text or exceeding limits', async () => {
  const plugin = fixture({ speechEngine:'mimo', speechTermsEnabled:true, speechTerms:'AI = artificial intelligence' });
  const source = ('AI control. ').repeat(30);
  plugin.queue = createPlaybackQueueState([{id:'one', text:source}]);
  const sent = [];
  plugin.playOnlineChunk = async text => { sent.push(text); return 'ended'; };
  await plugin.playOnlineParts(source, plugin.sessionId, plugin.runId);
  assert.ok(sent.every(text => text.length <= 200));
  assert.equal(sent.join(''), source.replaceAll('AI', 'artificial intelligence'));
  assert.equal(plugin.queue.items[0].text, source);
  plugin.openAudioExport();
  assert.deepEqual(plugin.exportModal.texts, sent);
  plugin.exportModal.close();
  assert.deepEqual(plugin.exportModal, null);
});

test('ElevenLabs advanced options hide for unsupported models without discarding preferences', async () => {
  const plugin = fixture({ speechEngine:'openrouter', openRouterModel:'elevenlabs/eleven-v4', openRouterContext:true });
  const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
  tab.display();
  assert.ok(tab.containerEl.all().some(el => el.textContent === 'ElevenLabs advanced options'));
  plugin.settings.openRouterModel = 'hexgrad/kokoro-82m'; tab.display();
  assert.ok(!tab.containerEl.all().some(el => el.textContent === 'ElevenLabs advanced options'));
  assert.equal(plugin.settings.openRouterContext, true);
  tab.activeTab = 'academic'; tab.display();
  const row = tab.containerEl.all().flatMap(el => el.rows || []).find(row => row.name === 'Term rules');
  await row.input.change('AI = artificial intelligence');
  assert.equal(plugin.settings.speechTerms, 'AI = artificial intelligence');
  await row.input.change('invalid');
  assert.equal(plugin.settings.speechTerms, 'AI = artificial intelligence');
  assert.equal(row.input.inputEl.attrs['aria-invalid'], 'true');
});

test('external pricing and feedback links do not mistake noopener null for a failure', t => {
  const original = global.window, count = controlNotices.length;
  t.after(() => {
    if (original === undefined) delete global.window; else global.window = original;
    controlNotices.length = count;
  });
  const plugin = fixture({ speechEngine: 'openrouter', settingsLanguage: 'english' });
  const price = getOpenRouterPricing(plugin.settings.openRouterModel, 'english');
  for (const [page, name, url] of [
    ['engine', price.name, price.url],
    ['privacy', loaded.__test.UI.english.feedback, loaded.__test.GITHUB_ISSUES_URL],
  ]) {
    const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
    tab.activeTab = page;
    tab.display();
    const button = tab.containerEl.rows.find(row => row.name === name).input;
    const calls = [];
    global.window = { open: (...args) => { calls.push(args); return null; } };
    const before = controlNotices.length;
    button.click();
    assert.deepEqual(calls, [[url, '_blank', 'noopener,noreferrer']]);
    assert.equal(controlNotices.length, before);
    for (const open of [undefined, () => false, () => { throw Error('Refused'); }]) {
      global.window.open = open;
      const previous = controlNotices.length;
      button.click();
      assert.equal(controlNotices.length, previous + 1);
      assert.equal(controlNotices.at(-1).message, url);
    }
  }
});

test('OpenRouter settings show model-specific bilingual price references only for that engine', async () => {
  for (const language of ['english', 'chinese']) {
    const plugin = fixture({speechEngine:'openrouter', settingsLanguage:language, openRouterModel:'elevenlabs/eleven-v4'});
    const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
    tab.display();
    const priceRow = () => tab.containerEl.rows.find(row => tab.containerEl.all().includes(row.settingEl)
      && row.name === getOpenRouterPricing('', language).name);
    assert.equal(priceRow().desc, getOpenRouterPricing(plugin.settings.openRouterModel, language).description);
    const modelRow = tab.containerEl.rows.find(row => row.input?.options['elevenlabs/eleven-v4']);
    await modelRow.input.change('hexgrad/kokoro-82m');
    assert.equal(priceRow().desc, getOpenRouterPricing('hexgrad/kokoro-82m', language).description);
    plugin.settings.speechEngine = 'system'; tab.display();
    assert.equal(priceRow(), undefined);
  }
});

test('cache and position clearing are separate and preserve playback and credentials', async () => {
  const plugin = fixture(); const queue = plugin.queue;
  plugin.settings.readingPositions = { example: { anchor: 'test' } };
  let closed = false; plugin.outlineModal = { close: () => { closed = true; } };
  plugin.pdfOutlineCache = { text: 'cached text' };
  plugin.clearOutlineCache();
  assert.equal(closed, true); assert.equal(plugin.pdfOutlineCache, null);
  assert.ok(plugin.settings.readingPositions.example); assert.equal(plugin.queue, queue);
  await plugin.clearSavedReadingPositions();
  assert.deepEqual(plugin.settings.readingPositions, {}); assert.equal(plugin.queue, queue);
  assert.equal(plugin.saved.length, 1);
});

test('Markdown outline loads, locates without starting playback, and reads only the selected section', async () => {
  const plugin = fixture(); const leaf = sourceFixture(plugin);
  plugin.app.vault.cachedRead = async () => '# One\nfirst\n# Two\nsecond';
  let position; leaf.view.editor = { scrollIntoView: (range) => { position = range; } };
  const cached = await plugin.loadPdfOutline(leaf.view.file, () => false, () => {});
  const queue = plugin.queue;
  await plugin.locateOutlineEntry(leaf.view.file, cached.key, cached.data, 1);
  assert.equal(position.from.line, 2); assert.equal(plugin.queue, queue);
  let text; plugin.startTextSession = (value) => { text = value; };
  plugin.readPdfSection(leaf.view.file, cached.key, cached.data, 0, false);
  assert.equal(text, '# One\nfirst\n');
});

test('PDF navigation uses page coordinates when available and a page link otherwise', async () => {
  const plugin = fixture(); const leaf = sourceFixture(plugin, 'pdf');
  const key = plugin.documentOutlineKey(leaf.view.file);
  const data = { entries: [{ page: 2, offset: 0 }], pages: [{ pageNumber: 2, layout: { lines: [{ offset: 0, y: 500, xMin: 40 }] } }] };
  let destination; leaf.view.viewer = { child: { pdfViewer: { scrollPageIntoView: (v) => { destination = v; } } } };
  await plugin.locateOutlineEntry(leaf.view.file, key, data, 0);
  assert.equal(destination.pageNumber, 2); assert.equal(destination.destArray[3], 500);
  leaf.view.viewer = null; let link; plugin.app.workspace.openLinkText = async (v) => { link = v; };
  await plugin.locateOutlineEntry(leaf.view.file, key, data, 0);
  assert.equal(link, 'public-example.pdf#page=2');
});

test('Markdown preview outline uses source lines and does not change playback', async () => {
  const plugin = fixture(); const leaf = sourceFixture(plugin);
  const key = plugin.documentOutlineKey(leaf.view.file), queue = plugin.queue;
  leaf.view.getMode = () => 'preview';
  let line;
  leaf.view.previewMode = { applyScroll: value => { line = value; } };
  leaf.setEphemeralState = () => { throw Error('Wrong navigation path'); };
  await plugin.locateOutlineEntry(leaf.view.file, key, { kind: 'markdown', entries: [{ line: 8, offset: 80 }] }, 0);
  assert.equal(line, 8); assert.equal(plugin.queue, queue);
});

test('outline navigation rechecks cancellation and document changes after revealing the view', async () => {
  for (const changedFile of [false, true]) {
    const plugin = fixture(); const leaf = sourceFixture(plugin), file = leaf.view.file;
    const key = plugin.documentOutlineKey(file); let cancelled = false;
    leaf.view.editor = { scrollIntoView: () => { throw Error('Stale document scrolled'); } };
    plugin.app.workspace.revealLeaf = async () => {
      if (changedFile) leaf.view.file = { ...file, path: 'another-public-example.md' };
      else cancelled = true;
    };
    await assert.rejects(plugin.locateOutlineEntry(file, key, { kind: 'markdown', entries: [{ line: 0 }] }, 0, () => cancelled), /cancelled/);
  }
});

test('HTML navigation locates the selected duplicate heading without starting speech', async () => {
  const plugin = fixture(); const leaf = sourceFixture(plugin, 'html');
  plugin.app.vault.cachedRead = async () => '<h1>Same</h1><p>first</p><h1>Same</h1><p>second</p>';
  let located = -1;
  leaf.view.mainView = { iframe: { contentDocument: { body: { localName: 'body', childNodes: [0, 1].map((n) => ({ nodeType: 1, localName: 'h1', getAttribute: () => null, textContent: 'Same', childNodes: [{ nodeType: 3, nodeValue: 'Same' }], scrollIntoView: () => { located = n; } })) } } } };
  const result = await plugin.loadPdfOutline(leaf.view.file, () => false, () => {});
  await plugin.locateOutlineEntry(leaf.view.file, result.key, result.data, 1);
  assert.equal(located, 1);
});

test('toolbar stays inside the source view, survives refresh, and closes without leaving audio running', async () => {
  const plugin = fixture({ speechEngine: 'mimo' });
  const source = sourceFixture(plugin);
  plugin.activeAudio = { currentTime: 2, duration: 30, pause() {}, removeAttribute() {}, load() {} };
  plugin.showToolbar();
  const dock = plugin.dock;
  assert.equal(dock.root.parentElement, source.view.containerEl);
  assert.equal(source.view.containerEl.children[0].className, 'view-header');
  assert.equal(source.view.containerEl.children[1], dock.root);
  assert.equal(source.view.containerEl.children[2], source.view.contentEl);
  assert.equal(plugin.app.workspace.activeLeaf, source);
  dock.seek.value = '12'; dock.seek.events.input();
  plugin.renderViews();
  assert.equal(plugin.dock, dock);
  assert.equal(dock.seek.value, '12');
  dock.seek.events.change();
  assert.equal(plugin.activeAudio.currentTime, 12);
  await plugin.closeReader();
  assert.equal(dock.root.removed, true);
  assert.equal(plugin.dock, null);
  assert.equal(plugin.activeAudio, null);
  assert.equal(plugin.queue.items.length, 0);
  plugin.renderViews();
  assert.equal(plugin.dock, null);
});

test('toolbar Stop cancels audio and resets controls without closing the source or toolbar', () => {
  const plugin = fixture({ speechEngine: 'mimo', settingsLanguage: 'chinese' });
  const source = sourceFixture(plugin);
  let paused = false;
  plugin.activeAudio = { currentTime: 2, duration: 30, pause() { paused = true; }, removeAttribute() {}, load() {} };
  plugin.showToolbar();
  const dock = plugin.dock;
  const sessionId = plugin.sessionId;
  assert.equal(dock.stop.attrs['aria-label'], '停止');
  assert.equal(dock.stop.disabled, false);
  dock.stop.events.click();
  assert.equal(paused, true);
  assert.ok(plugin.sessionId > sessionId);
  assert.equal(plugin.queue.items.length, 0);
  assert.equal(plugin.activeAudio, null);
  assert.equal(plugin.dock, dock);
  assert.equal(dock.root.isConnected, true);
  assert.equal(plugin.toolbarEnabled, true);
  assert.equal(plugin.app.workspace.activeLeaf, source);
  assert.equal(dock.stop.disabled, true);
  assert.equal(dock.scope.disabled, false);
  assert.equal(dock.play.disabled, false);
  assert.equal(dock.play.attrs['aria-label'], '朗读当前文件');
});

test('toolbar Stop is available during PDF extraction and invalidates the pending operation', () => {
  const plugin = fixture();
  sourceFixture(plugin, 'pdf');
  const operationId = plugin.beginOperation('extracting');
  const dock = plugin.dock;
  assert.equal(dock.stop.disabled, false);
  assert.equal(dock.play.disabled, true);
  dock.stop.events.click();
  assert.notEqual(plugin.sessionId, operationId);
  assert.equal(plugin.phaseOverride, '');
  assert.equal(plugin.dock, dock);
  assert.equal(dock.play.disabled, false);
});

test('panel has return and close controls; returning preserves playback and focuses source', async () => {
  const plugin = fixture({ settingsLanguage: 'chinese' });
  const source = sourceFixture(plugin);
  plugin.sourceLeaf = source;
  let detached = false;
  const panel = { view: { getViewType: () => loaded.__test.VIEW_TYPE }, detach() { detached = true; } };
  plugin.app.workspace.activeLeaf = panel;
  plugin.app.workspace.getLeavesOfType = () => detached ? [] : [panel];
  const root = new Element(); plugin.renderView(root);
  assert.ok(root.all().some((el) => el.attrs['aria-label'] === '返回正文'));
  assert.ok(root.all().some((el) => el.attrs['aria-label'] === '停止并关闭朗读器'));
  const queue = plugin.queue;
  await plugin.closeReader(false);
  assert.equal(detached, true);
  assert.equal(plugin.app.workspace.activeLeaf, source);
  assert.equal(plugin.queue, queue);
  assert.ok(plugin.dock);
});

test('hidden comments and properties stay private across excerpt, section and raw modes', () => {
  const raw = '---\nhidden: SENTINEL\n---\nStart.\n%% SENTINEL %%\nEnd.';
  for (const stripMarkdown of [true, false]) {
    const p=fixture({stripMarkdown}), file=sourceFixture(p).view.file;
    let spoken='';
    p.startPreparedChunks=parts=>{spoken=parts.join(' ');};
    const read=(text,sourceOffset)=>p.startTextSession(text,{file,sourceText:raw,sourceOffset,kind:'markdown'});
    read(raw,0); assert.doesNotMatch(spoken,/SENTINEL/); assert.match(spoken,/Start/);
    const start=raw.lastIndexOf('SENTINEL');
    assert.throws(()=>read('SENTINEL',start),/visible text/);
    read(raw.slice(start),start); assert.equal(spoken,'End.');
  }
});

test('missing selection snapshot cannot expose a hidden editor excerpt while the panel has focus', async () => {
  for (const stripMarkdown of [true,false]) {
    const p=fixture({stripMarkdown}),source=sourceFixture(p);
    p.sourceLeaf=source;
    p.app.workspace.activeLeaf={view:{getViewType:()=>loaded.__test.VIEW_TYPE}};
    const raw='---\nfield: EXAMPLE\n---\nVisible\n%%\nEXAMPLE\n%%\nVisible';
    let selected='EXAMPLE',offset=raw.indexOf(selected),queued=[];
    source.view.editor={getValue:()=>raw,getSelection:()=>selected,getCursor:()=>({line:1,ch:7}),posToOffset:()=>offset};
    p.startPreparedChunks=chunks=>queued.push(...chunks);
    await assert.rejects(p.readSelection(),/visible text/);
    offset=raw.lastIndexOf(selected);
    await assert.rejects(p.readSelection(),/visible text/);
    selected='Visible';offset=raw.lastIndexOf(selected);
    await p.readSelection();
    delete source.view.editor.getValue;
    await assert.rejects(p.readSelection(),/verify/);
    assert.deepEqual(queued,['Visible']);
  }
});

test('HTML, OCR, plain text and PDF keep literal delimiters while Markdown still masks comments', async () => {
  const p=fixture(), text='Progress 100%% done. Next <!-- example. Still here.';
  const file=sourceFixture(p,'html').view.file;
  let value;
  p.startPreparedChunks=parts=>{value=parts.map(part=>part.text ?? part).join(' ');};
  p.app.vault.cachedRead=async()=>'<p>'+text.replace('<','&lt;')+'</p>';
  await p.readHtml(file, '', 'HTML');
  assert.match(value,/Still here/);
  for (const kind of ['ocr','text']) {
    p.startTextSession(text, {kind});assert.match(value,/Still here/);
  }
  const pdf=p.buildPdfChunks([{text,pageNumber:1},{text:'Final page.',pageNumber:2}],{});
  assert.match(pdf.map(c=>c.text).join(' '),/Still here[.][\s\S]*Final page/);
  assert.equal(p.prepareText(text),'Progress 100');
});

test('Markdown selection survives panel focus and collapsed editor selection with exact cursor position', async () => {
  const plugin = fixture();
  const source = sourceFixture(plugin);
  let selected = 'Second sentence';
  let range;
  source.view.editor = { getSelection: () => selected, getCursor: () => ({ line: 2, ch: 4 }), lineCount: () => 5,
    getLine: () => 'last line', getRange: (from, to) => { range = { from, to }; return 'Second sentence and remainder.'; } };
  plugin.captureSelection();
  plugin.app.workspace.activeLeaf = { view: { getViewType: () => loaded.__test.VIEW_TYPE } };
  selected = '';
  let started;
  plugin.startTextSession = (text, context) => { started = { text, context }; };
  await plugin.readFromSelection();
  assert.equal(started.text, 'Second sentence and remainder.');
  assert.equal(started.context.file, source.view.file);
  assert.deepEqual(range.from, { line: 2, ch: 4 });
  assert.deepEqual(range.to, { line: 4, ch: 9 });
});

test('cached selection cannot leak into another file or survive a modified source', () => {
  const plugin = fixture();
  const source = sourceFixture(plugin);
  source.view.editor = { getSelection: () => 'Selected', getCursor: () => ({ line: 0, ch: 0 }) };
  plugin.captureSelection();
  source.view.editor.getSelection = () => '';
  source.view.file.stat.mtime = 2;
  assert.equal(plugin.getSelectionSnapshot(), null);
  source.view.file.stat.mtime = 1;
  sourceFixture(plugin);
  assert.equal(plugin.getSelectionSnapshot(), null);
  plugin.app.workspace.activeLeaf = { view: { getViewType: () => 'search' } };
  assert.equal(plugin.getSelectionSnapshot(), null);
});

test('PDF selected text and page survive opening the panel; unrelated selections are ignored', async () => {
  const plugin = fixture();
  const source = sourceFixture(plugin, 'pdf');
  const span = source.view.contentEl.createSpan();
  span.nodeType = 1;
  span.closest = () => ({ getAttribute: (key) => key === 'data-page-number' ? '6' : '' });
  let selection = { anchorNode: span, focusNode: span, toString: () => 'Public PDF sentence.' };
  const originalWindow = global.window;
  global.window = { getSelection: () => selection };
  try {
    plugin.captureSelection();
    selection = { anchorNode: new Element(), focusNode: new Element(), toString: () => 'Wrong panel text' };
    plugin.captureSelection();
    plugin.app.workspace.activeLeaf = { view: { getViewType: () => loaded.__test.VIEW_TYPE } };
    let read;
    plugin.readPdf = async (file, context) => { read = { file, context }; };
    await plugin.readFromSelection();
    assert.equal(read.context.anchor, 'Public PDF sentence.');
    assert.equal(read.context.startPageNumber, 6);
    assert.equal(read.file, source.view.file);
  } finally { global.window = originalWindow; }
});

test('preview mode uses visible selection instead of a stale editor selection', () => {
  const plugin = fixture();
  const source = sourceFixture(plugin);
  source.view.getMode = () => 'preview';
  source.view.editor = { getSelection: () => 'Stale hidden editor text' };
  const span = source.view.contentEl.createSpan(); span.nodeType = 1;
  const originalWindow = global.window;
  global.window = { getSelection: () => ({ anchorNode: span, focusNode: span, toString: () => 'Visible selected text' }) };
  try { assert.equal(plugin.getSelectedText(), 'Visible selected text'); }
  finally { global.window = originalWindow; }
});

test('both preview actions ignore editor snapshots and locate the visible occurrence only', async () => {
  for (const stripMarkdown of [true, false]) {
    const p = fixture({ stripMarkdown }), source = sourceFixture(p), { view } = source;
    view.editor = { getSelection: () => 'Old', getCursor: () => ({ line: 0, ch: 0 }) };
    p.captureSelection();
    view.getMode = () => 'preview';
    view.editor = { getSelection: () => assert.fail('hidden editor'), getCursor: () => assert.fail('hidden cursor') };
    const span = view.contentEl.createSpan(), starts = [];
    let selection = null;
    view.contentEl.ownerDocument = { getSelection: () => selection };
    const raw = 'Old \u{1F600}\r\n%% Visible %%\r\nVisible here.\r\n<!-- OMIT -->\r\nEnd.';
    p.app.vault.cachedRead = async () => raw;
    p.startPreparedChunks = (chunks, context) => starts.push({ text: chunks.join(' '), context });
    assert.equal(p.getSelectedText(), '');
    await p.readSelection();
    await p.readFromSelection();
    assert.equal(starts.length, 0);
    selection = { anchorNode: span, focusNode: span, toString: () => 'Visible' };
    p.captureSelection();
    p.app.workspace.activeLeaf = { view: { getViewType: () => loaded.__test.VIEW_TYPE } };
    selection = null;
    await p.readSelection();
    await p.readFromSelection();
    assert.equal(starts[0].text, 'Visible');
    assert.equal(starts[0].context.selectionOnly, true);
    assert.match(starts[1].text, /^Visible here\.[\s\S]*End\.$/);
    assert.doesNotMatch(starts[1].text, /Old|OMIT/);
    for (const { context } of starts) {
      assert.equal(context.sourceText, raw);
      assert.equal(context.sourceOffset, raw.lastIndexOf('Visible'));
    }
  }
});

test('preview refuses hidden, ambiguous, foreign or changed selections in either mode', async () => {
  for (const action of ['readSelection', 'readFromSelection']) {
    const p = fixture(), { view } = sourceFixture(p);
    view.getMode = () => 'preview';
    const span = view.contentEl.createSpan();
    let selected = 'Target', focusNode = span;
    view.contentEl.ownerDocument = { getSelection: () => ({ anchorNode: span, focusNode, toString: () => selected }) };
    p.startTextSession = () => assert.fail('unverified preview');
    for (const raw of ['Target Target', '---\nkey: Target\n---\nAfter', '%% Target %%', '<!-- Target -->', 'Missing', undefined]) {
      p.app.vault.cachedRead = async () => raw;
      await p[action]();
    }
    p.app.vault.cachedRead = async () => 'Target';
    focusNode = new Element();
    await p[action]();
    focusNode = span;
    span.nodeType = 1;
    span.hidden = true;
    await p[action]();
    span.hidden = false;
    p.app.vault.cachedRead = async () => { view.file.stat.mtime++; return 'Target'; };
    await p[action]();
    p.app.vault.cachedRead = async () => { selected = 'Next'; return 'Target Next'; };
    await p[action]();
  }
});

test('toolbar follows file tabs without duplicating and system speech disables seeking', () => {
  const plugin = fixture();
  sourceFixture(plugin);
  plugin.showToolbar();
  const old = plugin.dock;
  assert.equal(old.seek.disabled, true);
  const next = sourceFixture(plugin, 'pdf');
  plugin.syncToolbar();
  assert.equal(old.root.removed, true);
  assert.equal(plugin.dock.host, next.view.containerEl);
  assert.equal(next.view.containerEl.children.filter((el) => el.className === 'note-reader-mobile-dock').length, 1);
});

test('toolbar sits above PDF wrappers, remains above content after refresh and removes only its own layout class', async () => {
  const plugin = fixture();
  const leaf = sourceFixture(plugin, 'pdf');
  const wrapper = leaf.view.contentEl;
  leaf.view.contentEl = wrapper.createDiv({ cls: 'pdf-container' });
  leaf.view.containerEl.addClass('existing-theme-class');
  plugin.showToolbar();
  const root = plugin.dock.root;
  assert.deepEqual(leaf.view.containerEl.children.slice(1), [root, wrapper]);
  plugin.renderViews();
  assert.equal(plugin.dock.root, root);
  assert.deepEqual(leaf.view.containerEl.children.slice(1), [root, wrapper]);
  await plugin.closeReader();
  assert.equal(leaf.view.containerEl.children[1], wrapper);
  assert.ok(leaf.view.containerEl.className.includes('existing-theme-class'));
  assert.ok(!leaf.view.containerEl.className.includes('note-reader-mobile-docked-view'));
});

test('speed and volume update active audio immediately and persist without cancelling', async () => {
  const plugin = fixture({ speechEngine: 'mimo' });
  plugin.activeAudio = { playbackRate: 1, volume: 1 };
  await plugin.setPlaybackSpeed(1.5);
  plugin.applyVolume(0.3);
  await plugin.saveSettings();
  assert.equal(plugin.activeAudio.playbackRate, 1.5);
  assert.equal(plugin.activeAudio.volume, 0.3);
  assert.equal(plugin.saved.at(-1).volume, 0.3);
  assert.equal(plugin.sessionId, 1);
});

test('current audio seeking clamps boundaries, remains paused, and disables system seeking', () => {
  const plugin = fixture({ speechEngine: 'mimo' });
  plugin.activeAudio = { currentTime: 3, duration: 8 };
  plugin.pauseRequested = true;
  assert.equal(plugin.seekAudioBy(-5), true);
  assert.equal(plugin.activeAudio.currentTime, 0);
  plugin.seekAudioBy(30);
  assert.equal(plugin.activeAudio.currentTime, 8);
  assert.equal(plugin.pauseRequested, true);
  plugin.settings.speechEngine = 'system';
  assert.equal(plugin.seekAudioBy(-5), false);
});

test('stable player updates preserve controls and in-progress scrub position', () => {
  const plugin = fixture({ speechEngine: 'mimo' });
  plugin.activeAudio = { currentTime: 2, duration: 30 };
  const container = new Element();
  plugin.renderView(container);
  const refs = plugin.playerViews.get(container);
  refs.seek.value = '19'; refs.seek.events.input();
  plugin.activeAudio.currentTime = 4;
  plugin.renderView(container);
  assert.equal(plugin.playerViews.get(container), refs);
  assert.equal(refs.seek.value, '19');
  refs.seek.events.change();
  assert.equal(plugin.activeAudio.currentTime, 19);
  assert.equal(refs.volume.attrs['aria-label'], 'Volume');
});

test('configuration or consent changes invalidate playback before saving', async () => {
  const plugin = fixture({ speechEngine: 'mimo', mimoConsent: true });
  plugin.settings.mimoConsent = false;
  plugin.saveData = async () => { assert.equal(plugin.sessionId, 2); assert.equal(plugin.queue.items.length, 0); };
  await plugin.saveSettings();
});

test('late synthesized audio is discarded after consent revocation', async () => {
  const plugin = fixture({ speechEngine: 'mimo', mimoConsent: true });
  let resolve;
  synthesize = (...args) => { assert.deepEqual(args[4](), plugin.settings); return new Promise((done) => { resolve = done; }); };
  const pending = plugin.playOnlineChunk('Hello', 1, 1);
  await new Promise((done) => setImmediate(done));
  plugin.settings.mimoConsent = false;
  await plugin.saveSettings();
  resolve({ arrayBuffer: new ArrayBuffer(8), mimeType: 'audio/mpeg' });
  assert.equal(await pending, 'cancelled');
  assert.equal(plugin.activeAudio, undefined);
});

test('device-managed audio is silent at default volume and warns once when volume or leveling needs it', async t => {
  const originalAudio = global.Audio, originalDocument = global.document, count = controlNotices.length;
  t.after(() => {
    global.Audio = originalAudio;
    global.document = originalDocument;
    controlNotices.length = count;
  });
  global.document = { createElement: () => new global.Audio() };
  global.Audio = class {
    get volume() { return 1; }
    set volume(value) {}
    play() { queueMicrotask(() => this.onended()); return Promise.resolve(); }
    pause() {}
    removeAttribute() {}
    load() {}
  };
  for (const change of [{ volume: 0 }, { volumeLeveling: true }]) {
    const plugin = fixture({ speechEngine: 'mimo', settingsLanguage: 'english', volume: 1, volumeLeveling: false });
    plugin.prepareOnlineAudio = async () => ({ arrayBuffer: new ArrayBuffer(8), mimeType: 'audio/mpeg' });
    const play = () => plugin.playOnlineChunk('Example.', 1, 1);
    const before = controlNotices.length;
    assert.equal(await play(), 'ended');
    assert.equal(controlNotices.length, before);
    Object.assign(plugin.settings, change);
    assert.equal(await play(), 'ended');
    assert.equal(await play(), 'ended');
    assert.equal(controlNotices.length, before + 1);
    assert.match(controlNotices.at(-1).message, /Use device volume controls/);
  }
});

test('each online audio applies persistent playback settings and detaches event handlers', async () => {
  const plugin = fixture({ speechEngine: 'mimo', speed: 1.5, volume: 0.4 });
  synthesize = async () => ({ arrayBuffer: new ArrayBuffer(8), mimeType: 'audio/mpeg' });
  const OriginalAudio = global.Audio;
  const instances = [];
  global.Audio = class {
    constructor() { instances.push(this); }
    play() { return Promise.resolve(); }
    pause() {}
    removeAttribute() {}
    load() {}
  };
  try {
    for (let index = 0; index < 2; index += 1) {
      const pending = plugin.playOnlineChunk('A public test sentence.', 1, 1);
      await new Promise((resolve) => setImmediate(resolve));
      const audio = instances.at(-1);
      assert.equal(audio.playbackRate, 1.5);
      assert.equal(audio.volume, 0.4);
      assert.equal(typeof audio.ontimeupdate, 'function');
      audio.onended();
      assert.equal(await pending, 'ended');
      assert.equal(audio.ontimeupdate, null);
      assert.equal(plugin.activeAudio, null);
    }
  } finally { global.Audio = OriginalAudio; }
});

test('system interruption and late play resolution keep the same mobile audio paused', async () => {
  const plugin = fixture({ speechEngine: 'mimo' });
  synthesize = async () => ({ arrayBuffer: new ArrayBuffer(8), mimeType: 'audio/mpeg' });
  const OriginalAudio = global.Audio;
  let resolvePlay;
  global.Audio = class {
    play() { return new Promise(resolve => { resolvePlay = resolve; }); }
    pause() { this.pauses = (this.pauses || 0) + 1; this.onpause?.(); }
    load() {} removeAttribute() {}
  };
  try {
    const pending = plugin.playOnlineChunk('A public interruption sample.',1,1);
    await new Promise(resolve => setImmediate(resolve));
    const audio = plugin.activeAudio;
    audio.onpause();
    assert.equal(plugin.pauseRequested, true);
    resolvePlay(); await Promise.resolve();
    audio.onplaying();
    assert.ok(audio.pauses >= 2);
    assert.equal(plugin.activeAudio, audio);
    assert.equal(plugin.queue.currentIndex, 0);
    plugin.cancelActivePlayback();
    assert.equal(await pending, 'cancelled');
    assert.equal(audio.onpause, null);
  } finally { global.Audio = OriginalAudio; }
});

test('PDF starting anchors fail closed on absent or repeated text and retain exact cross-page suffix', () => {
  const plugin = fixture();
  const pages = [{text:'First public sentence. Repeated sentence. Repeated sentence.',pageNumber:1}];
  assert.throws(() => plugin.buildPdfChunks(pages,{anchor:'Repeated sentence.'}), /uniquely/);
  assert.throws(() => plugin.buildPdfChunks(pages,{anchor:'Missing text.'}), /uniquely/);
  const chunks=plugin.buildPdfChunks([{text:'Before. Keep this part',pageNumber:1},{text:'and the continuation. After.',pageNumber:2}],{anchor:'Keep this part and the continuation.'});
  const text=chunks.map(x=>x.text).join(' ');
  assert.doesNotMatch(text,/Before/);
  assert.match(text,/Keep this part and the continuation\. After\./);
});

function practiceFixture(t,mode,gap=0) {
  const p=fixture({speechEngine:'mimo',onlinePrefetch:true});
  const requests=[],plays=[],original=global.Audio, before=synthesize;
  p.nextPractice={mode,gap};
  p.syncToolbar=()=>{};
  p.renderViews=()=>{};
  synthesize=async text=>{requests.push(text);return {arrayBuffer:new ArrayBuffer(8),mimeType:'audio/mpeg'};};
  global.Audio=class {
    constructor(){this.duration=4;this.currentTime=0;}
    play(){plays.push(this);this.paused=this.ended=false;this.onplaying?.();return Promise.resolve();}
    pause(){this.paused=true;this.onpause?.();}
    load(){} removeAttribute(){}
  };
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const end=async()=>{
    const a=p.activeAudio;
    assert.ok(a);
    a.currentTime=a.duration; a.ended=true; a.onended(); await tick();
  };
  t.after(()=>{p.stopReading({quiet:true});global.Audio=original;synthesize=before;});
  return {p,requests,plays,tick,end};
}

test('mobile shadowing plays each online sentence three times but synthesizes each only once',async t=>{
  const {p,requests,plays,tick,end}=practiceFixture(t,'3');
  const run=p.startPreparedChunks(['Try again. Well done!'],{});await tick();
  for (let i=0;i<6;i++) {
    assert.equal(p.practice.pass,i%3+1);
    await end();
  }
  assert.equal(await run,'complete');
  assert.deepEqual(requests,['Try again.','Well done!']);
  assert.equal(plays.length,6);
  assert.equal(new Set(plays).size,2);
  assert.equal(p.practiceStatus(),'');
});

test('practice controls step within the same chunk and skip a gap without another purchase',async t=>{
  const {p,requests,tick,end}=practiceFixture(t,'3',2);
  const run=p.startPreparedChunks(['Read the value of x. Then listen.'],{});await tick();
  const owner=p.practice;
  await end(); p.practiceAction('skip',owner); await tick();
  assert.equal(owner.pass,2);
  p.practiceAction('next',owner); await tick();
  assert.equal(p.playingPartIndex,1);
  p.practiceAction('prev',owner); await tick();
  assert.equal(p.playingPartIndex,0);
  p.practiceAction('exit',owner); await end(); await end(); await run;
  assert.equal(requests.length,2);
});

test('mobile selection loop stays inside the selection and refuses to refill a missing cache entry',async t=>{
  const {p,requests,plays,tick,end}=practiceFixture(t,'selection');
  const run=p.startPreparedChunks(['One example.','Two examples.'],{selectionOnly:true});await tick();
  await end();await end();
  assert.equal(p.practice.selectionPass,2);
  await end();
  p.preparationPool.clear();
  await end();
  assert.equal(await run,'complete');
  assert.equal(plays.length,4);
  assert.equal(requests.length,2);
  assert.match(controlNotices.at(-1).message,/without resynthesizing|未重新合成/);
});

test('mobile shadowing gap can be paused and cancelled without another audio request',async t=>{
  const {p,requests,plays,tick,end}=practiceFixture(t,'loop','match');
  const run=p.startPreparedChunks(['Try again. Well done!'],{});await tick();await end();
  assert.equal(p.practice.delay.remaining,4000);
  p.pauseReading();assert.equal(p.practice.delay.paused,true);
  p.resumeReading();assert.equal(p.practice.delay.paused,false);
  p.stopReading({quiet:true});await run;
  assert.equal(plays.length,1);
  assert.deepEqual(requests,['Try again.']);
});

test('mobile native shadowing uses the system voice only and resets for the next reading',async t=>{
  const {p,requests}=practiceFixture(t,'2');
  const words=[];
  p.settings.speechEngine='system';
  p.playSystemChunk=async text=>{words.push(text);return 'ended';};
  await p.startPreparedChunks(['Hello. Goodbye.'],{});
  await p.startPreparedChunks(['One. Two.'],{});
  assert.deepEqual(words,['Hello.','Hello.','Goodbye.','Goodbye.','One. Two.']);
  assert.equal(requests.length,0);
});

test('lookahead is opt-in, bounded to one part, and ready audio is reused on replay', async () => {
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const OriginalAudio = global.Audio;
  const instances = [];
  global.Audio = class {
    constructor() { instances.push(this); }
    play() { this.onplaying?.(); return Promise.resolve(); }
    pause() {} removeAttribute() {} load() {}
  };
  try {
    for (const enabled of [false, true]) {
      const plugin = fixture({speechEngine:'mimo', onlinePrefetch:enabled});
      const text = multipartText;
      plugin.queue = createPlaybackQueueState([{text}]);
      const requests = [];
      synthesize = value => new Promise(resolve => requests.push({value, resolve}));
      const running = plugin.playOnlineParts(text, 1, 1); await tick();
      assert.equal(requests.length, enabled ? 2 : 1);
      requests[0].resolve({arrayBuffer:new ArrayBuffer(8),mimeType:'audio/mpeg'}); await tick();
      const firstAudio = plugin.activeAudio;
      if (enabled) { requests[1].resolve({arrayBuffer:new ArrayBuffer(8),mimeType:'audio/mpeg'}); await tick(); }
      firstAudio.onended(); await tick();
      assert.equal(requests.length, enabled ? 3 : 2);
      if (!enabled) { requests[1].resolve({arrayBuffer:new ArrayBuffer(8),mimeType:'audio/mpeg'}); await tick(); }
      plugin.activeAudio.onended(); await tick();
      requests[2].resolve({arrayBuffer:new ArrayBuffer(8),mimeType:'audio/mpeg'}); await tick();
      plugin.activeAudio.onended(); assert.equal(await running,'ended');
      const replay = plugin.playOnlineParts(text,1,1); await tick();
      for (let i=0;i<3;i++) {plugin.activeAudio.onended(); await tick();}
      assert.equal(await replay,'ended'); assert.equal(requests.length,3);
      assert.equal(plugin.playbackTimings.snapshot().counts.requests,3);
      assert.ok(plugin.playbackTimings.snapshot().counts.cacheHit >= 3);
      plugin.stopReading({quiet:true}); assert.equal(plugin.preparationPool.bytes,0);
    }
  } finally {global.Audio=OriginalAudio;}
});

test('rapid mobile navigation shares a two-request budget and never plays stale responses', async () => {
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const plugin = fixture({speechEngine:'mimo', onlinePrefetch:true});
  plugin.queue = createPlaybackQueueState(['One.', 'Two.', 'Three.', 'Four.', 'Five.']);
  const requests=[]; const instances=[]; const OriginalAudio=global.Audio;
  synthesize = text => new Promise(resolve => requests.push({text,resolve}));
  global.Audio=class {
    constructor(){instances.push(this);} play(){this.onplaying?.();return Promise.resolve();}
    pause(){} removeAttribute(){} load(){}
  };
  try {
    const old = plugin.runFromCurrent(); await tick(); assert.equal(requests.length,2);
    plugin.moveChunk(1); await tick(); plugin.moveChunk(1); await tick(); plugin.moveChunk(1); await tick();
    assert.equal(requests.length,2);
    requests[0].resolve({arrayBuffer:new ArrayBuffer(8),mimeType:'audio/mpeg'}); await tick();
    assert.equal(requests[2].text,'Four.'); assert.equal(instances.length,0);
    requests[2].resolve({arrayBuffer:new ArrayBuffer(8),mimeType:'audio/mpeg'}); await tick();
    assert.equal(instances.length,1); assert.equal(plugin.queue.currentIndex,3);
    plugin.stopReading({quiet:true});
    requests[1].resolve({arrayBuffer:new ArrayBuffer(8),mimeType:'audio/mpeg'});
    for(const request of requests.slice(3)) request.resolve({arrayBuffer:new ArrayBuffer(8),mimeType:'audio/mpeg'});
    await old; await tick(); assert.equal(instances.length,1);
    assert.equal(plugin.preparationPool.bytes,0);
  } finally {global.Audio=OriginalAudio;}
});

test('100 seeded mobile sequences retain current audio ownership through interruptions and navigation', async () => {
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const OriginalAudio=global.Audio;
  synthesize=async()=>({arrayBuffer:new ArrayBuffer(8),mimeType:'audio/mpeg'});
  global.Audio=class {
    constructor(){this.paused=true;this.currentTime=0;this.duration=4;}
    play(){this.paused=false;this.onplaying?.();return Promise.resolve();}
    pause(){this.paused=true;this.onpause?.();} load(){} removeAttribute(){}
  };
  let seed=117;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  try {
    for(let run=0;run<100;run++){
      const p=fixture({speechEngine:'mimo',onlinePrefetch:run%2===0,speed:[1,1.75,2][run%3]});
      const pending=p.runFromCurrent();await tick();
      for(let i=0;i<10;i++){
        const old=p.activeAudio,ended=old?.onended;
        if(random()<.5){p.pauseReading();old?.onplaying?.();assert.equal(p.pauseRequested,true);p.resumeReading();await tick();}
        else{p.moveChunk(p.queue.currentIndex===0?1:-1);await tick();const active=p.activeAudio;ended?.();await tick();assert.equal(p.activeAudio,active);}
        if(p.activeAudio){p.activeAudio.onpause?.();assert.equal(p.pauseRequested,false,'late pause event must not undo a resume');}
      }
      p.stopReading({quiet:true});await pending;assert.equal(p.queue.items.length,0);assert.equal(p.activeAudio,null);
    }
  } finally {global.Audio=OriginalAudio;}
});

test('changing synthesis configuration clears session audio while speed and volume keep it', async () => {
  const plugin=fixture({speechEngine:'mimo'}); let calls=0;
  synthesize=async () => {calls++;return {arrayBuffer:new ArrayBuffer(8),mimeType:'audio/mpeg'};};
  const part={text:'Public example.',key:'1:0:0',context:{}};
  await plugin.prepareOnlineAudio(part,1);
  plugin.settings.speed=1.5; plugin.settings.volume=.3; await plugin.saveSettings();
  await plugin.prepareOnlineAudio(part,1); assert.equal(calls,1);
  plugin.settings.mimoVoice='Dean'; await plugin.saveSettings();
  assert.equal(plugin.preparationPool.bytes,0);
  assert.equal(plugin.preparationPool.state(part.key),undefined);
});

test('a superseded run does not advance a new queue after position save finishes', async () => {
  const plugin = fixture();
  plugin.playSystemChunk = async () => 'ended';
  let finishSave;
  plugin.rememberPosition = () => new Promise((resolve) => { finishSave = resolve; });
  const pending = plugin.runFromCurrent();
  await new Promise((resolve) => setImmediate(resolve));
  plugin.sessionId += 1;
  plugin.queue = createPlaybackQueueState([{ id: 'new', text: 'New reading session.' }]);
  const newQueue = plugin.queue;
  finishSave();
  await pending;
  assert.equal(plugin.queue, newQueue);
});

test('MiMo and other online engines use conservative chunk caps', () => {
  assert.deepEqual(fixture({ speechEngine: 'mimo', chunkLimits: '200,400,800' }).getChunkLimits(), [200, 200, 200]);
  assert.deepEqual(fixture({ speechEngine: 'byok', chunkLimits: '200,1000,5000' }).getChunkLimits(), [200, 800, 800]);
});

test('all six engines have compact categorized bilingual settings', () => {
  for (const settingsLanguage of ['english', 'chinese']) for (const speechEngine of ['system', 'azure', 'openrouter', 'remote-cosyvoice', 'mimo', 'byok']) {
    const plugin = fixture({ settingsLanguage, speechEngine });
    const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
    tab.display();
    assert.equal(tab.containerEl.all().filter((el) => el.attrs.role === 'tab').length, 4);
    assert.ok(tab.containerEl.rows.some((row) => row.name === (settingsLanguage === 'chinese' ? '朗读方式' : 'Reading method')));
    tab.activeTab = 'privacy'; tab.containerEl.rows = []; tab.display();
    assert.ok(tab.containerEl.rows.some((row) => row.name === loaded.__test.UI[settingsLanguage].privacy));
    assert.ok(!tab.containerEl.rows.some((row) => row.name === loaded.__test.UI[settingsLanguage].engine));
  }
});

test('mobile method switching preserves provider settings and self-hosted is not labelled local speech', async () => {
  const plugin = fixture({ speechEngine: 'openrouter', openRouterSecretName: 'existing-key' });
  const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
  const row = name => tab.containerEl.rows.findLast(r => r.name === name);
  tab.display();
  assert.equal(Object.keys(row('Reading method').input.options).length, 3);
  assert.equal(row('Reading method').input.options.local, 'Self-hosted service');
  const before = JSON.stringify(plugin.settings);
  await row('Reading method').input.change('system');
  await row('Reading method').input.change('online');
  assert.equal(JSON.stringify(plugin.settings), before);
});

test('mobile preview uses only a fixed chunk, suppresses term substitutions and does not write history', async () => {
  const plugin = fixture({ speechEngine: 'mimo', speechTermsEnabled: true, speechTerms: 'Hello = private term' });
  plugin.queue = createPlaybackQueueState();
  plugin.syncToolbar = () => {}; plugin.renderViews = () => {};
  const texts = [];
  plugin.playOnlineChunk = async text => { texts.push(text); return 'ended'; };
  const result = await plugin.runSettingsPreview('Hello, this is a short voice test.', {});
  assert.equal(result, 'complete');
  assert.deepEqual(texts, ['Hello, this is a short voice test.']);
  assert.equal(plugin.sessionSpeechSettings.speechTermsEnabled, false);
  assert.equal(plugin.settings.speechTermsEnabled, true);
  assert.equal(plugin.saved.length, 0);
  const old = plugin.previewOwner; plugin.previewOwner = {};
  plugin.stopReading = () => { throw Error('Must not stop a newer session'); };
  plugin.stopSettingsPreview(old);
});

test('mobile PDF chapter startup releases controls and a late end from the previous chapter is ignored', async () => {
  const plugin = fixture({ speechEngine: 'system' }), requests = [], handoffs = [], saved = [];
  const file = { path:'public.pdf', extension:'pdf', stat:{mtime:1,size:80} };
  const passages = ['First example.', 'Second example.', 'Third example.'];
  const data = { entries: passages.map((title,i) => ({ title, page:1, level:1, offset:passages.slice(0,i).join('').length })),
    pages: [{ pageNumber: 1, text: passages.join('') }] };
  const key = plugin.documentOutlineKey(file);
  const tick = () => new Promise(resolve => setImmediate(resolve));
  plugin.getActiveFile = () => file; plugin.syncToolbar = () => {}; plugin.renderViews = () => {};
  plugin.rememberPosition = async item => saved.push(item.text);
  plugin.buildPdfChunks = pages => pages.map(page => page.text);
  plugin.playSystemChunk = text => new Promise(resolve => requests.push({ text, resolve }));
  const options = { onStarted: () => handoffs.push(plugin.queue.items.map(item=>item.text)) };
  const first = plugin.readPdfSection(file,key,data,0,false,options);
  await tick();
  assert.deepEqual(handoffs, [[passages[0]]]);
  plugin.pauseRequested = true;
  const second = plugin.readPdfSection(file,key,data,1,false,options);
  await tick();
  assert.deepEqual(handoffs, [[passages[0]],[passages[1]]]);
  assert.equal(plugin.pauseRequested, false);
  assert.deepEqual(requests.map(r=>r.text),passages.slice(0,2));
  requests[0].resolve('ended'); await first;
  assert.deepEqual(saved, []); assert.equal(plugin.queue.items[0].text,passages[1]);
  requests[1].resolve('ended'); await second;
  assert.deepEqual(saved, [passages[1]]);
});

test('mobile formula choices persist in both setting languages without changing voices', async () => {
  for (const settingsLanguage of ['english', 'chinese']) {
    const plugin = fixture({ settingsLanguage, speechEngine: 'mimo', mimoVoice: '冰糖' });
    plugin.saveSettings = async () => { plugin.settings = normalizeSettings(plugin.settings); };
    const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin); tab.activeTab = 'academic'; tab.display();
    const rows = tab.containerEl.all().flatMap(element => element.rows || []);
    const functionRow = rows.find(row => row.name === (settingsLanguage === 'chinese' ? '简单函数读法' : 'Simple function speech'));
    const intervalRow = rows.find(row => row.name === (settingsLanguage === 'chinese' ? '区间读法（简洁模式）' : 'Interval speech (concise style)'));
    assert.ok(functionRow); assert.ok(intervalRow); assert.equal(functionRow.input.value, 'of'); assert.equal(intervalRow.input.value, 'precise');
    await functionRow.input.change('compact'); await intervalRow.input.change('range');
    assert.equal(plugin.settings.academicFunctionStyle, 'compact'); assert.equal(plugin.settings.academicIntervalStyle, 'range');
    assert.equal(plugin.settings.mimoVoice, '冰糖'); assert.equal(plugin.settings.speechEngine, 'mimo');
  }
});

test('floating rate and volume feedback uses one short notice without changing the session', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const plugin = fixture({ speechEngine: 'mimo' }); plugin.activeAudio = { playbackRate: 1, volume: 1 };
  const count = controlNotices.length, session = plugin.sessionId;
  await plugin.setPlaybackSpeed(1.25, { announce: true });
  assert.equal(plugin.activeAudio.playbackRate, 1.25); assert.equal(controlNotices.length, count + 1);
  const notice = controlNotices.at(-1); assert.equal(notice.message, 'Playback speed: 1.25x');
  plugin.applyVolume(0); plugin.showPlaybackVolumeNotice(0);
  assert.equal(plugin.activeAudio.volume, 0); assert.equal(notice.message, 'Volume: 0%'); assert.equal(controlNotices.length, count + 1);
  t.mock.timers.tick(1399); assert.notEqual(notice.hidden, true);
  plugin.showPlaybackRateNotice(1.5); t.mock.timers.tick(1399); assert.notEqual(notice.hidden, true);
  t.mock.timers.tick(1); assert.equal(notice.hidden, true); assert.equal(plugin.sessionId, session);
});

test('mobile reading styles round trip legacy choices; OCR links target the installed mobile release', async () => {
  const plugin=fixture({settingsLanguage:'chinese',academicIntervalStyle:'range',academicTableRepeatHeaders:false,readingHighlight:false});
  plugin.manifest={id:'note-reader-mobile',version:'0.9.0'};
  plugin.stopReading=()=>assert.fail('Changing the reading style should not interrupt playback');
  const tab=new loaded.__test.NoteReaderMobileSettingTab(plugin.app,plugin); tab.activeTab='academic'; tab.display();
  const rows=()=>tab.containerEl.all().flatMap(el=>el.rows||[]);
  const style=()=>rows().findLast(row=>row.name==='朗读方式').input;
  assert.equal(style().value,'custom');
  for(const profile of ['study','everyday','custom']) {
    await style().change(profile);assert.equal(plugin.settings.readingProfile,profile);
    assert.equal(plugin.settings.readingHighlight,false);assert.equal(plugin.settings.academicIntervalStyle,'range');assert.equal(plugin.settings.academicTableRepeatHeaders,false);
  }
  const urls=tab.containerEl.all().filter(el=>el.href).map(el=>el.href);
  assert.ok(urls.includes('https://github.com/laginae/note-reader-mobile/releases/download/0.9.0/cozy-mobile-ocr-resources.zip'));
  assert.ok(urls.includes('https://github.com/laginae/note-reader-mobile/blob/0.9.0/docs/local-ocr.md'));assert.equal(plugin.settings.ocrEnabled,false);
});

test('mobile table header switch persists independently in both languages', async () => {
  for (const settingsLanguage of ['english', 'chinese']) {
    const plugin = fixture({ settingsLanguage, academicTableMode: 'smart' });
    plugin.saveSettings = async () => { plugin.settings = normalizeSettings(plugin.settings); };
    const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin); tab.activeTab = 'academic'; tab.display();
    const rows = tab.containerEl.all().flatMap(element => element.rows || []);
    const row = rows.find(row => row.name === (settingsLanguage === 'chinese' ? '每行重复表头' : 'Repeat table headers for each row'));
    assert.ok(row); assert.equal(row.input.value, true); await row.input.change(false);
    assert.equal(plugin.settings.academicTableRepeatHeaders, false); assert.equal(plugin.settings.academicTableMode, 'smart');
  }
});

test('academic reading uses core opt-in settings only when Markdown stripping is enabled', () => {
  const plugin = fixture({readingProfile:'custom'});
  assert.match(plugin.prepareText('研究[2][4]。 $x_i$'), /文献2和4/);
  assert.equal(plugin.prepareText('$x_i$'), 'x i');
  plugin.settings.academicMathStyle = 'verbose';
  assert.match(plugin.prepareText('$x_i$'), /subscript|下标/);
  plugin.settings.academicMathStyle = 'concise';
  plugin.settings.stripMarkdown = false;
  assert.equal(plugin.prepareText('研究[2][4]。 $x_i$'), '研究[2][4]。 $x_i$');
  const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
  tab.activeTab = 'academic'; tab.display();
  assert.equal(tab.containerEl.rows.find((row) => row.name === 'Formula reading').input.value, 'smart');
  assert.equal(tab.containerEl.rows.find((row) => row.name === 'Table reading').input.value, 'smart');
  assert.equal(tab.containerEl.rows.find((row) => row.name === 'Announce omitted content').input.value, true);
});

const multipartText = 'This first sentence has enough characters to begin. '
  + 'This second sentence also has enough characters for the second opening stage. '
  + 'The remaining sentence still belongs to the same logical chunk.';

test('PDF header filter has bilingual academic settings and changes only the next session', async () => {
  for (const [settingsLanguage, name] of [['english', 'Skip PDF headers and footers'], ['chinese', '跳过 PDF 页眉页脚']]) {
    const plugin = fixture({ settingsLanguage });
    const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
    tab.activeTab = 'academic'; tab.display();
    const row = tab.containerEl.rows.find((r) => r.name === name);
    assert.equal(row.input.value, true);
    const queue = plugin.queue, sessionId = plugin.sessionId;
    await row.input.change(false);
    assert.equal(plugin.saved.at(-1).pdfSkipHeaders, false);
    assert.equal(plugin.queue, queue);
    assert.equal(plugin.sessionId, sessionId);
  }
});

test('on-device PDF preview respects selection, stale file, empty text and invalid page',async()=>{
  const {readPreview}=require('../src/pdf-preview');
  const p=fixture({stripMarkdown:true});
  const file=sourceFixture(p,'pdf').view.file;
  p.app.vault.readBinary=async()=>new ArrayBuffer(4);
  let blank=false;
  const load=async()=>({getDocument:()=>({promise:Promise.resolve({numPages:1,
    getPage:async()=>({getTextContent:async()=>({items:blank?[]:['First note.','Only this.','Last note.'].map((str,i)=>({
      str,width:77,height:10,transform:[10,0,0,10,40,500-i*18]}))}),getViewport:()=>({width:600,height:800})})
  })})});
  const read=(page,selection,stale=false)=>readPreview(p,{file,page,selection},load,null,()=>stale);
  assert.equal((await read(1,{text:'Only this.'})).text,'Only this.');
  assert.equal(await read(1,{text:'Outside.'}),null);
  assert.equal(await read(1,null,true),null);
  assert.match((await read(1)).text,/First note/);
  await assert.rejects(read(2),/unavailable/);
  blank=true;
  await assert.rejects(read(1),/OCR/);
  assert.equal(p.saved.length,0);
});

test('long PDF starts within five pages, keeps order, respects pause, cancellation',async t=>{
  const before=pdfLoader;
  t.after(()=>{pdfLoader=before;});
  for(const stop of [false,true]) {
    const p=fixture({stripMarkdown:false,chunkLimits:'200,400,800'}),file=sourceFixture(p,'pdf').view.file;
    const calls=[],spoken=[];
    let first=0,done,resolveFirst;
    const started=new Promise(r=>resolveFirst=r);
    p.renderViews=p.syncToolbar=()=>{};
    p.app.vault.readBinary=async()=>new ArrayBuffer(4);
    const pageText=n=>'Entry '+n+' in the reading room. '+ 'Practice a complete sentence aloud. '.repeat(6);
    pdfLoader=async()=>({getDocument:()=>({promise:Promise.resolve({numPages:100,
      async getPage(n) { calls.push(n);return {
        getTextContent:async()=>({items:[{str:pageText(n),height:10,width:430,transform:[10,0,0,10,30,500]}]}),
        getViewport:()=>({width:600,height:800})}; }
    })})});
    const run=p.startPreparedChunks.bind(p);
    p.startPreparedChunks=(...args)=>done=run(...args);
    p.playSystemChunk=async text=>{
      if (!first) {first=calls.length;resolveFirst();if(stop)p.pauseReading();}
      spoken.push(text);
      return 'ended';
    };
    const reading=p.readPdf(file,{startPageNumber:1});
    await Promise.race([started,reading]);
    assert.ok(first>0 && first<=5,'pages to first output: '+first);
    if(stop) {
      await new Promise(r=>setTimeout(r,20));
      assert.ok(calls.length<=6);
      p.stopReading({quiet:true});
      await reading;
      assert.equal(p.pdfFeed,null);
      assert.equal(spoken.length,1);
    } else {
      await reading;
      assert.equal(await done,'complete');
      assert.equal(spoken.join('').replace(/\s/g,''),Array.from({length:100},(_,i)=>pageText(i+1)).join('').replace(/\s/g,''));
      assert.equal(p.pdfFeed,null);
    }
  }
});

test('PDF selection-only reading checks local font data without filtering selected headers', async () => {
  const plugin = fixture({ pdfSkipHeaders: true });
  sourceFixture(plugin, 'pdf');
  plugin.getSelectedText = () => 'A. Researcher et al.';
  plugin.getSelectionSnapshot = () => ({ pageNumber: 2 });
  plugin.app.vault.readBinary = async () => new ArrayBuffer(4);
  const calls = [];
  pdfLoader = async () => ({ getDocument: () => ({ promise: Promise.resolve({ numPages: 4,
    getPage: async number => { calls.push(number); return {
      getTextContent: async () => ({ items: [{ str: 'A. Researcher et al.', width: 150, height: 10, transform: [10,0,0,10,40,775] }] }),
      getViewport: () => ({ width: 600, height: 800 }), cleanup() {},
    }; }, destroy() {},
  }) }) });
  let result;
  plugin.startTextSession = (text, context) => { result = { text, context }; };
  await plugin.readSelection();
  assert.equal(result.text, 'A. Researcher et al.');
  assert.equal(result.context.pageNumber, 2);
  assert.deepEqual(calls, [1, 2]);
});

test('PDF anchors use filtered body or the original first page when an explicit edge anchor was removed', () => {
  const plugin = fixture({ stripMarkdown: false });
  const header = 'A. Researcher et al. Journal article.';
  const body = 'Earlier body sentence. Resume at this body sentence.';
  const pages = [{ pageNumber: 2, text: body, unfilteredText: `${header}\n${body}` },
    { pageNumber: 3, text: 'Later filtered body sentence.', unfilteredText: `${header}\nLater filtered body sentence.` }];
  const content = (anchor) => plugin.buildPdfChunks(pages, { anchor }).map((chunk) => chunk.text).join('\n');
  const bodyStart = content('Resume at this body sentence.');
  assert.match(bodyStart, /^Resume at this body sentence/);
  assert.doesNotMatch(bodyStart, /Researcher|Earlier/);
  const edgeStart = content(header);
  assert.ok(edgeStart.startsWith(header));
  assert.equal(edgeStart.split(header).length - 1, 1);
  assert.match(edgeStart, /Later filtered body/);
});

test('PDF selection extraction never starts playback after Stop or a source change', async () => {
  for (const action of ['stop', 'change']) {
    const plugin = fixture(); const source = sourceFixture(plugin, 'pdf');
    plugin.getSelectedText = () => 'Only selected words.';
    plugin.getSelectionSnapshot = () => ({ pageNumber: 1 });
    let resolve, started = false, failed = false, destroyed = false;
    plugin.app.vault.readBinary = () => new Promise(done => { resolve = done; });
    pdfLoader = async () => ({ getDocument: () => ({ promise: Promise.resolve({ numPages: 1,
      getPage: async () => ({ getTextContent: async () => ({ items: [{ str: 'Only selected words.', width: 200, height: 10, transform: [10,0,0,10,40,700] }] }), cleanup() {} }),
      destroy() { destroyed = true; },
    }) }) });
    plugin.startTextSession = () => { started = true; };
    plugin.fail = () => { failed = true; };
    const pending = plugin.readSelection();
    if (action === 'stop') plugin.sessionId++;
    else source.view.file.stat.mtime++;
    resolve(new ArrayBuffer(4)); await pending;
    assert.equal(started, false); assert.equal(destroyed, true);
    assert.equal(failed, action === 'change');
  }
});

test('PDF selection refuses ambiguous text before speech and preserves raw mode', async () => {
  const plugin = fixture(); sourceFixture(plugin, 'pdf');
  plugin.getSelectedText = () => 'Repeated words.';
  plugin.getSelectionSnapshot = () => ({ pageNumber: 1 });
  plugin.app.vault.readBinary = async () => new ArrayBuffer(4);
  pdfLoader = async () => ({ getDocument: () => ({ promise: Promise.resolve({ numPages: 1,
    getPage: async () => ({ getTextContent: async () => ({ items: [{ str: 'Repeated words. Repeated words.', width: 250, height: 10, transform: [10,0,0,10,40,700] }] }), cleanup() {} }), destroy() {},
  }) }) });
  let started = '', failed = false;
  plugin.startTextSession = text => { started = text; };
  plugin.fail = () => { failed = true; };
  await plugin.readSelection(); assert.equal(started, ''); assert.equal(failed, true);
  plugin.settings.stripMarkdown = false;
  plugin.app.vault.readBinary = () => { throw new Error('Raw selection should not re-extract'); };
  await plugin.readSelection(); assert.equal(started, 'Repeated words.');
});

test('PDF footnote modes affect playback chunks but not plain selection reading', async () => {
  const plugin = fixture({ stripMarkdown: false });
  const pages = [{ pageNumber: 1, text: 'Body text.\n1 Footnote text.', layout: { lines: [{ text: '1 Footnote text.', footnote: true }] } }];
  const join = (context = {}) => plugin.buildPdfChunks(pages, context).map((chunk) => chunk.text).join(' ');
  assert.equal(join(), 'Body text.');
  assert.equal(join({ footnoteMode: 'footnotes' }), '1 Footnote text.');
  assert.match(join({ footnoteMode: 'inline' }), /Body text/); assert.match(join({ footnoteMode: 'inline' }), /Footnote text/);
  const session = plugin.sessionId;
  const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin); tab.activeTab = 'academic'; tab.display();
  await tab.containerEl.rows.find((r) => r.name === 'PDF footnote reading').input.change('inline');
  assert.equal(plugin.saved.at(-1).pdfFootnoteMode, 'inline'); assert.equal(plugin.sessionId, session);
});

test('PDF outline is cached in memory, invalidates on source/filter changes, and supports explicit refresh', async () => {
  const plugin = fixture({readingProfile:'custom'}), source = sourceFixture(plugin, 'pdf');
  let reads = 0, destroyed = 0;
  plugin.app.vault.readBinary = async () => { reads++; return new ArrayBuffer(4); };
  pdfLoader = async () => ({ getDocument: () => ({ promise: Promise.resolve({ numPages: 1,
    getPage: async () => ({ getTextContent: async () => ({ items: [
      { str: '1. Introduction', width: 220, height: 12, transform: [12, 0, 0, 12, 40, 700] },
      { str: 'Public body text sufficiently long to determine the ordinary font size.', width: 400, height: 10, transform: [10, 0, 0, 10, 40, 600] },
    ] }), getViewport: () => ({ width: 600, height: 800 }), cleanup() {} }),
    getOutline: async () => [], destroy: async () => { destroyed++; },
  }) }) });
  const first = await plugin.loadPdfOutline(source.view.file, () => false, () => {});
  assert.equal(first.data.entries.length, 1);
  assert.equal(await plugin.loadPdfOutline(source.view.file, () => false, () => {}), first);
  assert.equal(reads, 1);
  await plugin.loadPdfOutline(source.view.file, () => false, () => {}, true); assert.equal(reads, 2);
  source.view.file.stat.mtime++;
  await plugin.loadPdfOutline(source.view.file, () => false, () => {}); assert.equal(reads, 3);
  plugin.settings.pdfSkipHeaders = false;
  await plugin.loadPdfOutline(source.view.file, () => false, () => {}); assert.equal(reads, 4);
  plugin.settings.academicMathMode = 'skip';
  await plugin.loadPdfOutline(source.view.file, () => false, () => {}); assert.equal(reads, 5);
  assert.equal(destroyed, 5); assert.equal(plugin.saved.length, 0);
});

test('outline modal is searchable, closes during loading, and ignores late results without interrupting playback', async () => {
  const plugin = fixture({ settingsLanguage: 'chinese' }); sourceFixture(plugin, 'pdf');
  let finish, isCancelled;
  plugin.loadPdfOutline = (_file, cancelled) => { isCancelled = cancelled; return new Promise((resolve) => { finish = resolve; }); };
  const queue = plugin.queue;
  plugin.openPdfOutline(); const modal = plugin.outlineModal;
  assert.ok(modal.contentEl.all().some((el) => el.attrs['aria-label'] === '关闭大纲'));
  assert.equal(modal.readSection.disabled, true);
  plugin.openPdfOutline(); assert.equal(plugin.outlineModal, modal);
  modal.close(); assert.equal(isCancelled(), true);
  finish({ key: 'test', data: { entries: [{ title: '1. Example', level: 1, page: 1 }], source: 'bookmarks' } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(plugin.outlineModal, null); assert.equal(plugin.queue, queue); assert.equal(modal.data, null);
});

test('outline UI binds selected section indices after filtering and does not rescan on search', async () => {
  const plugin = fixture(); sourceFixture(plugin, 'pdf'); let loads = 0, read;
  plugin.loadPdfOutline = async () => { loads++; return { key: 'test', data: { source: 'inferred', entries: [
    { title: '1. Introduction', level: 1, page: 1 }, { title: '2. Methods', level: 1, page: 2 },
  ] } }; };
  plugin.readPdfSection = (...args) => { read = args; };
  plugin.openPdfOutline(); const modal = plugin.outlineModal;
  await new Promise((resolve) => setImmediate(resolve));
  modal.search.value = 'Methods'; modal.search.events.input();
  assert.equal(modal.rows.length, 1); modal.rows[0].select.events.click();
  assert.equal(modal.readSection.disabled, false); modal.readRemaining.events.click();
  assert.equal(read[3], 1); assert.equal(read[4], true); assert.equal(loads, 1); assert.equal(modal.closed, true);
});

test('closing or refreshing the outline cancels pending navigation without closing a fresh outline', async () => {
  for (const refresh of [false, true]) {
    const plugin = fixture(); sourceFixture(plugin);
    plugin.loadPdfOutline = async () => ({ key: 'public', data: { source: 'headings', entries: [{ title: 'Public heading', level: 1, line: 0, offset: 0 }] } });
    let finish, isCancelled;
    plugin.locateOutlineEntry = (_file, _key, _data, _index, cancelled) => {
      isCancelled = cancelled; return new Promise(resolve => { finish = resolve; });
    };
    plugin.openPdfOutline(); const modal = plugin.outlineModal;
    await new Promise(resolve => setImmediate(resolve));
    const pending = modal.locate(0);
    assert.equal(isCancelled(), false);
    if (refresh) await modal.load(true); else modal.close();
    assert.equal(isCancelled(), true);
    finish(); await pending;
    assert.equal(modal.closed, !refresh);
    assert.equal(modal.locating, false);
    if (refresh) modal.close();
  }
});

test('HTML source reading, saved anchors and cancellation never pass markup to speech', async () => {
  const plugin = fixture({ stripMarkdown: false }); const source = sourceFixture(plugin, 'html');
  plugin.app.vault.cachedRead = async () => '<p>Earlier sentence.</p><p>Resume at this sentence.</p><script>never read</script>';
  let result;
  plugin.startTextSession = (text, context) => { result = { text, context }; };
  await plugin.readFile(); assert.match(result.text, /Earlier/); assert.doesNotMatch(result.text, /<|never/);
  plugin.settings.readingPositions[source.view.file.path] = { anchor: 'Resume at this sentence.', kind: 'markdown' };
  plugin.startPreparedChunks = (chunks, context) => { result = { text: chunks.map(chunk => chunk.text).join(' '), context }; };
  await plugin.resumeFile(); assert.equal(result.text, 'Resume at this sentence.');
  let finish; result = null; plugin.app.vault.cachedRead = () => new Promise((resolve) => { finish = resolve; });
  const pending = plugin.readFile(); plugin.stopReading({ quiet: true }); finish('<p>Cancelled.</p>'); await pending;
  assert.equal(result, null);
});

test('audio interruption after intentional pause or superseded play is not a failure',async()=>{
  const plugin=fixture({speechEngine:'mimo'});
  const errors=[],pending=[];
  const audio=plugin.activeAudio={play:()=>new Promise((_,reject)=>pending.push(reject))};
  const play=()=>plugin.requestAudioPlayback(audio,e=>errors.push(e.name));
  const interrupt=async name=>{pending.shift()({name});await Promise.resolve();};
  plugin.pauseRequested=false;play();
  plugin.pauseRequested=true;await interrupt('AbortError');
  plugin.pauseRequested=false;play();play();
  await interrupt('AbortError');
  assert.deepEqual(errors,[]);
  await interrupt('NotAllowedError');
  play();await interrupt('AbortError');
  assert.deepEqual(errors,['NotAllowedError','AbortError']);
});

test('adaptive part boundaries survive a validated cached resume with no timing samples', async () => {
  const { chunkDigest, audioCheckpoint, restorePreparedChunks, normalizeReadingPositions } = require('../src/cached-resume');
  const text = multipartText + ' A short example completes the middle section. ' + 'More public words follow here. '.repeat(4).trim();
  const plugin = fixture({speechEngine:'mimo',onlinePrefetch:true,speed:1.75});
  plugin.queue = createPlaybackQueueState([{id:'public',text}]);
  plugin.preparationCosts = [150,150];
  const original = plugin.onlinePlan(0);
  assert.equal(original[2].bridge,132);
  const cachedAudio = audioCheckpoint({currentTime:3,duration:30,noteReaderCheckpoint:{
    audioId:'a'.repeat(32),digest:await chunkDigest(text),length:text.length,partIndex:2,bridge:original[2].bridge}});
  const saved = normalizeReadingPositions({}, {filePath:'Sample.md',kind:'markdown',anchor:text,cachedAudio});
  const pos = normalizeReadingPositions(saved)['Sample.md'];
  plugin.resumeCheckpoint = (await restorePreparedChunks([text],pos)).checkpoint;
  assert.equal(plugin.resumeCheckpoint.bridge,132);
  plugin.onlinePlans.clear();
  plugin.preparationCosts = [];
  plugin.settings.speed = 1;
  assert.deepEqual(plugin.onlinePlan(0),original);
  pos.cachedAudio.bridge = 4096;
  assert.equal(normalizeReadingPositions({'Sample.md':pos})['Sample.md'].cachedAudio.bridge,undefined);
});

test('cached resume seeks only the same audio; missing, changed and unseekable caches play from the segment start', async t => {
  const { chunkDigest } = require('../src/cached-resume');
  const { audioCacheKey } = require('../src/device-audio-cache');
  for (const mode of ['same','missing','replacement','short','clear-during-read','revoked-during-read','legacy','changed-voice']) await t.test(mode,async()=>{
    const plugin=fixture({speechEngine:'mimo',mimoConsent:true,persistentAudioCache:true,onlinePrefetch:false});
    plugin.renderViews=()=>{}; plugin.queue=createPlaybackQueueState([{id:'public',text:multipartText}]);
    const checkpoint={audioId:'a'.repeat(32),digest:await chunkDigest(multipartText),length:multipartText.length,partIndex:1,audioTime:3};
    plugin.resumeCheckpoint=checkpoint;
    const plan=plugin.onlinePlan(0,multipartText), key=await audioCacheKey(plan[1].text,{...plugin.cacheSpeechSettings(),speed:1},plan[1].context);
    if(mode==='changed-voice')plugin.settings.mimoVoice='茉莉';
    const data={audioId:mode==='replacement'?'b'.repeat(32):mode==='legacy'?undefined:checkpoint.audioId,arrayBuffer:new ArrayBuffer(8),mimeType:'audio/wav'};
    let generation=0,probes=0;const requested=[],played=[];
    plugin.deviceAudioCache={token:()=>generation,async get(k){
      probes++;if(mode==='clear-during-read')generation++;
      if(mode==='revoked-during-read')plugin.settings.mimoConsent=false;
      return mode==='missing'||k!==key?null:data;
    }};
    plugin.prepareOnlineAudio=async part=>{requested.push(part.key);return {...data,audioId:undefined}};
    const OriginalAudio=global.Audio;
    global.Audio=class {
      constructor(){this.currentTime=0;this.duration=mode==='short'?2:30;this.readyState=1;}
      play(){played.push({part:plugin.playingPartIndex,time:this.currentTime});setImmediate(()=>this.onended?.());return Promise.resolve();}
      pause(){} removeAttribute(){} load(){}
    };
    try {
      assert.equal(await plugin.playOnlineParts(multipartText,1,1),'ended');
      assert.equal(probes,1);
      if(mode==='same'){
        assert.deepEqual(played[0],{part:1,time:3});assert.equal(requested.length,plan.length-2);
      }else{
        assert.deepEqual(played[0],{part:0,time:0});assert.equal(requested.length,plan.length);
      }
    }finally{global.Audio=OriginalAudio;}
  });
});

test('checkpoint capture and cancelled resume never affect a replacement session',async()=>{
  const {chunkDigest}=require('../src/cached-resume');
  const plugin=fixture({speechEngine:'mimo',rememberReadingPosition:true,persistentAudioCache:true});
  const file={path:'public.md',extension:'md',stat:{mtime:1}};
  const item=plugin.queue.items[0];item.metadata={filePath:file.path,kind:'markdown',pageNumber:1,chunkIndex:0};
  plugin.activeAudio={noteReaderItem:item,currentTime:3,duration:30,noteReaderCheckpoint:{
    audioId:'a'.repeat(32),digest:await chunkDigest(item.text),length:item.text.length,partIndex:0}};
  await plugin.rememberPosition(item);
  assert.equal(plugin.settings.readingPositions[file.path].cachedAudio.audioTime,3);
  plugin.getActiveFile=()=>file;let starts=0;plugin.startPreparedChunks=()=>starts++;
  const pending=plugin.startResumeChunks([item.text],{file,kind:'markdown'},plugin.settings.readingPositions[file.path]);
  plugin.sessionId++;await pending;assert.equal(starts,0);
});

test('HTML rendered selection uses its exact remaining text and the toolbar supports local HTML', async () => {
  const plugin = fixture(); const source = sourceFixture(plugin, 'html');
  plugin.getSelectionSnapshot = () => ({ text: 'Duplicate', htmlFrom: 'Duplicate at the second location. Final sentence.' });
  plugin.getSelectedText = () => 'Duplicate';
  let text; plugin.startTextSession = (value) => { text = value; };
  await plugin.readFromSelection(); assert.match(text, /^Duplicate at the second location/);
  plugin.showToolbar(); assert.equal(plugin.dock.host, source.view.containerEl); assert.equal(plugin.dock.outline.hidden, false);
});

test('audio export requires an online engine and explicit confirmation, with a single modal', () => {
  const plugin = fixture();
  plugin.openAudioExport(); assert.equal(plugin.exportModal, undefined);
  plugin.settings.speechEngine = 'mimo'; plugin.openAudioExport();
  const modal = plugin.exportModal;
  assert.equal(modal.busy, false); assert.equal(modal.startButton.disabled, false);
  assert.ok(modal.contentEl.all().some((el) => el.textContent.includes('may incur charges') && el.textContent.includes('only unfinished chunks')));
  plugin.openAudioExport(); assert.equal(plugin.exportModal, modal);
  modal.close(); assert.equal(plugin.exportModal, null); assert.deepEqual(modal.texts, []);
});

test('opening audio parts stay in one queue item and only advance after all finish', async () => {
  const plugin = fixture({ speechEngine: 'mimo' });
  plugin.queue = createPlaybackQueueState([{ id: 'one', text: multipartText }]);
  const pendingParts = [];
  const texts = [];
  plugin.playOnlineChunk = (text) => { texts.push(text); return new Promise((resolve) => pendingParts.push(resolve)); };
  const running = plugin.runFromCurrent();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(texts.length, 1);
  assert.equal(plugin.queue.currentIndex, 0);
  pendingParts.shift()('ended');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(texts.length, 2);
  assert.equal(plugin.queue.currentIndex, 0);
  assert.notEqual(plugin.queue.status, 'complete');
  pendingParts.shift()('ended');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(texts.length, 3);
  assert.notEqual(plugin.queue.status, 'complete');
  pendingParts.shift()('ended');
  await running;
  assert.equal(plugin.queue.status, 'complete');
  assert.equal(texts.join(' '), multipartText);
});

test('pause between opening parts sends nothing until resumed', async () => {
  const plugin = fixture({ speechEngine: 'mimo' });
  let count = 0;
  plugin.playOnlineChunk = async () => {
    count += 1;
    if (count === 1) plugin.pauseReading();
    return 'ended';
  };
  const pending = plugin.playOnlineParts(multipartText, 1, 1);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(count, 1);
  plugin.resumeReading();
  assert.equal(await pending, 'ended');
  assert.equal(count, 3);
});

test('cancelling while paused between opening parts never requests the remainder', async () => {
  const plugin = fixture({ speechEngine: 'mimo' });
  let count = 0;
  plugin.playOnlineChunk = async () => { count += 1; plugin.pauseReading(); return 'ended'; };
  const pending = plugin.playOnlineParts(multipartText, 1, 1);
  await new Promise((resolve) => setImmediate(resolve));
  plugin.stopReading({ quiet: true });
  assert.equal(await pending, 'cancelled');
  assert.equal(count, 1);
});

// Some host controls call onChange when setValue updates their displayed value.
function notifyOnProgrammaticChange(t) {
  const original = Control.prototype.setValue;
  t.mock.method(Control.prototype, 'setValue', function (value) {
    const changed = this.value !== value;
    original.call(this, value);
    if (changed) this.change?.(value);
    return this;
  });
}

function consentFixture(engine) {
  const plugin = fixture({
    speechEngine: engine, remoteConsent: true, remoteSecretName: 'sample-key',
    remoteEndpoint: 'https://old.example.org/tts',
    byokProfile: grantByokConsent(normalizeByokProfile({ secretName: 'sample-key' })),
  });
  plugin.app.secretStorage.getSecret = () => assert.fail('Settings must not read credentials');
  const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
  tab.display();
  const field = name => tab.containerEl.rows.findLast(row => row.name === name).input;
  return { plugin, tab, field };
}

for (const engine of ['byok', 'remote-cosyvoice']) {
  test(engine + ' updates the consent and secret controls without triggering extra saves', async t => {
    notifyOnProgrammaticChange(t);
    const { plugin, field } = consentFixture(engine);
    const consent = field('Allow online processing');
    await field(engine === 'byok' ? 'Speech endpoint' : 'Remote CosyVoice endpoint').change('https://new.example.org/tts');
    assert.equal(consent.value, false);
    assert.equal(field('API secret').value, '');
    assert.equal(plugin.saved.length, 1);
    assert.equal(plugin.sessionId, 2);
    assert.equal(engine === 'byok' ? plugin.saved[0].byokProfile.consent : plugin.saved[0].remoteConsent, engine === 'byok' ? '' : false);
  });

  test(engine + ' ignores callbacks from a replaced or closed settings panel', async () => {
    const { plugin, tab, field } = consentFixture(engine);
    const oldConsent = field('Allow online processing'), oldSecret = field('API secret');
    const oldEndpoint = field(engine === 'byok' ? 'Speech endpoint' : 'Remote CosyVoice endpoint');
    await oldConsent.change(false);
    tab.display();
    const restored = JSON.stringify(plugin.settings);
    await oldConsent.change(true);
    await oldSecret.change('outdated-key');
    await oldEndpoint.change('https://outdated.example.org/tts');
    assert.equal(JSON.stringify(plugin.settings), restored);
    const newConsent = field('Allow online processing');
    tab.hide();
    await newConsent.change(true);
    assert.equal(JSON.stringify(plugin.settings), restored);
    assert.equal(plugin.saved.length, 1);
  });
}

test('incomplete BYOK gives one notice without a write; explicit approval and revocation each save once', async t => {
  notifyOnProgrammaticChange(t);
  const { plugin, field } = consentFixture('byok');
  const consent = field('Allow online processing');
  await field('Speech endpoint').change('https://new.example.org/tts');
  const writes = plugin.saved.length, notices = controlNotices.length;
  consent.value = true;
  await consent.change(true);
  assert.equal(controlNotices.length, notices + 1);
  assert.equal(consent.value, false);
  assert.equal(plugin.saved.length, writes);
  await field('API secret').change('replacement-key');
  assert.equal(plugin.settings.byokProfile.consent, '');
  assert.equal(plugin.saved.length, writes + 1);
  consent.value = true;
  await consent.change(true);
  assert.ok(plugin.settings.byokProfile.consent);
  assert.equal(plugin.saved.length, writes + 2);
  consent.value = false;
  await consent.change(false);
  assert.equal(plugin.settings.byokProfile.consent, '');
  assert.equal(plugin.saved.length, writes + 3);
});

test('a BYOK provider switch invalidates the old controls before saving finishes', async () => {
  const { plugin, tab, field } = consentFixture('byok');
  const consent = field('Allow online processing'), secret = field('API secret');
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  plugin.saveData = async () => { await pending; };
  const changing = field('API type').change('openai-realtime');
  assert.equal(plugin.settings.byokProfile.provider, 'openai-realtime');
  assert.equal(plugin.settings.byokProfile.secretName, '');
  assert.equal(plugin.settings.byokProfile.consent, '');
  const late = [secret.change('obsolete-key'), consent.change(true)];
  tab.hide();
  finish();
  await Promise.all([changing, ...late]);
  assert.equal(plugin.settings.byokProfile.secretName, '');
  assert.equal(plugin.settings.byokProfile.consent, '');
  assert.equal(tab.engineControls, null);
  tab.display();
  await field('API secret').change('new-profile-key');
  assert.equal(plugin.settings.byokProfile.consent, '');
  await field('Allow online processing').change(true);
  assert.ok(plugin.settings.byokProfile.consent);
});

test('BYOK never reads a key or contacts a service for HTTP or a stale permission', async () => {
  const { plugin, field } = consentFixture('byok');
  let reads = 0, requests = 0;
  plugin.app.secretStorage.getSecret = () => { reads++; return 'test-only'; };
  const run = () => actualServices.synthesizeOnlineChunk('Public sample.', plugin.settings, plugin.app,
    async () => { requests++; throw new Error('Unexpected request'); });
  await field('Speech endpoint').change('http://127.0.0.1:8880/v1/audio/speech');
  await field('API secret').change('sample-key');
  await field('Allow online processing').change(true);
  assert.equal(plugin.settings.byokProfile.consent, '');
  await assert.rejects(run(), /HTTPS/);
  await field('Speech endpoint').change('https://new.example.org/v1/audio/speech');
  await field('API secret').change('sample-key');
  await assert.rejects(run(), /confirm/);
  assert.equal(reads, 0);
  assert.equal(requests, 0);
});

for (const engine of ['mimo', 'azure', 'openrouter']) {
  test(engine + ' ignores consent and secret events after leaving the engine', async () => {
    const { plugin, tab, field } = consentFixture(engine);
    const permission = field('Allow online processing'), secret = field('API secret');
    plugin.settings.speechEngine = 'system';
    tab.display();
    const before = JSON.stringify(plugin.settings);
    await permission.change(true);
    await secret.change('obsolete-key');
    assert.equal(JSON.stringify(plugin.settings), before);
    assert.equal(plugin.saved.length, 0);
  });
}

test('BYOK configuration changes clear consent and visible secret selection', async () => {
  const profile = grantByokConsent(normalizeByokProfile({ secretName: 'speech-key' }));
  const plugin = fixture({ speechEngine: 'byok', byokProfile: profile });
  const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
  tab.display();
  const rows = tab.containerEl.rows;
  await rows.find((row) => row.name === 'Speech endpoint').input.change('https://speech.example.com/v1/audio/speech');
  assert.equal(plugin.settings.byokProfile.consent, '');
  assert.equal(rows.find((row) => row.name === 'API secret').input.value, '');
  assert.equal(rows.find((row) => row.name === 'Allow online processing').input.value, false);
});

test('remote destination edits revoke consent, clear only the secret reference, and preserve focused controls', async () => {
  const plugin = fixture({ speechEngine: 'remote-cosyvoice', remoteEndpoint: 'https://original.example/tts', remoteConsent: true, remoteSecretName: 'speech-key' });
  let secretsRead = 0;
  plugin.app.secretStorage.getSecret = () => { secretsRead += 1; return 'synthetic-test-secret'; };
  const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
  tab.display();
  const rows = tab.containerEl.rows;
  const endpoint = rows.find((row) => row.name === 'Remote CosyVoice endpoint').input;
  await endpoint.change('https://replacement.example/tts');
  assert.equal(plugin.settings.remoteConsent, false);
  assert.equal(plugin.settings.remoteSecretName, '');
  assert.equal(rows.find((row) => row.name === 'Allow online processing').input.value, false);
  assert.equal(rows.find((row) => row.name === 'API secret').input.value, '');
  assert.equal(tab.containerEl.rows, rows);
  assert.equal(plugin.sessionId, 2);
  let requests = 0;
  await assert.rejects(actualServices.synthesizeOnlineChunk('Public test sentence.', plugin.settings, plugin.app, async () => { requests += 1; }), /Enable remote CosyVoice/);
  assert.equal(requests, 0);
  assert.equal(secretsRead, 0);
  // Selecting a secret and renewing approval explicitly restores the legitimate route.
  plugin.settings.remoteConsent = true;
  plugin.settings.remoteSecretName = 'speech-key';
  const { mp3 } = require('./audio-fixtures.cjs');
  const result = await actualServices.synthesizeOnlineChunk('Public test sentence.', plugin.settings, plugin.app, async (request) => {
    requests += 1;
    assert.equal(request.url, 'https://replacement.example/tts');
    return { status: 200, headers: { 'content-type': 'audio/mpeg' }, arrayBuffer: mp3().buffer };
  });
  assert.equal(result.mimeType, 'audio/mpeg');
  assert.equal(requests, 1);
  assert.equal(secretsRead, 1);
});

test('remote endpoint whitespace-only edits preserve approval, path edits revoke it', async () => {
  const plugin = fixture({ speechEngine: 'remote-cosyvoice', remoteEndpoint: 'https://original.example/tts', remoteConsent: true, remoteSecretName: 'speech-key' });
  await plugin.updateRemoteEndpoint(' https://original.example/tts ');
  assert.equal(plugin.settings.remoteConsent, true);
  assert.equal(plugin.settings.remoteSecretName, 'speech-key');
  await plugin.updateRemoteEndpoint('https://original.example/another-tts');
  assert.equal(plugin.settings.remoteConsent, false);
  assert.equal(plugin.settings.remoteSecretName, '');
});

test('blocked autoplay retries the same audio on Resume without another synthesis', async () => {
  const plugin = fixture({ speechEngine: 'mimo' });
  let requests = 0;
  synthesize = async () => { requests += 1; return { arrayBuffer: new ArrayBuffer(8), mimeType: 'audio/mpeg' }; };
  const OriginalAudio = global.Audio;
  let attempts = 0;
  global.Audio = class {
    play() { attempts += 1; return attempts < 3 ? Promise.reject(Object.assign(new Error('gesture'), { name: 'NotAllowedError' })) : Promise.resolve(); }
    pause() {}
    removeAttribute() {}
    load() {}
  };
  try {
    const pending = plugin.playOnlineChunk('Public test.', 1, 1);
    await new Promise((done) => setImmediate(done));
    const audio = plugin.activeAudio;
    assert.ok(audio);
    assert.equal(plugin.pauseRequested, true);
    assert.equal(plugin.playbackBlocked, true);
    plugin.resumeReading();
    await new Promise((done) => setImmediate(done));
    assert.equal(plugin.pauseRequested, true);
    plugin.resumeReading();
    await new Promise((done) => setImmediate(done));
    assert.equal(plugin.activeAudio, audio);
    assert.equal(plugin.pauseRequested, false);
    assert.equal(requests, 1);
    audio.onended();
    assert.equal(await pending, 'ended');
  } finally { global.Audio = OriginalAudio; }
});

test('Stop while autoplay is blocked settles pending playback and revokes its blob', async () => {
  const plugin = fixture({ speechEngine: 'mimo' });
  synthesize = async () => ({ arrayBuffer: new ArrayBuffer(8), mimeType: 'audio/mpeg' });
  const OriginalAudio = global.Audio;
  const originalRevoke = URL.revokeObjectURL;
  const revoked = [];
  URL.revokeObjectURL = (url) => { revoked.push(url); originalRevoke(url); };
  global.Audio = class {
    play() { throw Object.assign(new Error('gesture'), { name: 'NotAllowedError' }); }
    pause() {}
    removeAttribute() { this.removed = true; }
    load() {}
  };
  try {
    const pending = plugin.playOnlineChunk('Public test.', 1, 1);
    await new Promise((done) => setImmediate(done));
    const audio = plugin.activeAudio;
    const url = plugin.activeAudioUrl;
    assert.equal(plugin.pauseRequested, true);
    plugin.stopReading({ quiet: true });
    assert.equal(await pending, 'cancelled');
    assert.deepEqual(revoked, [url]);
    assert.equal(plugin.activeAudio, null);
    assert.equal(audio.removed, true);
  } finally { global.Audio = OriginalAudio; URL.revokeObjectURL = originalRevoke; }
});

test('a rejected old Resume promise cannot pause or fail the next mobile audio part', async () => {
  const plugin = fixture({ speechEngine: 'mimo' });
  synthesize = async () => ({ arrayBuffer: new ArrayBuffer(8), mimeType: 'audio/mpeg' });
  const OriginalAudio = global.Audio;
  let rejectResume;
  global.Audio = class {
    constructor() { this.plays = 0; }
    play() { this.plays++; return this.plays === 2 ? new Promise((resolve, reject) => { rejectResume = reject; }) : Promise.resolve(); }
    pause() {} removeAttribute() {} load() {}
  };
  try {
    const first = plugin.playOnlineChunk('First public test.', 1, 1);
    await new Promise(resolve => setImmediate(resolve));
    plugin.pauseReading(); plugin.resumeReading();
    plugin.activeAudio.onended(); assert.equal(await first, 'ended');
    const next = plugin.playOnlineChunk('Second public test.', 1, 1);
    await new Promise(resolve => setImmediate(resolve));
    const active = plugin.activeAudio;
    rejectResume(new Error('old device interruption'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(plugin.activeAudio, active); assert.equal(plugin.pauseRequested, false);
    active.onended(); assert.equal(await next, 'ended');
  } finally { global.Audio = OriginalAudio; }
});

test('hidden document after extraction waits before sending any opening part', async () => {
  const originalDocument = global.document;
  global.document = { hidden: true };
  try {
    const plugin = fixture({ speechEngine: 'mimo' });
    let calls = 0;
    plugin.playOnlineChunk = async () => { calls += 1; return 'ended'; };
    const pending = plugin.playOnlineParts(multipartText, 1, 1);
    await new Promise((done) => setImmediate(done));
    assert.equal(calls, 0);
    assert.equal(plugin.pauseRequested, true);
    plugin.resumeReading();
    assert.equal(plugin.pauseRequested, true);
    global.document.hidden = false;
    plugin.resumeReading();
    assert.equal(await pending, 'ended');
    assert.equal(calls, 3);
  } finally { global.document = originalDocument; }
});

test('system speech does not start while hidden and cancellation releases the wait', async () => {
  const originalDocument = global.document;
  global.document = { hidden: true };
  try {
    const plugin = fixture();
    const pending = plugin.playSystemChunk('Public test.');
    await new Promise((done) => setImmediate(done));
    assert.equal(plugin.pauseRequested, true);
    plugin.stopReading({ quiet: true });
    assert.equal(await pending, 'cancelled');
  } finally { global.document = originalDocument; }
});

test('opted-in online background playback keeps running but default and system speech stay paused', async () => {
  const oldDocument=global.document;global.document={hidden:true};
  try {
    const plugin=fixture({speechEngine:'mimo',backgroundAudio:true});
    let calls=0;plugin.playOnlineChunk=async()=>{calls++;return 'ended';};
    assert.equal(await plugin.playOnlineParts(multipartText,1,1),'ended');
    assert.equal(calls,3);assert.equal(plugin.pauseRequested,false);
    plugin.pauseRequested=true;plugin.resumeReading();assert.equal(plugin.pauseRequested,false);
    const system=fixture({backgroundAudio:true});
    const pending=system.playSystemChunk('Public example.');await new Promise(resolve=>setImmediate(resolve));
    assert.equal(system.pauseRequested,true);system.stopReading({quiet:true});assert.equal(await pending,'cancelled');
  } finally {global.document=oldDocument;}
});

test('device cache avoids synthesis across sessions and cannot bypass consent', async () => {
  const {DeviceAudioCache}=require('../src/device-audio-cache');
  const plugin=fixture({speechEngine:'mimo',mimoConsent:true,persistentAudioCache:true});
  const rows=new Map();let requests=0;
  plugin.deviceAudioCache=new DeviceAudioCache({get:async key=>rows.get(key),put:async(key,value)=>rows.set(key,value),clear:async()=>rows.clear()},()=>true);
  synthesize=async()=>{requests++;return {arrayBuffer:require('./audio-fixtures.cjs').wave().buffer,mimeType:'audio/wav'};};
  await plugin.prepareOnlineAudio({text:'Public example.',key:'1:0:0',context:{}},1);
  await new Promise(resolve=>setImmediate(resolve));
  plugin.sessionId=2;plugin.resetPreparation();
  await plugin.prepareOnlineAudio({text:'Public example.',key:'2:0:0',context:{}},2);
  assert.equal(requests,1);assert.equal(plugin.playbackTimings.snapshot().counts.deviceCacheHit,1);
  plugin.sessionId=3;plugin.resetPreparation();plugin.settings.mimoConsent=false;
  await assert.rejects(plugin.prepareOnlineAudio({text:'Public example.',key:'3:0:0',context:{}},3),/permission/);
  assert.equal(requests,1);
});

test('OpenRouter requests wordSync for sentence/word/dual modes and highlight dropdown refreshes active audio immediately', async t => {
  const before = synthesize;
  t.after(() => { synthesize = before; });
  for (const [detail, expected] of [['segment', false], ['sentence', true], ['word', true], ['dual', true]]) {
    const plugin = fixture({
      speechEngine: 'openrouter', openRouterConsent: true, openRouterSecretName: 'key',
      readingHighlight: true, highlightDetail: detail,
    });
    plugin.readingHighlights = { session: { kind: 'markdown' } };
    let capturedContext = null;
    synthesize = async (_text, _settings, _app, _req, _get, context) => {
      capturedContext = context;
      return { arrayBuffer: new ArrayBuffer(8), mimeType: 'audio/mpeg' };
    };
    await plugin.prepareOnlineAudio({ text: 'Hello world.', source: 'Hello world.', key: `1:${detail}:0`, context: {} }, 1);
    assert.equal(Boolean(capturedContext.wordSync), expected, detail);
  }

  const plugin = fixture({ speechEngine: 'openrouter', readingHighlight: true, highlightDetail: 'dual' });
  const events = [];
  plugin.readingHighlights = { update: force => events.push(['update', force]) };
  plugin.activeAudio = { wordSync: { tick: () => events.push(['tick']) } };
  plugin.renderViews = () => events.push(['render']);
  const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
  tab.activeTab = 'playback';
  tab.display();
  const row = tab.containerEl.all().flatMap(el => el.rows || []).find(r => r.name === 'Reading text highlight');
  await row.input.change('sentence');
  assert.equal(plugin.settings.readingHighlight, true);
  assert.equal(plugin.settings.highlightDetail, 'sentence');
  assert.deepEqual(events, [['update', true], ['tick'], ['render']]);
  events.length = 0;
  await row.input.change('off');
  assert.equal(plugin.settings.readingHighlight, false);
  assert.deepEqual(events, [['update', true], ['tick'], ['render']]);
});

test('system onboundary ignores null projections without wiping highlights and supports sentence events in sentence mode', async t => {
  const saved = [global.window, global.SpeechSynthesisUtterance];
  t.after(() => { [global.window, global.SpeechSynthesisUtterance] = saved; });
  let utterance;
  global.window = { speechSynthesis: { speak: u => { utterance = u; }, getVoices: () => [] } };
  global.SpeechSynthesisUtterance = class {};

  const p = fixture({ speechEngine: 'system', readingHighlight: true, highlightDetail: 'dual' });
  const calls = [];
  p.renderViews = () => {};
  p.readingHighlights = {
    session: { kind: 'markdown' },
    showBoundary: cue => calls.push(['show', cue]),
    endWord: hold => calls.push(['end', hold]),
  };
  const pending = p.playSystemChunk('今天，晴天。', 0, 6);
  await new Promise(r => setImmediate(r));
  calls.length = 0;
  // Valid word, duplicate charIndex, 2nd Han char with charLength===0, and punctuation must NEVER call showBoundary(null).
  utterance.onboundary({ name: 'word', charIndex: 0, charLength: 0 });
  utterance.onboundary({ name: 'word', charIndex: 0, charLength: 0 });
  utterance.onboundary({ name: 'word', charIndex: 1, charLength: 0 });
  utterance.onboundary({ name: 'word', charIndex: 2, charLength: 1 });
  utterance.onboundary({ name: 'word', charIndex: 3, charLength: 0 });
  assert.equal(calls.every(([kind, cue]) => kind === 'show' && cue != null), true);
  assert.deepEqual(calls.map(([, cue]) => [cue.word.start, cue.word.end]), [[0, 2], [3, 5]]);
  utterance.onend();
  assert.equal(await pending, 'ended');

  // Sentence mode handles native sentence boundary events monotonically with offset support.
  const p2 = fixture({ speechEngine: 'system', readingHighlight: true, highlightDetail: 'sentence' });
  const sentenceCues = [];
  p2.renderViews = () => {};
  p2.readingHighlights = { session: { kind: 'markdown' }, showBoundary: cue => sentenceCues.push(cue), endWord() {} };
  const pending2 = p2.playSystemChunk('First. Second.', 10, 24);
  await new Promise(r => setImmediate(r));
  utterance.onboundary({ name: 'sentence', charIndex: 0 });
  utterance.onboundary({ name: 'sentence', charIndex: 0 });
  utterance.onboundary({ name: 'sentence', charIndex: 7 });
  assert.deepEqual(sentenceCues, [
    { sentence: { start: 10, end: 17 }, word: null },
    { sentence: { start: 17, end: 24 }, word: null },
  ]);
  utterance.onend();
  assert.equal(await pending2, 'ended');
});

test('system voice settings listen to voiceschanged, support manual refresh, and clean up on hide and unload', t => {
  const savedWindow = global.window;
  t.after(() => { if (savedWindow === undefined) delete global.window; else global.window = savedWindow; });
  let voices = [];
  const listeners = new Set();
  global.window = {
    speechSynthesis: {
      getVoices: () => voices,
      addEventListener: (event, fn) => { if (event === 'voiceschanged') listeners.add(fn); },
      removeEventListener: (event, fn) => { if (event === 'voiceschanged') listeners.delete(fn); },
    },
  };
  const plugin = fixture({ speechEngine: 'system', settingsLanguage: 'chinese' });
  const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
  plugin.readerSettingsTab = tab;
  tab.display();
  assert.equal(listeners.size, 1);
  const voiceRow = () => tab.containerEl.rows.findLast(r => r.name === '系统音色');
  assert.equal(voiceRow().inputs[1].text, '刷新音色');
  assert.deepEqual(Object.keys(voiceRow().inputs[0].options), ['']);

  // Trigger voiceschanged with newly loaded voice.
  voices = [{ voiceURI: 'voice-1', name: 'Tingting', lang: 'zh-CN', localService: true }];
  for (const fn of [...listeners]) fn();
  assert.equal(listeners.size, 1);
  assert.equal(voiceRow().inputs[0].options['voice-1'], 'Tingting (zh-CN) · 本地');

  // Manual Refresh button picks up additional voices.
  voices = [...voices, { voiceURI: 'voice-2', name: 'Samantha', lang: 'en-US', localService: true }];
  voiceRow().inputs[1].click();
  assert.equal(voiceRow().inputs[0].options['voice-2'], 'Samantha (en-US) · 本地');

  // hide() and plugin.onunload() remove the voiceschanged listener cleanly.
  tab.hide();
  assert.equal(listeners.size, 0);
  tab.display();
  assert.equal(listeners.size, 1);
  plugin.onunload();
  assert.equal(listeners.size, 0);
});

test('system voice volume can recover from a synced mute even with read-only media volume', async t => {
  const saved = [global.Audio, global.window, global.SpeechSynthesisUtterance];
  t.after(() => { [global.Audio, global.window, global.SpeechSynthesisUtterance] = saved; });
  global.Audio = class { get volume() { return 1; } set volume(_) {} };
  const volumes = [];
  global.SpeechSynthesisUtterance = class {};
  global.window = {speechSynthesis:{getVoices:()=>[],speak:u=>{volumes.push(u.volume);u.onend();}}};
  const p = fixture({ speechEngine:'system', settingsLanguage:'chinese', volume:0 });
  sourceFixture(p);
  const panel = new Element();
  p.renderView(panel);
  const refs = p.playerViews.get(panel);
  assert.equal(refs.volume.disabled, false);
  const tab = new loaded.__test.NoteReaderMobileSettingTab(p.app,p);
  tab.activeTab = 'playback'; tab.display();
  const row = tab.containerEl.all().flatMap(el=>el.rows||[]).find(r=>r.name==='音量');
  assert.notEqual(row.input.disabled,true);
  assert.equal(p.settings.volume,0);
  assert.equal(p.applyVolume(0.6),true);
  await p.playSystemChunk('Sample.');
  assert.deepEqual(volumes,[0.6]);
});

test('mobile fade uses the new slider value immediately and restores that value on cancel', t => {
  t.mock.method(Date, 'now', () => 1000);
  const p = fixture({speechEngine:'mimo',volume:0.8});
  p.renderViews = () => {};
  p.activeAudio = {volume:0.8};
  p.queue.status = 'playing';
  const {withPlaybackLevels, applyPlaybackVolume} = require('../src/playback-level');
  const timer = p.sleepTimer = withPlaybackLevels(require('../src/background-audio').mobileSleepTimer(p));
  applyPlaybackVolume(p.activeAudio,0.8,timer,0.5);
  timer.job = {id:p.sessionId,deadline:3500};
  timer.check();
  assert.equal(p.activeAudio.volume,0.2);
  p.applyVolume(0); assert.equal(p.activeAudio.volume,0);
  p.applyVolume(0.6); assert.equal(p.activeAudio.volume,0.15);
  timer.cancel(); assert.equal(p.activeAudio.volume,0.3);
});

test('the returning view samples the current audio clock before drawing', () => {
  const p = fixture({speechEngine:'mimo', backgroundAudio:true});
  const events = [];
  p.activeAudio = {wordSync:{tick:()=>events.push('clock')}};
  p.readingHighlights = {update:()=>events.push('draw'),restoreView:()=>events.push('restore')};
  p.renderViews = () => {};
  p.onReadingVisibility(true); p.onReadingVisibility(false);
  assert.deepEqual(events,['draw','clock','draw','restore']);
});

test('failed toolbar removal retains its preference and original shortcut', async () => {
  const p = fixture({readingFloatingToolbar:true, readingFloatingAction:'from-selection'});
  p.manifest = {id:'cozy'};
  const owned = {id:'cozy:read-toolbar-selection',name:'Read from selection',icon:'lucide-volume-2'};
  const settings = {menuCommands:[owned]};
  p.app.plugins = {plugins:{'editing-toolbar':{settings,saveSettings:async()=>{throw new Error('Unavailable');}}}};
  await p.resetSettingsToDefaults();
  assert.deepEqual(settings.menuCommands,[owned]);
  assert.equal(p.saved.at(-1).readingFloatingToolbar,true);
  assert.equal(p.saved.at(-1).readingFloatingAction,'from-selection');
});

test('confirmed reset removes only the owned Editing Toolbar icon', async () => {
  const p = fixture({readingFloatingToolbar:true});
  p.manifest = {id:'cozy'};
  const owned = {id:'cozy:read-toolbar-selection',name:'Read selected text',icon:'lucide-volume-2'};
  const custom = {...owned, name:'Custom'};
  let saved = 0;
  const settings = {menuCommands:[owned],followingCommands:[custom]};
  p.app.plugins = {plugins:{'editing-toolbar':{settings,saveSettings:async()=>{saved++;}}}};
  await p.resetSettingsToDefaults();
  assert.deepEqual(settings.menuCommands,[]);
  assert.deepEqual(settings.followingCommands,[custom]);
  assert.equal(saved,1);
});

test('read-only volume disables sliders and floating controls without overwriting preferences', async t => {
  const savedAudio = global.Audio, savedDocument = global.document, beforeNotices = controlNotices.length;
  t.after(() => {
    global.Audio = savedAudio;
    global.document = savedDocument;
    controlNotices.length = beforeNotices;
  });
  global.document = { createElement: () => new global.Audio() };
  global.Audio = class {
    get volume() { return 1; }
    set volume(_v) {}
  };
  const plugin = fixture({ speechEngine: 'mimo', settingsLanguage: 'chinese', volume: 0.6 });
  sourceFixture(plugin);

  // Expanded player disables volume slider and displays hardware volume guidance.
  const panel = new Element();
  plugin.renderView(panel);
  const refs = plugin.playerViews.get(panel);
  assert.equal(refs.volume.disabled, true);
  assert.equal(refs.volumeNote.hidden, false);
  assert.match(refs.volumeNote.textContent, /设备音量按键/);

  // Settings volume slider is disabled while keeping saved preference intact.
  const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
  tab.activeTab = 'playback';
  tab.display();
  const volumeRow = tab.containerEl.all().flatMap(el => el.rows || []).find(r => r.name === '音量');
  assert.equal(volumeRow.input.disabled, true);
  assert.match(volumeRow.desc, /设备音量按键/);
  assert.equal(plugin.settings.volume, 0.6);

  // applyVolume() notifies immediately when applyPlaybackVolume returns false.
  plugin.activeAudio = new global.Audio();
  const applied = plugin.applyVolume(0.3);
  assert.equal(applied, false);
  const adapter = require('../src/mini-outline-adapter').mobileMiniAdapter(plugin);
  assert.equal(adapter.playback().canVolume,false);
  const saves = plugin.saved.length;
  await adapter.setPlaybackVolume(0.4);
  assert.equal(plugin.settings.volume,0.6);
  assert.equal(plugin.saved.length,saves);
  assert.equal(controlNotices.length, beforeNotices + 1);
  assert.match(controlNotices.at(-1).message, /设备按键/);
  plugin.hidePlaybackControlNotice();
});

test('reset settings requires confirmation, restores defaults, and preserves secrets, consents, language and reading positions', async t => {
  const beforeNotices = controlNotices.length;
  t.after(() => { controlNotices.length = beforeNotices; });
  let cacheCleared = 0;
  const profile = grantByokConsent(normalizeByokProfile({ secretName: 'byok-key' }));
  const plugin = fixture({
    settingsLanguage: 'chinese',
    speechEngine: 'openrouter',
    openRouterSecretName: 'or-key',
    openRouterConsent: true,
    strictSpeechRoutes: true,
    azureSecretName: 'az-key',
    azureConsent: true,
    azureRegion: 'westus2',
    remoteEndpoint: 'https://tts.example.org/v1/audio/speech',
    remoteSecretName: 'rem-key',
    remoteConsent: true,
    mimoSecretName: 'mimo-key',
    mimoConsent: true,
    byokProfile: profile,
    speed: 2.25,
    volume: 0.4,
    highlightDetail: 'dual',
    stripMarkdown: false,
    persistentAudioCache: true,
    readingProfile: 'study',
    readingPositions: { 'note.md': { anchor: 'Saved', chunkIndex: 2, kind: 'markdown' } },
  });
  plugin.deviceAudioCache = { clear: async () => { cacheCleared++; } };
  const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
  tab.activeTab = 'privacy';
  tab.display();
  const resetRow = tab.containerEl.all().flatMap(el => el.rows || []).find(r => r.name === '恢复默认设置');
  assert.ok(resetRow);
  assert.equal(resetRow.input.text, '恢复默认设置…');

  // Confirmation modal: Cancel leaves settings untouched; Confirm resets defaults and preserves secrets/consents/positions/language.
  let doneCount = 0;
  const cancelModal = plugin.confirmResetSettings(() => { doneCount++; });
  const cancelBtn = cancelModal.contentEl.all().find(el => el.tagName === 'BUTTON' && el.attrs['aria-label'] === '取消');
  cancelBtn.events.click();
  assert.equal(plugin.settings.speed, 2.25);
  assert.equal(doneCount, 0);

  const confirmModal = plugin.confirmResetSettings(() => { doneCount++; });
  const confirmBtn = confirmModal.contentEl.all().find(el => el.tagName === 'BUTTON' && el.attrs['aria-label'] === '恢复默认设置');
  confirmBtn.events.click();
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(doneCount, 1);
  assert.match(controlNotices.at(-1).message, /已恢复默认设置/);
  assert.equal(plugin.settings.speechEngine, 'system');
  assert.equal(plugin.settings.speed, 1);
  assert.equal(plugin.settings.volume, 1);
  assert.equal(plugin.settings.highlightDetail, 'segment');
  assert.equal(plugin.settings.stripMarkdown, true);
  assert.equal(plugin.settings.readingProfile, 'everyday');
  assert.equal(plugin.settings.persistentAudioCache, false);
  assert.equal(cacheCleared, 1);
  assert.equal(plugin.settings.settingsLanguage, 'chinese');
  assert.equal(plugin.settings.openRouterSecretName, 'or-key');
  assert.equal(plugin.settings.openRouterConsent, true);
  assert.equal(plugin.settings.strictSpeechRoutes, true);
  assert.equal(plugin.saved.at(-1).strictSpeechRoutes, true);
  assert.equal(plugin.settings.azureSecretName, 'az-key');
  assert.equal(plugin.settings.azureConsent, true);
  assert.equal(plugin.settings.azureRegion, 'westus2');
  assert.equal(plugin.settings.remoteEndpoint, 'https://tts.example.org/v1/audio/speech');
  assert.equal(plugin.settings.remoteSecretName, 'rem-key');
  assert.equal(plugin.settings.remoteConsent, true);
  assert.equal(plugin.settings.mimoSecretName, 'mimo-key');
  assert.equal(plugin.settings.mimoConsent, true);
  assert.deepEqual(plugin.settings.byokProfile, profile);
  assert.equal(plugin.settings.readingPositions['note.md'].anchor, 'Saved');
});

test('first-install locale detection honors moment, localStorage and navigator without changing existing saved settings', async t => {
  const savedMoment = global.moment, savedStorage = global.localStorage;
  const savedNav = Object.getOwnPropertyDescriptor(global, 'navigator');
  t.after(() => {
    if (savedMoment === undefined) delete global.moment; else global.moment = savedMoment;
    if (savedStorage === undefined) delete global.localStorage; else global.localStorage = savedStorage;
    if (savedNav) Object.defineProperty(global, 'navigator', savedNav); else delete global.navigator;
  });
  global.moment = { locale: () => 'zh-cn' };
  global.localStorage = { getItem: () => 'en' };
  assert.equal(loaded.__test.detectSettingsLanguage(), 'chinese');
  global.moment = { locale: () => 'en' };
  assert.equal(loaded.__test.detectSettingsLanguage(), 'english');
  delete global.moment;
  global.localStorage = { getItem: () => 'zh-TW' };
  assert.equal(loaded.__test.detectSettingsLanguage(), 'chinese');
  global.localStorage = { getItem: () => '' };
  Object.defineProperty(global, 'navigator', { value: { language: 'zh-Hans-CN' }, configurable: true });
  assert.equal(loaded.__test.detectSettingsLanguage(), 'chinese');

  // Verify fresh install sets Chinese while preserving everyday readingProfile, and saved settings stay unchanged.
  const freshStored = null;
  const fresh = normalizeSettings(freshStored);
  if (!freshStored) fresh.settingsLanguage = loaded.__test.detectSettingsLanguage();
  assert.equal(fresh.settingsLanguage, 'chinese');
  assert.equal(fresh.readingProfile, 'everyday');
  const existing = normalizeSettings({ settingsLanguage: 'english', speed: 1.5 });
  assert.equal(existing.settingsLanguage, 'english');
});

test('invalid Azure region and chunk limits restore displayed values and emit localized notices', async t => {
  const beforeNotices = controlNotices.length;
  t.after(() => { controlNotices.length = beforeNotices; });
  const plugin = fixture({ speechEngine: 'azure', azureRegion: 'westus2', chunkLimits: '150,300,600', settingsLanguage: 'chinese' });
  const tab = new loaded.__test.NoteReaderMobileSettingTab(plugin.app, plugin);
  tab.display();
  const regionRow = tab.containerEl.rows.find(r => r.name === 'Azure 区域');
  await regionRow.input.change('bad region!');
  assert.equal(plugin.settings.azureRegion, 'westus2');
  assert.equal(regionRow.input.value, 'westus2');
  assert.match(controlNotices.at(-1).message, /Azure 区域格式无效.*westus2/);

  tab.activeTab = 'playback';
  tab.display();
  const chunksRow = tab.containerEl.all().flatMap(el => el.rows || []).find(r => r.name === '分段长度');
  await chunksRow.input.change('invalid, 0, -5');
  assert.equal(plugin.settings.chunkLimits, '200,400,800');
  assert.equal(chunksRow.input.value, '200,400,800');
  assert.match(controlNotices.at(-1).message, /分段长度格式无效.*200,400,800/);
});

test('main and pdf-extractor error messages localize to Chinese when settingsLanguage is chinese', async () => {
  const { extractPdfDocument } = require('../src/pdf-extractor');
  await assert.rejects(extractPdfDocument({}, { extension: 'txt' }, { chinese: true }), /当前文件不是 PDF/);
  const plugin = fixture({ settingsLanguage: 'chinese' });
  await assert.rejects(plugin.readHtml({ stat: { size: 30 * 1024 * 1024 } }, '', ''), /超过 20 MiB 上限/);
  assert.throws(() => plugin.startTextSession('abc', { file: { extension: 'md' }, kind: 'markdown' }), /无法确认原文/);
  plugin.queue = createPlaybackQueueState(['Test.']);
  const savedWindow = global.window;
  global.window = {};
  try {
    await assert.rejects(plugin.playSystemChunk('Test.'), /不支持系统语音/);
  } finally {
    if (savedWindow === undefined) delete global.window; else global.window = savedWindow;
  }
});
