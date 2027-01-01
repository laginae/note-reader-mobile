'use strict';
const { PlaybackTimings, PreparationPool } = require('./preparation-pool');
const { bindPracticeAudio, practiceSentences } = require('@laginae/note-reader-core/practice');
const { beginPractice, practiceLabel, setUnit, missingSelection, showPractice, practiceScope, practiceClock, renderPracticeStrip } = require('./practice-ui');
const { BackgroundAudioControls, mayPlayHidden, mobileSleepTimer } = require('./background-audio');
const { suggestPlaybackGain, applyPlaybackVolume, withPlaybackLevels, supportsPlaybackVolume } = require('./playback-level');
const { audioCacheKey, deviceCacheFor, addDeviceCacheSettings, startDeviceCacheMaintenance, newAudioId } = require('./device-audio-cache');
const { chunkDigest, restorePreparedChunks, audioCheckpoint, normalizeReadingPositions } = require('./cached-resume');
const { ELEVENLABS_MODELS } = require('./openrouter-elevenlabs');
const { getOpenRouterPricing } = require('./openrouter-pricing');
const { openExternalUrl } = require('./external-url');
const { disclosure, renderEngineChoice, renderPreview, addTechnicalHelp } = require('./engine-setup');
const { applyTerms, fitSpeechParts, adjacentContext } = require('./speech-options');
const { addSpeechContextSetting, addSpeechTermsSettings } = require('./speech-options-settings');
const { registerReadingMenu, addReadingMenuSettings, syncEditingToolbar } = require('./reading-menu');
const { registerOcr, addOcrSettings, openOcr, isImage } = require('./ocr-entry');
const { loadInitialPreferences, savePreferences } = require('./preferences-storage');
const { installMiniOutline } = require('./mini-outline-adapter');
const { addMiniOutlineSettings } = require('./mini-outline');

const {
  ItemView,
  MarkdownView,
  Modal,
  Notice,
  Plugin,
  PluginSettingTab,
  SecretComponent,
  Setting,
  loadPdfJs,
  setIcon,
} = require('obsidian');
const {
  createPlaybackQueueState,
  createReadingAnchor,
  getCurrentPlaybackItem,
  parseChunkLimits,
  reducePlaybackQueueState,
  academicOptions,
  splitOpeningAudioParts,
  sliceTextFromReadingPosition,
} = require('@laginae/note-reader-core');
const { sanitizeAcademicTextForSpeech, sanitizeExtractedTextForSpeech, textKind, editorSource } = require('./speech-text');
const { createIncrementalSpeechChunker, splitTextForSpeechChunks } = require('./sentence-chunker');
const {
  DEFAULT_SETTINGS,
  MICROSOFT_VOICES,
  MIMO_VOICES,
  ONLINE_CHUNK_LIMITS,
  OPENROUTER_MODELS,
  getDefaultOpenRouterVoice,
  getOpenRouterVoices,
  normalizeAzureRegion,
  normalizeSettings,
} = require('./config');
const { extractPdfPages, extractPdfDocument } = require('./pdf-extractor');
const { preparePdfSpeech, preparePdfSelection, uniquePdfRange } = require('./pdf-speech');
const { buildPdfOutline, sectionPages, outlineKey } = require('./pdf-outline');
const { PdfOutlineModal } = require('./pdf-outline-ui');
const { markdownOutline, htmlOutline, sectionText } = require('./document-outline');
const { previewRoot, previewSelection, previewOffset } = require('./markdown-selection');
const { locateMarkdownPreview } = require('./outline-navigation');
const { ReadingHighlights } = require('./reading-highlights');
const { boundaryTracker, speechOffsets } = require('@laginae/note-reader-core/word-sync');
const { spokenSentences } = require('@laginae/note-reader-core/speech-timing');
const { pdfHighlightBlocks, mapSpeechBlocks } = require('./highlight-source');
const { normalizeFootnoteMode, splitFootnotesInRange } = require('./pdf-footnotes');
const { MAX_HTML_BYTES, isHtmlFile, extractHtmlText, extractHtmlTree, htmlReaderDocument, captureHtmlSelection } = require('./html-text');
const { AudioExportModal } = require('./audio-export-ui');
const { synthesizeOnlineChunk, onlineConfiguration } = require('./speech-services');
const { BYOK_PROVIDERS, updateByokProfile, hasByokConsent, grantByokConsent, getByokConfigurationError } = require('./byok');
const { openAiSpeechNotice, REALTIME_VOICES } = require('./openai-speech-policy');

const VIEW_TYPE = 'note-reader-mobile-control';
const GITHUB_ISSUES_URL = 'https://github.com/laginae/note-reader-mobile/issues';
const { QUICK_SPEEDS, addSpeedOptions, showSpeed, createSpeedMenu } = require('./playback-speeds');
const { bindScrub, bufferedEnd, paintBuffer } = require('./timeline-ui');
const { timeline, invalidateEstimate, progressAt, targetAt, estimateTextSeconds, formatDuration } = require('./playback-estimate');
const { markPaused, cancelRewind, resumeWithContext, addComfortSettings, buildRhythm, paceParts, waitForGap } = require('./listening-comfort');
const { recordPreparation, transitionLimit, splitBridge } = require('./adaptive-audio');

const UI = {
  english: {
    title: 'CozyCat Read Aloud Mobile',
    toolbar: 'Reading toolbar',
    openPanel: 'Expand player',
    backToText: 'Back to document',
    closeReader: 'Stop and close reader',
    readingScope: 'Reading scope',
    pdfOutline: 'Document outline',
    exportAudio: 'Export reading audio',
    exportUnavailable: 'Start a reading range with an online engine first. Device system speech cannot be exported.',
    readFootnotes: 'Read PDF footnotes only',
    noFootnotes: 'No confidently identified footnotes were found in this range.',
    idle: 'Ready',
    extracting: 'Extracting PDF locally',
    synthesizing: 'Synthesizing current chunk',
    playing: 'Reading',
    paused: 'Paused',
    audioBlocked: 'Playback needs a user gesture. Tap Resume; the synthesized audio is kept.',
    complete: 'Complete',
    error: 'Error',
    readSelection: 'Read selection',
    readFromSelection: 'Continue from selection',
    readFile: 'Read file',
    resumeFile: 'Resume file',
    pause: 'Pause',
    resume: 'Resume',
    stop: 'Stop',
    previous: 'Previous chunk',
    next: 'Next chunk',
    noSelection: 'Select text in a note or PDF first.',
    noFile: 'Open a Markdown note, local HTML file or PDF first.',
    noResume: 'No saved reading position exists for this file.',
    sourceSelection: 'selection',
    sourceFile: 'file',
    sourceResume: 'saved position',
    progress: (current, total) => `${current} / ${total}`,
    settingsLanguage: 'Settings language',
    settingsLanguageDesc: 'Choose the language used on this settings page.',
    engine: 'Speech engine',
    engineDesc: 'Use a voice exposed by your device, or allow an online engine to process the current text chunk. Offline availability depends on the device voice.',
    system: 'Device system speech',
    azure: 'Microsoft Azure Speech',
    openRouter: 'OpenRouter TTS',
    remote: 'HTTPS remote CosyVoice',
    systemVoice: 'System voice',
    systemVoiceDesc: 'Voices exposed by your device; leaving this blank uses its default. The plugin makes no speech API request in this mode, but some OS voices may require network processing. Choose a downloaded local voice for offline use.',
    deviceDefault: 'Device default',
    consent: 'Allow online processing',
    azureConsentDesc: 'Permit sending the current chunk to the configured Azure Speech resource.',
    openRouterConsentDesc: 'Permit sending the current chunk to OpenRouter and a ZDR-eligible upstream provider.',
    remoteConsentDesc: 'Permit sending the current chunk to the configured HTTPS CosyVoice server.',
    secret: 'API secret',
    azureSecretDesc: 'Select an Obsidian secret containing the Azure Speech resource key.',
    openRouterSecretDesc: 'Select an Obsidian secret containing the OpenRouter API key.',
    remoteSecretDesc: 'Optional Obsidian secret sent as a Bearer token to the remote server.',
    secretUnavailable: 'Obsidian SecretStorage is unavailable. Update Obsidian to 1.11.4 or later.',
    azureCloud: 'Azure cloud',
    publicCloud: 'Azure public cloud',
    chinaCloud: 'Azure China operated by 21Vianet',
    region: 'Azure region',
    voice: 'Voice',
    model: 'TTS model',
    endpoint: 'Remote CosyVoice endpoint',
    endpointDesc: 'HTTPS endpoint accepting JSON input, voice, speed, and response_format. Redirects are refused; the server must allow browser CORS requests.',
    remoteVoice: 'Remote CosyVoice voice',
    speed: 'Speed',
    volume: 'Volume',
    seekBack: 'Back 5 seconds',
    seekForward: 'Forward 5 seconds',
    seekUnavailable: 'Seeking is unavailable for device system speech.',
    currentAudio: 'Current audio',
    systemControls: 'System voice speed and volume changes take effect from the next chunk; device volume also applies.',
    engineTab: 'Engine',
    playbackTab: 'Playback',
    academicTab: 'Reading content',
    rapidStart: 'Rapid start',
    rapidStartDesc: 'Use a complete first sentence of 5–19 characters when possible; otherwise use the normal 20/40-character opening stages.',
    privacyTab: 'Privacy',
    mimo: 'Xiaomi MiMo TTS',
    byok: 'Custom speech API (BYOK)',
    chunks: 'Chunk limits',
    chunksDesc: 'Comma-separated character limits. The default 200,400,800 starts promptly without preparing unused online audio.',
    stripMarkdown: 'Strip Markdown',
    stripMarkdownDesc: 'Remove common Markdown and verbalize short formulas before reading.',
    mathLanguage: 'Math reading language',
    english: 'English',
    chinese: 'Chinese',
    skip: 'Skip math',
    remember: 'Remember reading position',
    rememberDesc: 'Store only a short anchor, file path, page or chunk number, and timestamp; never the complete document text.',
    privacy: 'Privacy boundary',
    privacyDesc: 'The plugin has no developer relay server or usage telemetry. Online engines send text directly to the selected service. Retention and training depend on that service; OpenRouter requests require ZDR and deny provider data collection. Device voice processing depends on the selected installed voice. Settings and optional reading anchors remain in your vault; temporary audio is held in memory until playback cleanup.',
    feedback: 'Feedback and bug reports',
    feedbackDesc: 'Open GitHub Issues. Do not include API keys or private note text.',
    openIssues: 'Open GitHub Issues',
  },
  chinese: {
    title: 'CozyCat 移动朗读',
    toolbar: '朗读工具栏',
    openPanel: '展开播放器',
    backToText: '返回正文',
    closeReader: '停止并关闭朗读器',
    readingScope: '朗读范围',
    pdfOutline: '文档大纲',
    exportAudio: '导出朗读音频',
    exportUnavailable: '请先使用在线引擎开始一个朗读范围。设备系统语音不支持导出。',
    readFootnotes: '只读 PDF 脚注',
    noFootnotes: '此范围内没有可靠识别出的脚注。',
    idle: '已就绪',
    extracting: '正在本地解析 PDF',
    synthesizing: '正在合成当前分段',
    playing: '正在朗读',
    paused: '已暂停',
    audioBlocked: '播放需要手动确认，请点击继续；已保留合成音频，不会重新请求。',
    complete: '朗读完成',
    error: '发生错误',
    readSelection: '朗读选中文字',
    readFromSelection: '从选中位置继续',
    readFile: '朗读当前文件',
    resumeFile: '从保存位置继续',
    pause: '暂停',
    resume: '继续',
    stop: '停止',
    previous: '上一分段',
    next: '下一分段',
    noSelection: '请先在笔记或 PDF 中选择文字。',
    noFile: '请先打开 Markdown 笔记、本地 HTML 文件或 PDF。',
    noResume: '当前文件没有已保存的朗读位置。',
    sourceSelection: '选中文字',
    sourceFile: '当前文件',
    sourceResume: '保存位置',
    progress: (current, total) => `${current} / ${total}`,
    settingsLanguage: '设置界面语言',
    settingsLanguageDesc: '选择本设置页面使用的语言。',
    engine: '语音引擎',
    engineDesc: '使用设备提供的音色，或授权在线引擎处理当前朗读分段。能否离线使用取决于设备音色。',
    system: '设备系统语音',
    azure: 'Microsoft Azure Speech',
    openRouter: 'OpenRouter TTS',
    remote: 'HTTPS 远程 CosyVoice',
    systemVoice: '系统音色',
    systemVoiceDesc: '未选择时使用设备默认音色。本模式下插件不请求语音 API，但部分系统音色可能需要联网处理；离线使用请选择已下载的本地音色。',
    deviceDefault: '设备默认音色',
    consent: '允许在线处理',
    azureConsentDesc: '允许把当前分段发送到配置的 Azure Speech 资源。',
    openRouterConsentDesc: '允许把当前分段发送给 OpenRouter 及符合 ZDR 的上游服务商。',
    remoteConsentDesc: '允许把当前分段发送到配置的 HTTPS CosyVoice 服务器。',
    secret: 'API 秘密',
    azureSecretDesc: '选择保存 Azure Speech 资源密钥的 Obsidian 秘密。',
    openRouterSecretDesc: '选择保存 OpenRouter API 密钥的 Obsidian 秘密。',
    remoteSecretDesc: '可选；作为 Bearer 令牌发送给远程服务器的 Obsidian 秘密。',
    secretUnavailable: 'Obsidian SecretStorage 不可用，请升级到 Obsidian 1.11.4 或更高版本。',
    azureCloud: 'Azure 云环境',
    publicCloud: 'Azure 公有云',
    chinaCloud: '由世纪互联运营的 Azure 中国区',
    region: 'Azure 区域',
    voice: '音色',
    model: 'TTS 模型',
    endpoint: '远程 CosyVoice 接口',
    endpointDesc: '必须使用 HTTPS，并接收 input、voice、speed 和 response_format JSON 字段。拒绝重定向，服务器须允许浏览器 CORS 请求。',
    remoteVoice: '远程 CosyVoice 音色',
    speed: '播放倍速',
    volume: '音量',
    seekBack: '后退 5 秒',
    seekForward: '前进 5 秒',
    seekUnavailable: '设备系统语音不支持按秒跳转。',
    currentAudio: '当前音频',
    systemControls: '系统语音的倍速和音量调整从下一分段生效，也受设备音量控制。',
    engineTab: '语音引擎',
    playbackTab: '播放设置',
    academicTab: '阅读内容',
    rapidStart: '极速起读',
    rapidStartDesc: '首个完整句子为 5–19 字时优先起读，否则使用常规 20/40 字起读门槛。',
    privacyTab: '隐私帮助',
    mimo: '小米 MiMo TTS',
    byok: '自定义语音 API (BYOK)',
    chunks: '分段长度',
    chunksDesc: '以英文逗号分隔。默认 200,400,800，能够较快开始且不会提前合成未使用的在线音频。',
    stripMarkdown: '移除 Markdown 格式',
    stripMarkdownDesc: '朗读前移除常见 Markdown，并把短公式转换为可朗读文本。',
    mathLanguage: '数学公式朗读语言',
    english: '英语',
    chinese: '中文',
    skip: '跳过公式',
    remember: '记住朗读位置',
    rememberDesc: '只保存短文本锚点、文件路径、页码或分段号和时间，不保存完整正文。',
    privacy: '隐私边界',
    privacyDesc: '插件没有开发者中转服务器，也不内置使用情况遥测。在线语音将文本直接发送到所选服务，数据留存和训练政策取决于该服务；OpenRouter 请求要求 ZDR 并拒绝供应商收集数据。系统语音的处理方式取决于所选设备音色。配置和可选续读记录保存在仓库，临时音频保存在内存中并在播放清理时释放。',
    feedback: '反馈与问题报告',
    feedbackDesc: '打开 GitHub Issues。请勿提交 API 密钥或私密笔记正文。',
    openIssues: '打开 GitHub Issues',
  },
};

function getUi(settings) {
  return UI[settings.settingsLanguage === 'chinese' ? 'chinese' : 'english'];
}

function detectSettingsLanguage() {
  const candidates = [];
  try { const m = globalThis.moment?.locale?.(); if (typeof m === 'string' && m.trim()) candidates.push(m); } catch {}
  try { const s = globalThis.localStorage?.getItem?.('language'); if (typeof s === 'string' && s.trim()) candidates.push(s); } catch {}
  try { const n = globalThis.navigator?.language; if (typeof n === 'string' && n.trim()) candidates.push(n); } catch {}
  const locale = candidates[0] || '';
  return /^zh(?:[-_]|$)/i.test(locale.trim()) ? 'chinese' : 'english';
}

function sentenceBoundaryTracker(source, spoken, offset = 0) {
  const offsets = speechOffsets(source, spoken);
  if (!offsets || !Number.isInteger(offset) || offset < 0) return () => null;
  const sentences = spokenSentences(source);
  let last = -1, index = 0;
  return event => {
    if (event?.name !== 'sentence' || !Number.isInteger(event.charIndex) || event.charIndex <= last || event.charIndex >= spoken.length) return null;
    let at = offsets[event.charIndex];
    while (at < source.length && /\s/.test(source[at])) at++;
    while (index < sentences.length && sentences[index].end <= at) index++;
    const sentence = sentences[index];
    if (!sentence || sentence.start > at || sentence.end <= at) return null;
    last = event.charIndex;
    return { sentence: { start: sentence.start + offset, end: sentence.end + offset }, word: null };
  };
}

function parseChunkLimitsInput(value) {
  const tokens = String(value || '').split(',').map(s => s.trim());
  const valid = tokens.length > 0 && tokens.every(s => /^[1-9]\d*$/.test(s));
  const normalized = parseChunkLimits(value, ONLINE_CHUNK_LIMITS).join(',');
  return { valid, normalized };
}

const PRESERVED_RESET_KEYS = [
  'settingsLanguage',
  'azureSecretName', 'azureCloud', 'azureRegion', 'azureConsent',
  'openRouterSecretName', 'openRouterConsent', 'strictSpeechRoutes',
  'remoteEndpoint', 'remoteSecretName', 'remoteConsent',
  'mimoSecretName', 'mimoConsent',
  'byokProfile', 'readingPositions',
];

// System narration sets volume on each utterance, not on an audio element.
function canAdjustVolume(settings) {
  return settings.speechEngine === 'system' || supportsPlaybackVolume();
}

function resetSettings(current) {
  const next = normalizeSettings(null);
  for (const key of PRESERVED_RESET_KEYS) {
    if (current && Object.hasOwn(current, key)) next[key] = current[key];
  }
  return normalizeSettings(next);
}

function isTextInputTarget(target) {
  if (!target || typeof target !== 'object') {
    return false;
  }
  const tagName = String(target.tagName || '').toLowerCase();
  return Boolean(target.isContentEditable || ['input', 'textarea', 'select', 'button'].includes(tagName));
}

function getWindowSelectionContext() {
  if (typeof window === 'undefined' || typeof window.getSelection !== 'function') {
    return { pageNumber: 1, text: '' };
  }
  const selection = window.getSelection();
  const text = selection ? String(selection.toString() || '').trim() : '';
  let element = selection && selection.anchorNode;
  if (element && element.nodeType !== 1) {
    element = element.parentElement;
  }
  const pageElement = element && typeof element.closest === 'function'
    ? element.closest('[data-page-number], .pdf-page, .page')
    : null;
  const candidates = pageElement ? [
    pageElement.getAttribute && pageElement.getAttribute('data-page-number'),
    pageElement.getAttribute && pageElement.getAttribute('aria-label'),
    pageElement.id,
  ] : [];
  let pageNumber = 1;
  for (const candidate of candidates) {
    const match = /(?:page[-_ ]*)?(\d+)/i.exec(String(candidate || ''));
    if (match) {
      pageNumber = Math.max(1, Math.floor(Number(match[1]) || 1));
      break;
    }
  }
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const pageAt = node => {
    const element = node?.nodeType === 1 ? node : node?.parentElement;
    const page = element?.closest?.('[data-page-number], .pdf-page, .page');
    return Number(page?.getAttribute?.('data-page-number')) || pageNumber;
  };
  const start = range ? pageAt(range.startContainer) : pageNumber;
  const end = range ? pageAt(range.endContainer) : pageNumber;
  return { pageNumber: Math.min(start, end), endPageNumber: Math.max(start, end), text };
}

function clockLabel(value) {
  return `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`;
}

function createButton(parent, options) {
  const button = parent.createEl('button', {
    cls: options.iconOnly
      ? 'note-reader-mobile-icon-button'
      : 'note-reader-mobile-command-button',
  });
  button.type = 'button';
  button.disabled = options.disabled === true;
  button.setAttr('aria-label', options.label);
  button.setAttr('title', options.tooltip || options.label);
  if (options.icon) {
    const icon = button.createSpan({ cls: 'note-reader-mobile-button-icon' });
    setIcon(icon, options.icon);
  }
  if (!options.iconOnly) {
    button.createSpan({ text: options.label });
  }
  button.addEventListener('click', options.onClick);
  return button;
}

class NoteReaderMobileView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType() {
    return VIEW_TYPE;
  }

  getDisplayText() {
    return getUi(this.plugin.settings).title;
  }

  getIcon() {
    return 'audio-lines';
  }

  async onOpen() {
    this.plugin.renderView(this.contentEl);
  }

  async onClose() {
    this.plugin.playerViews?.get(this.contentEl)?.dragging.dispose();
  }
}

class NoteReaderMobilePlugin extends Plugin {
  async onload() {
    this.onPreferenceConflict = message => new Notice(message, 9000);
    const stored = await loadInitialPreferences(this);
    this.settings = normalizeSettings(stored);
    if (!stored) this.settings.settingsLanguage = detectSettingsLanguage();
    registerOcr(this);
    require('./pronunciation').registerPronunciation(this, Modal, Notice);
    startDeviceCacheMaintenance(this);
    registerReadingMenu(this, snapshot => this.runSafely(() => this.startTextSession(snapshot.text, {
      file: snapshot.file, kind: 'markdown', sourceLabel: snapshot.file.basename || snapshot.file.name,
      sourceText: snapshot.sourceText, sourceOffset: snapshot.start, selectionOnly:snapshot.selection,
    })), message => new Notice(message));
    this.settings.readingPositions = normalizeReadingPositions(this.settings.readingPositions);
    this.queue = createPlaybackQueueState();
    this.sessionId = 0;
    this.runId = 0;
    this.sourceLabel = '';
    this.statusDetail = '';
    this.phaseOverride = '';
    this.activeAudio = null;
    this.activeAudioUrl = '';
    this.activeUtterance = null;
    this.activePlaybackSettle = null;
    this.pauseRequested = false;
    this.resumeWaiters = [];
    this.backgroundControls = new BackgroundAudioControls(this);
    this.sleepTimer = withPlaybackLevels(mobileSleepTimer(this));
    this.register(() => this.backgroundControls.dispose());
    this.lastSpeechConfiguration = this.speechConfigurationKey();
    installMiniOutline(this);

    this.registerView(VIEW_TYPE, (leaf) => new NoteReaderMobileView(leaf, this));
    this.addRibbonIcon('audio-lines', getUi(this.settings).toolbar, () => this.showToolbar());
    const addCommand = require('./command-language').localizedCommands(this);
    addCommand('显示朗读工具栏', { id: 'open-reader', name: 'Show reading toolbar', callback: () => this.showToolbar() });
    addCommand('展开朗读面板', { id: 'open-reader-panel', name: 'Expand reader panel', callback: () => this.runSafely(() => this.activateView()) });
    addCommand('停止并关闭朗读器', { id: 'close-reader', name: 'Stop and close reader', callback: () => this.runSafely(() => this.closeReader()) });
    addCommand('朗读选中文字', { id: 'read-selection', name: 'Read selected text', callback: () => this.runSafely(() => this.readSelection()) });
    addCommand('跟读模式', { id:'shadowing', name:'Shadowing',
      callback: () => this.openPractice() });
    addCommand('重听当前小段', { id:'replay-audio-part', name:'Replay current audio part',
      checkCallback: checking => this.canReplay() && (checking || this.replayPart()) });
    addCommand('从选区开始朗读', { id: 'read-from-selection', name: 'Continue reading from selection', callback: () => this.runSafely(() => this.readFromSelection()) });
    addCommand('朗读当前笔记或 PDF', { id: 'read-file', name: 'Read active note or PDF', callback: () => this.runSafely(() => this.readFile()) });
    for (const selected of [false,true]) {
      addCommand(selected ? '预览 PDF 选区朗读文本' : '预览 PDF 本页朗读文本', {
        id:selected?'preview-pdf-selection-speech':'preview-pdf-page-speech',
        name:selected?'Preview selected PDF text':'Preview current PDF page',
        callback:()=>this.openPdfPreview(selected)});
    }
    addCommand('打开 PDF 大纲', { id: 'pdf-outline', name: 'Open PDF outline', callback: () => this.openPdfOutline() });
    addCommand('将当前朗读范围导出为 WAV', { id: 'export-audio', name: 'Export current reading range to WAV', callback: () => this.openAudioExport() });
    addCommand('只读 PDF 脚注', { id: 'read-pdf-footnotes', name: 'Read PDF footnotes only', callback: () => this.runSafely(() => this.readFootnotes()) });
    addCommand('续读当前文件', { id: 'resume-file', name: 'Resume active file', callback: () => this.runSafely(() => this.resumeFile()) });
    addCommand('暂停或继续朗读', { id: 'toggle-pause', name: 'Pause or resume reading', callback: () => this.togglePause() });
    addCommand('复制播放等待时间统计', { id: 'copy-playback-timings', name: 'Copy playback waiting-time summary', callback: async () => {
      try {
        await navigator.clipboard.writeText(JSON.stringify(this.playbackTimings?.snapshot() || {}, null, 2));
        new Notice(this.settings.settingsLanguage === 'chinese' ? '已复制本地等待统计（不含正文或密钥）。' : 'Local timing summary copied (no text or keys).');
      } catch {
        new Notice(this.settings.settingsLanguage === 'chinese' ? '无法写入剪贴板，播放未受影响。' : 'Clipboard unavailable. Playback is unchanged.');
      }
    } });
    addCommand('停止朗读', { id: 'stop-reading', name: 'Stop reading', callback: () => this.stopReading() });
    this.readerSettingsTab = new NoteReaderMobileSettingTab(this.app, this);
    this.addSettingTab(this.readerSettingsTab);
    for (const event of ['active-leaf-change', 'file-open', 'layout-change']) {
      this.registerEvent(this.app.workspace.on(event, () => {
        this.syncToolbar();
        this.readingHighlights?.restoreView();
      }));
    }
    this.registerEvent(this.app.workspace.on('editor-change', (_editor, view) => {
      if (this.selectionSnapshot?.filePath === view?.file?.path) this.selectionSnapshot = null;
      this.readingHighlights?.update();
    }));
    this.registerEvent(this.app.vault.on('modify', (file) => {
      if (this.selectionSnapshot?.filePath === file.path) this.selectionSnapshot = null;
      if (this.pdfOutlineCache?.path === file.path) this.pdfOutlineCache = null;
      this.readingHighlights?.update();
    }));
    this.registerDomEvent(document, 'selectionchange', () => this.captureSelection());
    this.registerDomEvent(document, 'pointerdown', (event) => {
      const source = this.getSourceLeaf();
      if (source?.view?.contentEl?.contains(event.target)) this.selectionSnapshot = null;
    });

    this.registerDomEvent(document, 'keydown', (event) => {
      if (isTextInputTarget(event.target) || event.altKey || event.ctrlKey || event.metaKey || event.repeat
        || !event.target?.closest?.('.note-reader-mobile-root')) {
        return;
      }
      if (event.code === 'Space' && this.queue.items.length) {
        event.preventDefault();
        this.togglePause();
      } else if (event.code === 'ArrowLeft' && this.queue.items.length) {
        event.preventDefault();
        this.seekAudioBy(-5);
      } else if (event.code === 'ArrowRight' && this.queue.items.length) {
        event.preventDefault();
        this.seekAudioBy(5);
      }
    });
    this.registerDomEvent(document, 'visibilitychange', () => this.onReadingVisibility(document.hidden));
    this.registerDomEvent(window, 'pagehide', () => this.pauseReading());
    this.registerDomEvent(document, 'freeze', () => this.pauseReading());
  }

  onReadingVisibility(hidden) {
    if (!hidden) this.activeAudio?.wordSync?.tick();
    this.readingHighlights?.update();
    if (hidden) {
      if (this.queue.items.length && !mayPlayHidden(this.settings)) this.pauseReading();
    } else {
      this.renderViews();
      this.readingHighlights?.restoreView();
    }
  }

  onunload() {
    this.readerSettingsTab?.hide?.();
    this.hidePlaybackControlNotice();
    this.ocrModal?.close();
    this.pdfPreview?.close();
    this.readingHighlights?.dispose();
    this.exportModal?.close();
    this.clearHtmlSelectionListener();
    this.outlineModal?.close();
    this.pdfOutlineCache = null;
    this.toolbarEnabled = false;
    this.removeToolbar();
    this.selectionSnapshot = null;
    this.stopReading({ quiet: true });
  }

  t(en, zh) {
    return this.settings.settingsLanguage === 'chinese' ? zh : en;
  }

  async saveSettings() {
    this.settings = normalizeSettings(this.settings);
    const configuration = this.speechConfigurationKey();
    if (this.lastSpeechConfiguration && configuration !== this.lastSpeechConfiguration) this.stopReading({ quiet: true });
    this.lastSpeechConfiguration = configuration;
    this.settings.readingPositions = normalizeReadingPositions(this.settings.readingPositions);
    await savePreferences(this, this.settings);
    this.readerSettingsTab?.refreshOverview?.();
    this.miniOutline?.sync();
  }

  speechConfigurationKey() {
    // Reading preferences shape the next prepared text, not the current voice session.
    const { highlightDetail, resumeRewindSeconds, naturalPauses, volumeLeveling, proseBrackets, readingProfile, academicMathMode, academicMathStyle, academicIntervalStyle, academicFunctionStyle, academicTableMode, academicTableRepeatHeaders, academicSkipNotice, ...other } = this.settings;
    const { miniOutlineMode, miniOutlineSide, miniOutlineHover, miniOutlineDepth, miniOutlineTransparent, miniOutlineDoubleClick, miniOutlineWidth, miniOutlineTitleLines, miniOutlineStartup, miniOutlinePlaybackDisplay, miniOutlineCollapsedStyle, floatingPauseButton, floatingButtonStyle, catSize, catMotion, catDrag, catSleep, floatingStopButton, floatingSeekButtons, floatingSpeedButtons, floatingRightClickVolume, floatingExtra1, floatingExtra2, floatingExtra3, practicePreset, ocrEnabled, readingHighlight, readingFollow, persistentAudioCache, backgroundAudio, readingContextMenu, readingFloatingToolbar, readingFloatingAction, speed, volume, settingsLanguage, readingPositions, rememberReadingPosition, chunkLimits, stripMarkdown, mathReadingLanguage, pdfSkipHeaders, pdfFootnoteMode, speechTerms, speechTermsEnabled, ...speech } = other;
    return JSON.stringify(speech);
  }

  getChunkLimits() {
    const cap = this.settings.speechEngine === 'mimo' || (this.settings.speechEngine === 'byok'
      && this.settings.byokProfile?.provider === 'openai-realtime') ? 200 : this.settings.speechEngine === 'system' ? Infinity : 800;
    return parseChunkLimits(this.settings.chunkLimits, ONLINE_CHUNK_LIMITS).map((limit) => Math.min(limit, cap));
  }

  async updateRemoteEndpoint(value) {
    const endpoint = String(value || '').trim();
    if (endpoint !== this.settings.remoteEndpoint) {
      this.settings.remoteEndpoint = endpoint;
      this.settings.remoteSecretName = '';
      this.settings.remoteConsent = false;
    }
    await this.saveSettings();
  }

  runSafely(action) {
    void Promise.resolve()
      .then(action)
      .catch((error) => this.fail(error));
  }

  async activateView() {
    this.captureSelection();
    const source = this.getSourceLeaf();
    if (source) this.sourceLeaf = source;
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE);
    const leaf = leaves[0]
      || (this.app.workspace.getLeaf ? this.app.workspace.getLeaf(true) : this.app.workspace.getRightLeaf(false));
    if (!leaf) {
      return;
    }
    if (!leaves.length) {
      await leaf.setViewState({ active: true, type: VIEW_TYPE });
    }
    await this.app.workspace.revealLeaf(leaf);
  }

  getSourceLeaf() {
    const active = require('./workspace-focus').workspaceFocus(this.app.workspace).leaf;
    if (active?.view?.file) return active;
    // Only fall back while our own panel is active, never from an unrelated tab.
    if (active?.view?.getViewType?.() === VIEW_TYPE && this.sourceLeaf?.view?.containerEl?.isConnected) return this.sourceLeaf;
    return null;
  }

  captureSelection() {
    const leaf = this.getSourceLeaf();
    const view = leaf?.view;
    if (!view?.file) return;
    const preview = textKind(view.file) === 'markdown' && view.getMode?.() === 'preview';
    if (!preview && require('./workspace-focus').workspaceFocus(this.app.workspace).leaf !== leaf) return;
    const editorText = view.getMode?.() === 'preview' ? '' : String(view.editor?.getSelection?.() || '').trim();
    let context;
    if (preview) {
      context = previewSelection(view);
      if (context?.invalid || !this.selectionSnapshot?.rendered) this.selectionSnapshot = null;
    } else if (isHtmlFile(view.file)) {
      const htmlDocument = htmlReaderDocument(view);
      const captured = captureHtmlSelection(htmlDocument);
      if (captured) context = { ...captured, htmlDocument };
    } else if (editorText) {
      context = { text: editorText, from: view.editor.getCursor('from'), pageNumber: 1 };
    } else if (typeof window !== 'undefined') {
      const selection = window.getSelection?.();
      if (!selection?.anchorNode || !selection.focusNode
        || !view.contentEl?.contains(selection.anchorNode) || !view.contentEl.contains(selection.focusNode)) return;
      context = getWindowSelectionContext();
    }
    if (!context?.text) return;
    this.sourceLeaf = leaf;
    this.selectionSnapshot = { ...context, leaf, filePath: view.file.path, mtime: view.file.stat?.mtime };
  }

  getSelectionSnapshot() {
    this.captureSelection();
    const saved = this.selectionSnapshot;
    const leaf = this.getSourceLeaf();
    const view = leaf?.view;
    if (saved && view?.file && textKind(view.file) === 'markdown') {
      const preview = view.getMode?.() === 'preview';
      if (preview !== !!saved.rendered || (preview && (saved.from || saved.view !== view
        || saved.file !== view.file || saved.root !== previewRoot(view) || saved.root?.isConnected === false))) {
        this.selectionSnapshot = null;
        return null;
      }
    }
    return saved && saved.leaf === leaf && saved.filePath === leaf?.view?.file?.path
      && saved.mtime === leaf.view.file.stat?.mtime
      && (!isHtmlFile(leaf.view.file) || saved.htmlDocument === htmlReaderDocument(leaf.view)) ? saved : null;
  }

  showToolbar() {
    this.captureSelection();
    this.toolbarEnabled = true;
    this.syncToolbar();
    if (!this.getSourceLeaf()) new Notice(getUi(this.settings).noFile);
  }

  removeToolbar() {
    this.dock?.host.removeClass('note-reader-mobile-docked-view');
    this.dock?.root.remove();
    this.dock = null;
    this.miniOutline?.schedule();
  }

  async closeReader(stop = true) {
    if (stop) {
      this.toolbarEnabled = false;
      this.stopReading({ quiet: true });
      this.removeToolbar();
    } else this.toolbarEnabled = true;
    const source = this.getSourceLeaf() || this.sourceLeaf;
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) leaf.detach();
    if (source?.view?.containerEl?.isConnected) await this.app.workspace.revealLeaf(source);
    if (stop) this.selectionSnapshot = null;
    this.syncToolbar();
  }

  syncToolbar() {
    this.readingHighlights?.update();
    if (!this.toolbarEnabled) return;
    const leaf = this.getSourceLeaf();
    const host = leaf?.view?.containerEl;
    if (!host || !['md', 'markdown', 'txt', 'pdf', 'html', 'htm'].includes(String(leaf.view.file?.extension).toLowerCase())) {
      this.removeToolbar();
      return;
    }
    this.sourceLeaf = leaf;
    this.syncHtmlSelectionListener(leaf);
    if (this.dock?.host === host && this.dock.root.isConnected && this.dock.language === this.settings.settingsLanguage) {
      this.updateToolbar();
      return;
    }
    this.removeToolbar();
    const ui = getUi(this.settings);
    host.addClass('note-reader-mobile-docked-view');
    const root = host.createDiv({ cls: 'note-reader-mobile-dock' });
    // Keep controls above the scrollable document, away from iOS floating navigation.
    let content = leaf.view.contentEl;
    while (content?.parentElement && content.parentElement !== host) content = content.parentElement;
    if (content?.parentElement === host) host.insertBefore(root, content);
    else host.insertBefore(root, host.firstElementChild);
    root.setAttr('role', 'region'); root.setAttr('aria-label', ui.toolbar);
    root.addEventListener('pointerdown', () => this.captureSelection(), true);
    const header = root.createDiv({ cls: 'note-reader-mobile-dock-header' });
    const scope = header.createEl('select');
    scope.setAttr('aria-label', ui.readingScope);
    for (const [value, label] of [['file', ui.readFile], ['selection', ui.readSelection], ['from', ui.readFromSelection], ['saved', ui.resumeFile], ['footnotes', ui.readFootnotes]]) {
      const option = scope.createEl('option', { text: label }); option.value = value;
    }
    scope.value = this.readingScope || 'file';
    scope.addEventListener('change', () => {
      if (this.nextPractice?.mode === 'selection' && scope.value !== 'selection') this.nextPractice = null;
      this.readingScope = scope.value;
      this.updateToolbar();
    });
    const sessionInfo = header.createDiv({ cls: 'note-reader-mobile-session' });
    const sleep = createButton(sessionInfo, { icon: 'moon', iconOnly: true,
      label: this.settings.settingsLanguage === 'chinese' ? '睡眠定时' : 'Sleep timer',
      onClick: () => this.sleepTimer?.open(sleep, this.settings.settingsLanguage === 'chinese') });
    sleep.addClass('cozy-sleep');
    const follow = createButton(sessionInfo, { icon:'move-vertical', iconOnly:true, label:ui.toolbar,
      onClick: () => this.runSafely(() => this.toggleReadingFollow()) });
    const status = sessionInfo.createDiv({ cls: 'note-reader-mobile-dock-status' });
    const outline = createButton(header, { icon: 'list-tree', iconOnly: true, label: ui.pdfOutline, onClick: () => this.toggleMiniOutline() });
    outline.setAttribute('data-cozy-mini-toggle', '');
    const highlight = createButton(header, { icon: 'highlighter', iconOnly: true, label: this.settings.settingsLanguage === 'chinese' ? '高亮朗读段落' : 'Highlight reading passage', onClick: () => this.runSafely(async () => {
      this.settings.readingHighlight = !this.settings.readingHighlight;
      await this.saveSettings();
      this.readingHighlights?.update(true);
      this.activeAudio?.wordSync?.tick();
      this.notifyUntimedCacheIfNeeded(this.activeAudio);
      this.renderViews();
    }) });
    createButton(header, { icon: 'panel-top', iconOnly: true, label: ui.openPanel, onClick: () => this.runSafely(() => this.activateView()) });
    createButton(header, { icon: 'x', iconOnly: true, label: ui.closeReader, onClick: () => this.runSafely(() => this.closeReader()) });
    const controls = root.createDiv({ cls: 'note-reader-mobile-dock-controls' });
    const previous = createButton(controls, { icon: 'skip-back', iconOnly: true, label: ui.previous, onClick: () => this.moveChunk(-1) });
    const play = createButton(controls, { icon: 'play', iconOnly: true, label: ui.readFile, onClick: () => {
      if (this.queue.items.length && !['complete', 'error'].includes(this.queue.status)) this.togglePause();
      else this.runSafely(() => this[({ selection: 'readSelection', from: 'readFromSelection', saved: 'resumeFile', footnotes: 'readFootnotes' })[scope.value] || 'readFile']());
    } });
    const stop = createButton(controls, { icon: 'square', iconOnly: true, label: ui.stop, onClick: () => this.stopReading({ quiet: true }) });
    play.addClass('cozy-mobile-play');
    const next = createButton(controls, { icon: 'skip-forward', iconOnly: true, label: ui.next, onClick: () => this.moveChunk(1) });
    const timeline = controls.createDiv({ cls: 'note-reader-mobile-dock-timeline' });
    const seek = timeline.createEl('input', { cls: 'note-reader-mobile-range' });
    seek.type = 'range'; seek.min = '0'; seek.max = '1'; seek.step = '0.1';
    seek.setAttr('aria-label', ui.currentAudio);
    const time = timeline.createDiv({ cls: 'note-reader-mobile-audio-time' });
    const outcome = root.createDiv({ cls: 'cozy-mobile-outcome' });
    outcome.setAttr('role', 'status');
    let scrubbing = false;
    seek.addEventListener('input', () => { scrubbing = true; });
    seek.addEventListener('change', () => { this.seekAudioTo(Number(seek.value)); scrubbing = false; this.updateToolbar(); });
    seek.addEventListener('blur', () => { scrubbing = false; this.updateToolbar(); });
    const speed = controls.createEl('select'); speed.setAttr('aria-label', ui.speed);
    addSpeedOptions(speed);
    speed.addEventListener('change', () => this.runSafely(() => this.setPlaybackSpeed(Number(speed.value))));
    this.dock = { root, host, header, outline, highlight, language: this.settings.settingsLanguage, scope, play, stop, previous, next, seek, speed, status, sessionInfo, sleep, follow, time, timeline, outcome, isScrubbing: () => scrubbing };
    this.updateToolbar();
  }

  locateCurrentReading() {
    const data=this.readingHighlights?.current(true);
    if (data && require('./reading-follow').locateReadingTarget(data)) {
      this.readingHighlights.session.followPaused=false;
      this.updateFollowControls();
    } else new Notice(this.settings.settingsLanguage==='chinese'?'请返回正在朗读的文档后定位。':'Return to the reading document to locate the passage.');
  }

  followSession() {
    const s = this.readingHighlights?.session;
    if (!s || !this.queue.items.length || ['complete', 'error'].includes(this.queue.status)) return null;
    return this.getSourceLeaf()?.view?.file === s.file ? s : null;
  }

  async toggleReadingFollow() {
    const session = this.followSession();
    if (!session) return;
    const resume = this.settings.readingFollow && session.followPaused;
    if (!resume) this.settings.readingFollow = !this.settings.readingFollow;
    session.followPaused = false;
    this.readingHighlights.update(true, true);
    this.updateFollowControls();
    if (!resume) await this.saveSettings();
  }

  updateFollowControls() {
    this.paintFollowButton(this.dock?.follow);
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) this.paintFollowButton(this.playerViews?.get(leaf.view?.contentEl)?.follow);
  }

  paintFollowButton(button) {
    if (!button) return;
    const session = this.followSession(), zh = this.settings.settingsLanguage === 'chinese';
    button.hidden = !session;
    if (!session) return;
    const enabled = this.settings.readingFollow, paused = enabled && session?.followPaused;
    const label = paused ? (zh ? '跟随已暂停，点击恢复' : 'Following paused: tap to resume')
      : enabled ? (zh ? '自动跟随已开启，点击关闭' : 'Auto-follow on: tap to turn off')
        : (zh ? '开启自动跟随（实验性）' : 'Enable auto-follow (experimental)');
    if (button.followLabel === label) return;
    button.followLabel = label;
    setIcon(button.firstElementChild, paused ? 'circle-pause' : 'move-vertical');
    button.setAttr('aria-pressed', String(enabled && !paused));
    button.removeAttribute?.('title');
    button.setAttr('aria-label', label);
    button.toggleClass('is-paused', !!paused);
  }

  openPractice() {
    if (this.previewOwner || this.phaseOverride === 'extracting') return;
    showPractice(this, () => this.practice, () => this.renderViews(), Modal, Setting);
  }

  practiceStep(delta) {
    const p=this.practice, index=this.queue.currentIndex;
    if (!p?.sentences || index<0) return null;
    const system=this.settings.speechEngine==='system';
    if (system ? !this.activeUtterance && !p.waiting : !this.activeAudio) return null;
    const count=i=>system ? (i===index ? p.units?.length : practiceSentences(this.queue.items[i].text).length)
      : this.onlinePlans.get(i)?.length;
    let target=index, part=(system ? p.unitIndex || 0 : this.playingPartIndex || 0)+delta;
    if (part<0) {
      if (!index || !count(index-1)) return null;
      target--;part=count(target)-1;
    } else if (part>=count(index)) {
      if (!this.queue.items[index+1]) return null;
      target++;part=0;
    }
    if (!system && (delta<0 || p.cacheOnly)) {
      const key=this.onlinePlans.get(target)?.[part]?.key;
      if (!key || this.preparationPool.state(key)!=='ready') return null;
    }
    return {index:target,part,partFraction:0};
  }

  practiceAction(id,owner) {
    if (!owner || owner!==this.practice || owner.mode==='off') return;
    if (id==='toggle') return this.togglePause();
    if (id==='exit') { owner.configure({mode:'off'}); this.renderViews(); return; }
    if (id==='skip') return owner.skipGap();
    const target=this.practiceStep(id==='prev'?-1:1);
    if (target) this.selectChunk(target.index,target);
  }

  practiceStatus() {
    return practiceLabel(this.practice || this.nextPractice, this.settings.settingsLanguage === 'chinese');
  }

  updateToolbar() {
    const refs = this.dock;
    if (!refs) return;
    const ui = getUi(this.settings);
    const isPdf = String(this.getSourceLeaf()?.view.file?.extension).toLowerCase() === 'pdf';
    const hasOutline = ['pdf', 'md', 'markdown', 'html', 'htm'].includes(String(this.getActiveFile()?.extension).toLowerCase());
    refs.highlight.setAttr('aria-pressed', String(this.settings.readingHighlight !== false));
    refs.outline.hidden = !hasOutline;
    refs.header.toggleClass('has-pdf-outline', hasOutline);
    const footnotesOption = Array.from(refs.scope.children).find((child) => child.value === 'footnotes');
    footnotesOption.hidden = footnotesOption.disabled = !isPdf;
    if (!isPdf && refs.scope.value === 'footnotes') { refs.scope.value = 'file'; this.readingScope = 'file'; }
    const active = this.queue.items.length > 0 && !['complete', 'error'].includes(this.queue.status);
    practiceScope(refs.scope, !active && this.nextPractice?.mode === 'selection');
    const label = active ? (this.pauseRequested ? ui.resume : ui.pause) : ui[({ selection: 'readSelection', from: 'readFromSelection', saved: 'resumeFile', footnotes: 'readFootnotes' })[refs.scope.value] || 'readFile'];
    const icon = active && !this.pauseRequested ? 'pause' : 'play';
    if (refs.icon !== icon) { setIcon(refs.play.firstElementChild, icon); refs.icon = icon; }
    refs.play.setAttr('aria-label', label); refs.play.setAttr('title', label);
    refs.scope.disabled = !!active || this.phaseOverride === 'extracting';
    refs.sessionInfo.hidden = !refs.scope.disabled;
    refs.scope.hidden = refs.scope.disabled;
    refs.header.toggleClass('has-session', !refs.sessionInfo.hidden);
    this.paintFollowButton(refs.follow);
    refs.play.disabled = this.phaseOverride === 'extracting';
    refs.stop.disabled = !this.queue.items.length && this.phaseOverride !== 'extracting';
    refs.previous.disabled = this.queue.currentIndex <= 0;
    refs.next.disabled = this.queue.currentIndex < 0 || this.queue.currentIndex >= this.queue.items.length - 1;
    refs.seek.disabled = !this.canSeekAudio();
    if (!refs.isScrubbing()) {
      refs.seek.max = String(this.canSeekAudio() ? this.activeAudio.duration : 1);
      refs.seek.value = String(this.canSeekAudio() ? this.activeAudio.currentTime : 0);
    }
    showSpeed(refs.speed, this.settings.speed);
    refs.timeline.hidden = this.settings.speechEngine === 'system' || !active;
    const clock = this.canSeekAudio() ? clockLabel(this.activeAudio.currentTime) + ' / ' + clockLabel(this.activeAudio.duration) : '';
    if (refs.time.textContent !== clock) refs.time.textContent = clock;
    const phase = this.pauseRequested ? 'paused' : this.phaseOverride || this.queue.status;
    const path = getCurrentPlaybackItem(this.queue)?.metadata?.filePath;
    const filename = path ? path.split('/').pop() : '';
    const state = ui[phase] || ui.idle;
    const outcome = phase === 'error' ? this.statusDetail || state : phase === 'complete' ? state : '';
    if (refs.outcome.textContent !== outcome) refs.outcome.textContent = outcome;
    refs.outcome.hidden = !outcome;
    refs.outcome.toggleClass('is-error', phase === 'error');
    const detail = filename && path !== this.getSourceLeaf()?.view.file?.path ? filename
      : active ? ui.progress(Math.max(0, this.queue.currentIndex + 1), this.queue.items.length) : '';
    const practice = this.practiceStatus();
    const pending = !this.pauseRequested && ['extracting','synthesizing'].includes(phase) && this.statusDetail;
    const zhSleep = this.settings.settingsLanguage === 'chinese';
    this.sleepTimer?.paint(refs.sleep, zhSleep);
    const message = [this.sleepTimer?.status(zhSleep), practice || pending || state, practice && this.pauseRequested ? state : practice && pending || detail].filter(Boolean).join('\n');
    if (refs.status.textContent !== message) refs.status.textContent = message;
    refs.status.setAttr('title', this.statusDetail || refs.status.textContent);
  }

  renderViews() {
    this.sleepTimer?.sync();
    this.backgroundControls?.update();
    if (typeof document !== 'undefined' && document.hidden) return;
    this.miniOutline?.update();
    this.syncToolbar();
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      if (leaf.view && leaf.view.contentEl) {
        this.renderView(leaf.view.contentEl);
      }
    }
  }

  renderView(containerEl) {
    const ui = getUi(this.settings);
    this.playerViews ||= new WeakMap();
    const existing = this.playerViews.get(containerEl);
    if (existing && existing.language === this.settings.settingsLanguage) {
      this.updatePlayer(existing);
      return;
    }
    existing?.dragging.dispose();
    containerEl.empty();
    containerEl.addClass('note-reader-mobile-root');
    const header = containerEl.createDiv({ cls: 'note-reader-mobile-panel-header' });
    createButton(header, { icon: 'arrow-left', iconOnly: true, label: ui.backToText, onClick: () => this.runSafely(() => this.closeReader(false)) });
    header.createEl('h2', { text: ui.title });
    createButton(header, { icon: 'x', iconOnly: true, label: ui.closeReader, onClick: () => this.runSafely(() => this.closeReader()) });

    const status = containerEl.createDiv({ cls: 'note-reader-mobile-status' });
    const displayedPhase = this.phaseOverride || this.queue.status;
    const phaseEl = status.createDiv({
      cls: `note-reader-mobile-phase is-${displayedPhase}`,
      text: this.statusDetail || ui[displayedPhase] || ui.idle,
    });
    const sourceEl = status.createDiv({ cls: 'note-reader-mobile-source', text: this.sourceLabel });

    const navigation = status.createDiv({ cls: 'note-reader-mobile-navigation' });
    const follow = createButton(navigation, { icon:'move-vertical', iconOnly:true, label:ui.toolbar,
      onClick: () => this.runSafely(() => this.toggleReadingFollow()) });
    const current = this.queue.currentIndex >= 0 ? this.queue.currentIndex + 1 : 0;
    const progress = navigation.createDiv({
      cls: 'note-reader-mobile-progress',
      text: ui.progress(current, this.queue.items.length),
    });
    const stop = createButton(navigation, { icon: 'square', iconOnly: true, label: ui.stop, onClick: () => this.stopReading() });

    const overall = containerEl.createDiv({cls:'cozy-mobile-overall'});
    const totalSeek = overall.createEl('input');
    totalSeek.type = 'range'; totalSeek.min = '0'; totalSeek.max = '1000'; totalSeek.step = '1';
    totalSeek.setAttr('aria-label', this.settings.settingsLanguage === 'chinese' ? '全文进度' : 'Overall progress');
    const totalTime = overall.createSpan();
    const dragging = bindScrub(totalSeek, {
      session: () => this.sessionTimeline(), rate: () => this.settings.speed, chinese: () => this.settings.settingsLanguage === 'chinese',
      commit: (ratio, snapshot) => this.seekOverall(ratio, snapshot), release: () => this.renderViews(),
    });
    const transport = containerEl.createDiv({ cls: 'note-reader-mobile-transport' });
    const previous = createButton(transport, { icon: 'skip-back', iconOnly:true, label:ui.previous, onClick:()=>this.moveChunk(-1) });
    const back = createButton(transport, { icon: 'rotate-ccw', iconOnly: true, label: ui.seekBack, onClick: () => this.seekAudioBy(-5) });
    const pause = createButton(transport, { icon: 'pause', iconOnly: true, label: ui.pause, onClick: () => this.togglePause() });
    pause.addClass('cozy-mobile-play');
    const forward = createButton(transport, { icon: 'rotate-cw', iconOnly: true, label: ui.seekForward, onClick: () => this.seekAudioBy(5) });
    const next = createButton(transport, { icon: 'skip-forward', iconOnly:true, label:ui.next, onClick:()=>this.moveChunk(1) });
    back.addClass('cozy-mobile-seek'); forward.addClass('cozy-mobile-seek');
    const audioSection = containerEl.createDiv({ cls: 'note-reader-mobile-section' });
    audioSection.addClass('cozy-mobile-seek-line');
    const time = audioSection.createDiv({ cls: 'note-reader-mobile-section-label' });
    const seek = audioSection.createEl('input', { cls: 'note-reader-mobile-range' });
    seek.type = 'range'; seek.min = '0'; seek.max = '1'; seek.step = '0.1';
    seek.setAttr('aria-label', ui.currentAudio);
    let scrubbing = false;
    seek.addEventListener('input', () => { scrubbing = true; });
    seek.addEventListener('change', () => { this.seekAudioTo(Number(seek.value)); scrubbing = false; this.renderViews(); });
    seek.addEventListener('blur', () => { scrubbing = false; this.renderViews(); });

    const speedSection = containerEl.createDiv({ cls: 'note-reader-mobile-section' });
    const speeds = speedSection.createDiv({ cls: 'cozy-rate-options' });
    speeds.setAttr('role','group'); speeds.setAttr('aria-label', ui.speed);
    const speedButtons = [];
    for (const speed of QUICK_SPEEDS) {
      const button = speeds.createEl('button', { text: `${speed}x` });
      button.type = 'button';
      button.toggleClass('is-active', this.settings.speed === speed);
      button.addEventListener('click', () => this.runSafely(() => this.setPlaybackSpeed(speed)));
      speedButtons.push([speed, button]);
    }
    const showRate = createSpeedMenu(speeds, this.settings.settingsLanguage === 'chinese' ? '更多倍速' : 'More speeds',
      setIcon, speed => this.runSafely(() => this.setPlaybackSpeed(speed)));
    const systemNote = speedSection.createDiv({ cls: 'note-reader-mobile-section-label', text: ui.systemControls });
    const volumeSection = containerEl.createDiv({ cls: 'cozy-volume-line' });
    const volumeIcon = volumeSection.createSpan();
    const volume = volumeSection.createEl('input', { cls: 'note-reader-mobile-range' });
    const volumeLabel = volumeSection.createSpan();
    volume.type = 'range'; volume.min = '0'; volume.max = '1'; volume.step = '0.01';
    volume.setAttr('aria-label', ui.volume);
    volume.addEventListener('input', () => this.applyVolume(Number(volume.value)));
    volume.addEventListener('change', () => this.runSafely(() => this.saveSettings()));
    const volumeNote = containerEl.createDiv({ cls: 'note-reader-mobile-section-label' });

    const actions = containerEl.createEl('details', { cls: 'cozy-mobile-actions' });
    actions.createEl('summary', { text: this.settings.settingsLanguage === 'chinese' ? '朗读、目录与导出' : 'Reading, outline and export' });
    const commands = actions.createDiv({ cls: 'note-reader-mobile-command-grid' });
    const sleep = createButton(commands, { icon: 'moon', label: this.settings.settingsLanguage === 'chinese' ? '睡眠定时' : 'Sleep timer',
      onClick: () => this.sleepTimer?.open(sleep, this.settings.settingsLanguage === 'chinese') });
    const practice = createButton(commands, { icon:'repeat', label:this.settings.settingsLanguage === 'chinese' ? '跟读模式' : 'Shadowing',
      onClick: () => this.openPractice() });
    const replay = createButton(commands, { icon:'repeat-1', label:this.settings.settingsLanguage === 'chinese' ? '重听当前小段' : 'Replay current audio part',
      onClick: () => this.replayPart() });
    createButton(commands, { icon:'book-a', label:this.settings.settingsLanguage === 'chinese' ? '设置选区读音' : 'Set pronunciation',
      onClick: () => this.editPronunciation(this.getSelectedText()) });
    createButton(commands, { icon: 'text-select', label: ui.readSelection, onClick: () => this.runSafely(() => this.readSelection()) });
    createButton(commands, { icon: 'list-start', label: ui.readFromSelection, onClick: () => this.runSafely(() => this.readFromSelection()) });
    createButton(commands, { icon: 'file-audio', label: ui.readFile, onClick: () => this.runSafely(() => this.readFile()) });
    createButton(commands, { icon: 'history', label: ui.resumeFile, onClick: () => this.runSafely(() => this.resumeFile()) });
    const outline = createButton(commands, { icon: 'list-tree', label: ui.pdfOutline, onClick: () => this.toggleMiniOutline() });
    outline.setAttribute('data-cozy-mini-toggle', '');
    const previews=[false,true].map(selected=>createButton(commands,{
      icon:selected?'text-select':'scan-text',label:this.settings.settingsLanguage==='chinese'
        ? (selected?'预览选区':'预览 PDF 本页') : (selected?'Preview selection':'Preview PDF page'),
      onClick:()=>this.openPdfPreview(selected)}));
    const footnotes = createButton(commands, { icon: 'text-quote', label: ui.readFootnotes, onClick: () => this.runSafely(() => this.readFootnotes()) });
    const exportAudio = createButton(commands, { icon: 'download', label: ui.exportAudio, onClick: () => this.openAudioExport() });
    const text = containerEl.createEl('p', { cls: 'note-reader-mobile-current-text' });
    const refs = { language: this.settings.settingsLanguage, ui, phaseEl, sourceEl, navigation, transport, follow, previous, next, progress, back, forward, pause, stop, seek, time, audioSection, showRate, speedButtons, systemNote, volumeLabel, volumeIcon, volume, volumeNote, actions, outline, footnotes, exportAudio, text, isScrubbing: () => scrubbing };
    Object.assign(refs,{ previews, overall, totalSeek, totalTime, dragging, replay, sleep, practice, practiceRoot:containerEl });
    this.playerViews.set(containerEl, refs);
    this.updatePlayer(refs);
  }

  updatePlayer(refs) {
    const { ui } = refs;
    refs.footnotes.hidden = String(this.getSourceLeaf()?.view.file?.extension).toLowerCase() !== 'pdf';
    for (const button of refs.previews) button.hidden=refs.footnotes.hidden;
    refs.outline.hidden = !['pdf', 'md', 'markdown', 'html', 'htm'].includes(String(this.getActiveFile()?.extension).toLowerCase());
    refs.exportAudio.disabled = this.settings.speechEngine === 'system' || !this.queue.items.length;
    const phase = this.pauseRequested ? 'paused' : this.phaseOverride || this.queue.status;
    const practice = this.practiceStatus();
    renderPracticeStrip(refs.practiceRoot,this,this.practice,setIcon);
    refs.practice.disabled = !!this.previewOwner || this.phaseOverride === 'extracting';
    refs.practice.setAttr('aria-pressed',String(!!practice));
    const zhSleep = this.settings.settingsLanguage === 'chinese';
    this.sleepTimer?.paint(refs.sleep, zhSleep);
    refs.phaseEl.textContent = [this.sleepTimer?.status(zhSleep), practice, this.pauseRequested ? (this.playbackBlocked ? ui.audioBlocked : ui.paused)
      : this.statusDetail || ui[phase] || ui.idle].filter(Boolean).join(' · ');
    refs.phaseEl.className = `note-reader-mobile-phase is-${phase}`;
    refs.sourceEl.textContent = this.sourceLabel;
    refs.sourceEl.hidden = !this.sourceLabel;
    refs.previous.disabled = this.queue.currentIndex <= 0;
    refs.next.disabled = this.queue.currentIndex < 0 || this.queue.currentIndex >= this.queue.items.length - 1;
    refs.progress.textContent = ui.progress(Math.max(0, this.queue.currentIndex + 1), this.queue.items.length);
    refs.pause.disabled = !this.queue.items.length || ['complete', 'error'].includes(this.queue.status);
    if (refs.idle !== refs.pause.disabled) {
      refs.idle = refs.pause.disabled;
      refs.actions.open = refs.idle;
      refs.actions.toggleClass('is-idle', refs.idle);
      refs.transport.hidden = refs.idle;
    }
    refs.navigation.hidden = refs.idle && this.phaseOverride !== 'extracting';
    refs.replay.hidden = !this.canReplay();
    refs.overall.hidden = refs.idle;
    refs.totalSeek.disabled = refs.idle;
    if (!refs.dragging() && !refs.idle) this.paintTimeline(refs);
    this.paintFollowButton(refs.follow);
    const pauseLabel = this.pauseRequested ? ui.resume : ui.pause;
    refs.pause.setAttr('aria-label', pauseLabel); refs.pause.setAttr('title', pauseLabel);
    if (refs.pauseIcon !== this.pauseRequested) {
      setIcon(refs.pause.firstElementChild, this.pauseRequested ? 'play' : 'pause');
      refs.pauseIcon = this.pauseRequested;
    }
    refs.stop.disabled = !this.queue.items.length && this.phaseOverride !== 'extracting';
    const canSeek = this.canSeekAudio();
    refs.back.disabled = refs.forward.disabled = refs.seek.disabled = !canSeek;
    refs.back.setAttr('title', this.settings.speechEngine === 'system' ? ui.seekUnavailable : ui.seekBack);
    refs.forward.setAttr('title', this.settings.speechEngine === 'system' ? ui.seekUnavailable : ui.seekForward);
    const duration = canSeek ? this.activeAudio.duration : 0;
    const position = canSeek ? this.activeAudio.currentTime : 0;
    refs.audioSection.hidden = !canSeek;
    refs.time.textContent = `${clockLabel(position)} / ${clockLabel(duration)}`;
    if (!refs.isScrubbing()) { refs.seek.max = String(duration || 1); refs.seek.value = String(position); }
    if (refs.rate !== this.settings.speed) {
      refs.rate = this.settings.speed;
      refs.showRate(refs.rate);
      refs.speedButtons.forEach(([speed, button]) => { button.toggleClass('is-active', speed === refs.rate); button.setAttr('aria-pressed', String(speed === refs.rate)); });
    }
    refs.systemNote.hidden = this.settings.speechEngine !== 'system';
    const volume = Math.round((this.settings.volume ?? 1) * 100);
    const icon = volume === 0 ? 'volume-x' : volume < 50 ? 'volume-1' : 'volume-2';
    if (refs.volumeIconName !== icon) { setIcon(refs.volumeIcon, icon); refs.volumeIconName = icon; }
    refs.volumeLabel.textContent = volume + '%';
    refs.volume.value = String(this.settings.volume ?? 1);
    const writableVolume = canAdjustVolume(this.settings);
    refs.volume.disabled = !writableVolume;
    refs.volumeNote.hidden = writableVolume;
    refs.volumeNote.textContent = this.t(
      'Use device hardware volume buttons (software volume control is unavailable on this device).',
      '请使用设备音量按键调节音量（此设备不支持软件音量调节）。'
    );
    const text = getCurrentPlaybackItem(this.queue)?.text || '';
    if (refs.text.textContent !== text) refs.text.textContent = text;
  }

  async setPlaybackSpeed(value, options = {}) {
    const number = Number(value);
    this.settings.speed = Number.isFinite(number) ? Math.max(0.5, Math.min(3, number)) : 1;
    if (this.activeAudio) this.activeAudio.playbackRate = this.settings.speed;
    this.renderViews();
    if (options.announce) this.showPlaybackRateNotice(this.settings.speed);
    await this.saveSettings();
  }

  sessionTimeline() {
    const items = this.queue.items;
    if (!items.length || ['complete','error'].includes(this.queue.status)) return null;
    if (this.listening?.items !== items) {
      this.listening = { items, chunks:items.map(i=>i.text), segmentOnly:this.settings.speechEngine === 'system',
        audioParts:{}, audioDurations:{}, partDurations:{},
        chunkPageNumbers:items.map(i => i.metadata?.kind === 'pdf' ? i.metadata.pageNumber : null) };
    }
    return this.listening;
  }

  partTiming(index) {
    const s = this.sessionTimeline();
    const parts = s.audioParts[index] || [s.chunks[index]];
    const durations = parts.map((text,i) => s.partDurations[index + ':' + i] || Math.max(.1,estimateTextSeconds(text)));
    return { durations, total:durations.reduce((a,b)=>a+b,0) };
  }

  paintTimeline(refs) {
    const s = this.sessionTimeline(), index = this.queue.currentIndex;
    if (!s || index < 0) return;
    const part = this.playingPartIndex || 0;
    const {durations,total} = this.partTiming(index);
    const passed = durations.slice(0,part).reduce((a,b)=>a+b,0) + (this.activeAudio?.currentTime || 0);
    const fraction = s.segmentOnly ? s.systemProgress || 0 : this.pendingSeek?.fraction ?? Math.min(1, passed / total);
    const ratio = progressAt(s,index,fraction);
    refs.totalSeek.value = String(Math.round(ratio * 1000));
    const remaining = formatDuration((1-ratio) * timeline(s).at(-1) / this.settings.speed);
    const zh=this.settings.settingsLanguage==='chinese';
    refs.totalTime.textContent=practiceClock(this.practice,zh,
      (this.pdfFeed ? (zh?'已解析部分剩余约 ':'Loaded: ~') : (zh?'剩余约 ':'Left ~'))+remaining);
    paintBuffer(refs.totalSeek,bufferedEnd(s,index,part,(i,p) =>
      (i===index && p===part && !!this.activeAudio) || this.preparationPool?.state(this.onlinePlans?.get(i)?.[p]?.key)==='ready'));
  }

  seekOverall(ratio, snapshot) {
    const active = this.sessionTimeline();
    if (!active) return;
    const target = targetAt(snapshot || timeline(active),ratio);
    if (!target || !this.queue.items[target.index]) return;
    const { index, fraction } = target;
    if (this.settings.speechEngine === 'system') { this.selectChunk(index); return; }
    this.onlinePlan(index);
    const { durations, total } = this.partTiming(index);
    let time = fraction * total, part = 0;
    while (part + 1 < durations.length && time >= durations[part]) time -= durations[part++];
    const partFraction = Math.min(1, Math.max(0,time / durations[part]));
    if (this.queue.currentIndex === index && (this.playingPartIndex || 0) === part && this.canSeekAudio()) {
      this.seekAudioTo(partFraction * this.activeAudio.duration); return;
    }
    this.selectChunk(index,{ index, part, fraction, partFraction });
  }

  canReplay() {
    return this.canSeekAudio() || (this.settings.speechEngine==='system' && !!this.activeUtterance);
  }

  replayPart() {
    if (!this.canReplay()) return false;
    if (this.settings.speechEngine === 'system') {
      const index=this.queue.currentIndex;
      this.selectChunk(index,this.practice?.sentences ? {index,part:this.practice.unitIndex || 0} : null);
    }
    else this.seekAudioTo(0);
    return true;
  }

  showPlaybackRateNotice(value) {
    const speed = Number.isFinite(Number(value)) ? Math.max(0.5, Math.min(3, Number(value))) : 1;
    this.showPlaybackControlNotice(this.settings.settingsLanguage === 'chinese' ? `播放倍速：${speed}x` : `Playback speed: ${speed}x`);
  }

  showPlaybackVolumeNotice(value) {
    const number = Number(value), volume = Math.round((Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : 1) * 100);
    this.showPlaybackControlNotice(this.settings.settingsLanguage === 'chinese' ? `音量：${volume}%` : `Volume: ${volume}%`);
  }

  showPlaybackControlNotice(message, duration = 1400) {
    if (this.playbackControlNotice) this.playbackControlNotice.setMessage(message);
    else this.playbackControlNotice = new Notice(message, 0);
    clearTimeout(this.playbackControlNoticeTimer);
    this.playbackControlNoticeTimer = setTimeout(() => this.hidePlaybackControlNotice(), duration);
  }

  hidePlaybackControlNotice() {
    clearTimeout(this.playbackControlNoticeTimer); this.playbackControlNoticeTimer = null;
    this.playbackControlNotice?.hide(); this.playbackControlNotice = null;
  }

  applyVolume(value) {
    const number = Number(value);
    const next = Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : 1;
    const fading = this.activeAudio && this.sleepTimer?.faded?.audio === this.activeAudio;
    if (!canAdjustVolume(this.settings) ||
        (this.activeAudio && !fading && applyPlaybackVolume(this.activeAudio, next, this.sleepTimer) === false)) {
      this.deviceVolumeNotified = true;
      this.showPlaybackControlNotice(this.t(
        'Use device volume controls. Leveling and timer fade-out are unavailable. The timer still stops playback.',
        '请用设备按键调节音量。音量均衡和定时渐弱不可用，定时仍会按时停止。'
      ), 4000);
      return false;
    }
    this.settings.volume = next;
    // The fade reads the baseline from settings and applies leveling once.
    if (fading) this.sleepTimer.check();
    this.renderViews();
    return true;
  }

  canSeekAudio() {
    return this.settings.speechEngine !== 'system' && !!this.activeAudio && Number.isFinite(this.activeAudio.duration) && this.activeAudio.duration > 0;
  }

  seekAudioTo(value) {
    if (!this.canSeekAudio() || !Number.isFinite(value)) return false;
    cancelRewind(this.activeAudio);
    this.activeAudio.currentTime = Math.max(0, Math.min(this.activeAudio.duration, value));
    this.practice?.binding?.seek();
    this.renderViews();
    return true;
  }

  seekAudioBy(seconds) {
    return this.canSeekAudio() && this.seekAudioTo(this.activeAudio.currentTime + seconds);
  }

  getActiveFile() {
    return this.getSourceLeaf()?.view.file || (this.app.workspace.getActiveFile ? this.app.workspace.getActiveFile() : null);
  }

  getMarkdownView() {
    const source = this.getSourceLeaf()?.view;
    if (source?.editor || source?.getMode?.() === 'preview') return source;
    return this.app.workspace.getActiveViewOfType
      ? this.app.workspace.getActiveViewOfType(MarkdownView)
      : null;
  }

  getSelectedText() {
    const saved = this.getSelectionSnapshot();
    if (saved) return saved.text;
    const view = this.getMarkdownView();
    const editorSelection = view && view.getMode?.() !== 'preview' && view.editor && typeof view.editor.getSelection === 'function'
      ? String(view.editor.getSelection() || '').trim()
      : '';
    return editorSelection;
  }

  getMarkdownTextFromSelection() {
    const view = this.getMarkdownView();
    if (view?.getMode?.() === 'preview') return '';
    const saved = this.getSelectionSnapshot();
    if (saved?.from && view?.editor) {
      const lastLine = Math.max(0, view.editor.lineCount() - 1);
      return String(view.editor.getRange(saved.from, { line: lastLine, ch: String(view.editor.getLine(lastLine) || '').length }) || '');
    }
    if (view && view.editor && typeof view.editor.getCursor === 'function') {
      const selection = String(view.editor.getSelection ? view.editor.getSelection() : '').trim();
      if (selection) {
        const start = view.editor.getCursor('from');
        const lastLine = Math.max(0, view.editor.lineCount() - 1);
        const end = { line: lastLine, ch: String(view.editor.getLine(lastLine) || '').length };
        return String(view.editor.getRange(start, end) || '');
      }
    }
    return '';
  }

  async readPreviewSelection(file, text, selectionOnly) {
    const snapshot = this.getSelectionSnapshot();
    if (!snapshot?.rendered || snapshot.file !== file || snapshot.text !== text) {
      new Notice(getUi(this.settings).noSelection);
      return;
    }
    const owner = this.sessionId;
    const raw = await this.app.vault?.cachedRead?.(file);
    if (owner !== this.sessionId || this.getActiveFile() !== file || this.getSourceLeaf() !== snapshot.leaf
      || snapshot.view.getMode?.() !== 'preview') return;
    const current = this.getSelectionSnapshot();
    const from = previewOffset(raw, text, !this.settings.stripMarkdown);
    if (from < 0 || !current || current.view !== snapshot.view || current.root !== snapshot.root
      || current.text !== text || current.mtime !== snapshot.mtime || current.filePath !== snapshot.filePath) {
      new Notice(this.settings.settingsLanguage === 'chinese' ? '无法唯一定位，请在编辑视图重新选择。' : 'Select the starting point again in editing view.');
      return;
    }
    return this.startTextSession(selectionOnly ? text : raw.slice(from), {
      file, kind: 'markdown', selectionOnly, sourceLabel: getUi(this.settings).sourceSelection,
      sourceText: raw, sourceOffset: from,
    });
  }

  async readSelection() {
    const ui = getUi(this.settings);
    const text = this.getSelectedText();
    if (!text) {
      new Notice(ui.noSelection);
      return;
    }
    const file = this.getActiveFile();
    if (!file) { new Notice(ui.noFile); return; }
    if (String(file?.extension).toLowerCase() === 'pdf' && this.settings.stripMarkdown) {
      const selected = this.getSelectionSnapshot();
      const pageNumber = selected?.pageNumber || 1;
      const mtime = file.stat?.mtime;
      const operationId = this.beginOperation('extracting');
      try {
        const pages = await extractPdfPages(this.app, file, {
          loadPdfJs, startPageNumber: pageNumber, endPageNumber: selected?.endPageNumber || pageNumber,
          skipHeaders: false, mathSettings: academicOptions(this.settings),
          highlight: true,
          chinese: this.settings.settingsLanguage === 'chinese',
          isCancelled: () => operationId !== this.sessionId,
        });
        if (operationId !== this.sessionId) return;
        if (this.getActiveFile() !== file || file.stat?.mtime !== mtime) throw new Error(this.t('PDF changed. Select the text again.', 'PDF 已更改，请重新选择文字。'));
        const prepared = preparePdfSelection(text, pages);
        if (prepared === null) throw new Error(this.settings.settingsLanguage === 'chinese'
          ? '无法准确定位 PDF 选区，请重新选择文字。' : 'Could not locate the PDF selection reliably. Select the text again.');
        this.startTextSession(prepared, { file, kind: 'pdf', pageNumber, sourceLabel: ui.sourceSelection, selectionOnly:true,
          highlightBlocks: pdfHighlightBlocks(pages, value => this.prepareText(value, 'pdf')) });
      } catch (error) { if (operationId === this.sessionId) this.fail(error); }
      return;
    }
    const snapshot = this.getSelectionSnapshot(), view = this.getMarkdownView();
    if (snapshot?.text && snapshot.text !== text) { new Notice(ui.noSelection); return; }
    const kind = textKind(file);
    if (kind === 'markdown' && view?.getMode?.() === 'preview') return this.readPreviewSelection(file, text, true);
    this.startTextSession(text, {
      file,
      kind,
      pageNumber: snapshot?.pageNumber || 1,
      selectionOnly:true,
      sourceLabel: ui.sourceSelection,
      ...(kind === 'markdown' ? editorSource(file, view, snapshot) : {}),
    });
  }

  async readFromSelection() {
    const ui = getUi(this.settings);
    const file = this.getActiveFile();
    const selectedText = this.getSelectedText();
    if (!file || !selectedText) {
      new Notice(!file ? ui.noFile : ui.noSelection);
      return;
    }
    if (isHtmlFile(file)) {
      const selected = this.getSelectionSnapshot();
      if (selected?.htmlFrom) {
        this.startTextSession(selected.htmlFrom, { file, kind: 'html', sourceLabel: ui.sourceSelection });
      } else await this.readHtml(file, selectedText, ui.sourceSelection);
      return;
    }
    if (String(file.extension || '').toLowerCase() === 'pdf') {
      const selection = this.getSelectionSnapshot() || { text: selectedText, pageNumber: 1 };
      await this.readPdf(file, {
        anchor: selection.text, endPageNumber:selection.endPageNumber,
        sourceLabel: ui.sourceSelection,
        startPageNumber: selection.pageNumber,
      });
      return;
    }

    if (textKind(file) === 'markdown' && this.getMarkdownView()?.getMode?.() === 'preview') {
      return this.readPreviewSelection(file, selectedText, false);
    }
    let text = this.getMarkdownTextFromSelection();
    if (!text) {
      const raw = await this.app.vault.cachedRead(file);
      if (this.getActiveFile() !== file) return;
      const sourceText = textKind(file) === 'markdown'
        ? require('@laginae/note-reader-core/markdown-syntax').maskMarkdownNonSpeech(raw, { preserveCode: !this.settings.stripMarkdown }) : raw;
      const from = sourceText.indexOf(selectedText);
      if (from < 0 || sourceText.indexOf(selectedText, from + 1) >= 0) {
        new Notice(this.settings.settingsLanguage === 'chinese' ? '无法唯一定位，请在编辑视图重新选择。' : 'Select the starting point again in editing view.');
        return;
      }
      return this.startTextSession(raw.slice(from), { file, kind: textKind(file), sourceLabel: ui.sourceSelection, sourceText: raw, sourceOffset: from });
    }
    const snapshot = this.getSelectionSnapshot(), view = this.getMarkdownView();
    this.startTextSession(text, { file, kind: textKind(file), sourceLabel: ui.sourceSelection,
      ...editorSource(file, view, snapshot) });
  }

  async readFile() {
    const ui = getUi(this.settings);
    const file = this.getActiveFile();
    if (isImage(file)) { openOcr(this, file); return; }
    if (!file) {
      new Notice(ui.noFile);
      return;
    }
    if (isHtmlFile(file)) { await this.readHtml(file, '', ui.sourceFile); return; }
    if (String(file.extension || '').toLowerCase() === 'pdf') {
      await this.readPdf(file, { sourceLabel: ui.sourceFile, startPageNumber: 1 });
      return;
    }
    if (!['md', 'markdown', 'txt'].includes(String(file.extension || '').toLowerCase())) {
      new Notice(ui.noFile);
      return;
    }
    const text = await this.app.vault.cachedRead(file);
    this.startTextSession(text, { file, kind: textKind(file), sourceLabel: ui.sourceFile, sourceText: text, sourceOffset: 0 });
  }

  async resumeFile() {
    const ui = getUi(this.settings);
    const file = this.getActiveFile();
    const position = file && this.settings.readingPositions[file.path];
    if (!file || !position) {
      new Notice(!file ? ui.noFile : ui.noResume);
      return;
    }
    if (isHtmlFile(file)) { await this.readHtml(file, '', ui.sourceResume, position); return; }
    if (position.kind === 'pdf' && String(file.extension || '').toLowerCase() === 'pdf') {
      await this.readPdf(file, {
        resumePosition: position,
        sourceLabel: ui.sourceResume,
        startPageNumber: position.pageNumber,
      });
      return;
    }
    const text = await this.app.vault.cachedRead(file);
    const visible = textKind(file) === 'markdown'
      ? require('@laginae/note-reader-core/markdown-syntax').maskMarkdownNonSpeech(text, { preserveCode: !this.settings.stripMarkdown }) : text;
    await this.startResumeChunks(splitTextForSpeechChunks(this.prepareText(visible, textKind(file)), this.getChunkLimits()),
      { file, kind: 'markdown', sourceLabel: ui.sourceResume, sourceText: text }, position);
  }

  prepareText(text, kind = 'markdown') {
    return this.settings.stripMarkdown
      ? (kind === 'markdown' ? sanitizeAcademicTextForSpeech : sanitizeExtractedTextForSpeech)(text, this.settings)
      : String(text || '').replace(/\r\n?/g, '\n').trim();
  }

  openAudioExport() {
    if (this.pdfFeed && this.settings.speechEngine !== 'system') {
      const feed = this.pdfFeed;
      if (feed.drain) return;
      feed.drain = true;
      feed.wake();
      new Notice(this.settings.settingsLanguage==='chinese' ? '正在准备全部页面，完成后确认导出。' : 'Preparing remaining pages for export.');
      return (async()=>{
        while (feed.current()) await feed.changed();
        if (feed.owner === this.sessionId && this.queue.items.length) this.openAudioExport();
      })();
    }
    if (this.settings.speechEngine === 'system' || !this.queue.items.length) { new Notice(getUi(this.settings).exportUnavailable); return; }
    if (this.exportModal && !this.exportModal.closed) return;
    this.exportModal = new AudioExportModal(this); this.exportModal.open();
  }

  clearOutlineCache() {
    this.outlineModal?.close();
    this.pdfOutlineCache = null;
  }

  async clearSavedReadingPositions() {
    this.settings.readingPositions = {};
    await this.saveSettings();
  }

  confirmClearReadingPositions() {
    const zh = this.settings.settingsLanguage === 'chinese';
    const modal = new Modal(this.app);
    modal.onOpen = () => {
      modal.contentEl.empty();
      modal.contentEl.createEl('h2', { text: zh ? '清除续读记录？' : 'Clear saved reading positions?' });
      modal.contentEl.createEl('p', { text: zh ? '移除已保存的文件位置和文本锚点，不删除文件、导出音频或密钥。继续朗读可能产生新的记录。' : 'Remove saved file positions and text anchors. Files, exported audio and keys are kept. Continued playback may create new positions.' });
      createButton(modal.contentEl, { icon: 'x', label: zh ? '取消' : 'Cancel', onClick: () => modal.close() });
      createButton(modal.contentEl, { icon: 'trash-2', label: zh ? '清除记录' : 'Clear positions', onClick: () => this.runSafely(async () => { await this.clearSavedReadingPositions(); modal.close(); }) });
    };
    modal.onClose = () => { modal.contentEl?.empty?.(); };
    modal.open();
    return modal;
  }

  async resetSettingsToDefaults() {
    const hadCache = this.settings.persistentAudioCache === true;
    const { readingFloatingToolbar, readingFloatingAction } = this.settings;
    this.settings = resetSettings(this.settings);
    if (this.activeAudio) {
      this.activeAudio.playbackRate = this.settings.speed;
      applyPlaybackVolume(this.activeAudio, this.settings.volume, this.sleepTimer, 1);
    }
    await this.saveSettings();
    if (hadCache && !this.settings.persistentAudioCache) {
      try { await deviceCacheFor(this).clear(); } catch {}
    }
    if (readingFloatingToolbar && !this.settings.readingFloatingToolbar) {
      try { await syncEditingToolbar(this); }
      catch {
        Object.assign(this.settings, { readingFloatingToolbar, readingFloatingAction });
        await this.saveSettings();
        new Notice(this.t('The Editing Toolbar shortcut could not be removed and was kept.',
          '未能移除 Editing Toolbar 朗读图标，已保留原快捷入口。'));
      }
    }
    this.readingHighlights?.update(true);
    this.activeAudio?.wordSync?.tick();
    this.renderViews();
  }

  confirmResetSettings(onDone) {
    const zh = this.settings.settingsLanguage === 'chinese';
    const modal = new Modal(this.app);
    modal.onOpen = () => {
      modal.contentEl.empty();
      modal.contentEl.createEl('h2', { text: zh ? '恢复默认设置？' : 'Reset settings to defaults?' });
      modal.contentEl.createEl('p', { text: zh
        ? '恢复默认的阅读、播放和引擎偏好设置，移除本插件添加的 Editing Toolbar 图标。保留 API 秘密、在线授权、严格筛选端点、接口地址、界面语言与续读记录。'
        : 'Restore default reading, playback, and engine preferences and remove the reader’s Editing Toolbar shortcut. API secrets, online permissions, the strict endpoint filter, endpoints, language, and saved reading positions are kept.' });
      createButton(modal.contentEl, { icon: 'x', label: zh ? '取消' : 'Cancel', onClick: () => modal.close() });
      createButton(modal.contentEl, { icon: 'rotate-ccw', label: zh ? '恢复默认设置' : 'Reset settings', onClick: () => this.runSafely(async () => {
        await this.resetSettingsToDefaults();
        modal.close();
        onDone?.();
        new Notice(zh ? '已恢复默认设置。' : 'Default settings restored.');
      }) });
    };
    modal.onClose = () => { modal.contentEl?.empty?.(); };
    modal.open();
    return modal;
  }

  clearHtmlSelectionListener() {
    if (this.htmlSelectionBinding) {
      const { doc, listener, pointer } = this.htmlSelectionBinding;
      doc.removeEventListener('selectionchange', listener);
      doc.removeEventListener('pointerdown', pointer);
      this.htmlSelectionBinding = null;
    }
  }

  syncHtmlSelectionListener(leaf) {
    const doc = isHtmlFile(leaf?.view.file) ? htmlReaderDocument(leaf.view) : null;
    if (this.htmlSelectionBinding?.doc === doc) return;
    this.clearHtmlSelectionListener();
    if (doc) {
      const isActive = () => require('./workspace-focus').workspaceFocus(this.app.workspace).leaf === leaf;
      const listener = () => { if (isActive()) this.captureSelection(); };
      const pointer = () => { if (isActive()) this.selectionSnapshot = null; };
      doc.addEventListener('selectionchange', listener);
      doc.addEventListener('pointerdown', pointer);
      this.htmlSelectionBinding = { doc, listener, pointer };
    }
  }

  async readHtml(file, anchor, sourceLabel, resumePosition = null) {
    if (file.stat?.size > MAX_HTML_BYTES) throw new Error(this.t('HTML exceeds the 20 MiB limit.', 'HTML 文件超过 20 MiB 上限。'));
    const operation = this.beginOperation('extracting');
    const mtime = file.stat?.mtime;
    const source = await this.app.vault.cachedRead(file);
    if (operation !== this.sessionId) return;
    if (file.stat?.mtime !== mtime) throw new Error(this.t('HTML changed; select the starting point again.', 'HTML 已更改，请重新选择起读位置。'));
    let text = extractHtmlText(source, this.settings.stripMarkdown ? academicOptions(this.settings) : {});
    if (anchor) {
      const sliced = sliceTextFromReadingPosition(text, { anchor });
      if (!sliced.matched) throw new Error(this.t('Could not find the selected/saved HTML position. Select it again in HTML Reader. / 无法定位所选或保存位置，请在 HTML Reader 中重新选择。', '无法定位所选或保存位置，请在 HTML Reader 中重新选择。'));
      text = sliced.text;
    }
    if (resumePosition) return this.startResumeChunks(splitTextForSpeechChunks(this.prepareText(text, 'html'), this.getChunkLimits()),
      { file, kind: 'html', sourceLabel }, resumePosition);
    this.startTextSession(text, { file, kind: 'html', sourceLabel });
  }

  async toggleMiniOutline() {
    const leaf = this.getSourceLeaf();
    if (!leaf || !this.miniOutline) return this.openPdfOutline();
    await this.app.workspace.revealLeaf(leaf);
    return this.miniOutline.toggle(leaf.view);
  }

  openPdfOutline() {
    const file = this.getActiveFile();
    if (!['pdf', 'md', 'markdown', 'html', 'htm'].includes(String(file?.extension).toLowerCase())) { new Notice(getUi(this.settings).noFile); return; }
    if (this.outlineModal?.file === file && !this.outlineModal.closed) return;
    this.outlineModal?.close();
    this.outlineModal = new PdfOutlineModal(this, file);
    this.outlineModal.open();
  }

  async loadPdfOutline(file, isCancelled, onProgress, force = false) {
    const key = this.documentOutlineKey(file);
    if (!force && this.pdfOutlineCache?.key === key) return this.pdfOutlineCache;
    // Retain only one parsed PDF in memory; never put document text in settings.
    this.pdfOutlineCache = null;
    if (String(file.extension).toLowerCase() !== 'pdf') {
      const source = await this.app.vault.cachedRead(file);
      if (isCancelled()) return null;
      if (!this.isOutlineCurrent(file, key)) throw new Error(this.t('Document changed.', '文档已更改。'));
      const data = isHtmlFile(file) ? htmlOutline(source, this.settings.stripMarkdown ? academicOptions(this.settings) : {}) : markdownOutline(source, this.app.metadataCache?.getFileCache(file)?.headings);
      return (this.pdfOutlineCache = { path: file.path, key, data });
    }
    const result = await extractPdfDocument(this.app, file, {
      loadPdfJs, includeOutline: true, highlight: true, skipHeaders: this.settings.pdfSkipHeaders, isCancelled, onProgress,
      chinese: this.settings.settingsLanguage === 'chinese',
      mathSettings: this.settings.stripMarkdown ? academicOptions(this.settings) : null,
    });
    if (isCancelled()) return null;
    if (!this.isOutlineCurrent(file, key)) throw new Error(this.t('PDF or settings changed.', 'PDF 或设置已更改。'));
    const cached = { path: file.path, key, data: buildPdfOutline(result.pages, result.bookmarks) };
    this.pdfOutlineCache = cached;
    return cached;
  }

  isOutlineCurrent(file, key) {
    return this.documentOutlineKey(file) === key
      && (!this.app.vault.getAbstractFileByPath || this.app.vault.getAbstractFileByPath(file.path) === file);
  }

  documentOutlineKey(file) {
    const key = outlineKey(file, this.settings.pdfSkipHeaders);
    return isHtmlFile(file) || String(file.extension).toLowerCase() === 'pdf'
      ? JSON.stringify([key, this.settings.stripMarkdown, academicOptions(this.settings)]) : key;
  }

  readPdfSection(file, key, data, index, remaining, startOptions = {}) {
    if (!this.isOutlineCurrent(file, key) || this.getActiveFile() !== file) throw new Error(this.t('PDF or settings changed.', 'PDF 或设置已更改。'));
    if (data.kind) {
      return this.startTextSession(sectionText(data, index, remaining, this.settings.settingsLanguage === 'chinese'), { ...startOptions, file, kind: textKind(file), sourceLabel: data.entries[index].title,
        ...(data.kind === 'markdown' ? { sourceText: data.text, sourceOffset: data.entries[index].offset } : {}) });
    }
    const pages = sectionPages(data, index, remaining);
    const chunks = this.buildPdfChunks(pages, {});
    if (!chunks.length) throw new Error(this.t('No readable text in the section.', '该章节没有可朗读的文本。'));
    return this.startPreparedChunks(chunks, { ...startOptions, file, kind: 'pdf', sourceLabel: data.entries[index].title,
      highlightRanges: mapSpeechBlocks(pdfHighlightBlocks(pages, value => this.prepareText(value, 'pdf')), chunks) });
  }

  async locateOutlineEntry(file, key, data, index, isCancelled = () => false) {
    if (!this.isOutlineCurrent(file, key)) throw new Error(this.t('Document changed.', '文档已更改。'));
    const leaf = this.getSourceLeaf(), entry = data.entries[index];
    if (!entry || leaf?.view.file !== file) throw new Error(this.t('Open the source document first.', '请先打开源文档。'));
    const view = leaf.view;
    const navigation = this.outlineNavigationId = (this.outlineNavigationId || 0) + 1;
    const isCurrent = () => !isCancelled() && navigation === this.outlineNavigationId
      && this.isOutlineCurrent(file, key) && leaf.view === view && view.file === file && this.getSourceLeaf() === leaf;
    await this.app.workspace.revealLeaf(leaf);
    if (!isCurrent()) throw new Error(this.t('Navigation cancelled.', '已取消定位。'));
    if (data.kind === 'html') {
      const doc = htmlReaderDocument(view);
      const headings = doc?.body ? extractHtmlTree(doc.body).headings.map((h) => h.element).filter(Boolean) : [];
      const matches = headings.filter((el) => el.textContent.replace(/\s+/g, ' ').trim() === entry.title.replace(/\s+/g, ' ').trim());
      const occurrence = data.entries.slice(0, index).filter((h) => h.title === entry.title).length;
      const target = (entry.id && doc?.getElementById(entry.id)) || matches[occurrence];
      if (!target) throw new Error(this.t('HTML heading unavailable.', '无法找到对应的 HTML 标题。'));
      target.scrollIntoView({ block: 'start', behavior: 'auto' }); return;
    }
    if (data.kind === 'markdown') {
      if (view.getMode?.() !== 'preview' && view.editor?.scrollIntoView) {
        view.editor.scrollIntoView({ from: { line: entry.line, ch: 0 }, to: { line: entry.line, ch: 0 } }, true); return;
      }
      if (await locateMarkdownPreview(leaf, entry, isCurrent)) return;
      await this.app.workspace.openLinkText(`${file.path}#${entry.title}`, file.path, false); return;
    }
    const child = view.viewer?.child || view.pdfViewer?.child;
    const viewer = child?.pdfViewer || child?.pdfViewerApplication?.pdfViewer;
    const page = data.pages.find((p) => p.pageNumber === entry.page);
    const line = page?.layout.lines.find((l) => l.offset === entry.offset);
    if (viewer?.scrollPageIntoView) {
      const y = entry.y ?? line?.y, x = entry.x ?? line?.xMin;
      viewer.scrollPageIntoView({ pageNumber: entry.page, ...(Number.isFinite(y) ? { destArray: [null, { name: 'XYZ' }, x || 0, y, null] } : {}) });
      if (!Number.isFinite(y)) new Notice(this.settings.settingsLanguage === 'chinese' ? '已定位到对应页。' : 'Located the page.');
      return;
    }
    await this.app.workspace.openLinkText(`${file.path}#page=${entry.page}`, file.path, false);
    new Notice(this.settings.settingsLanguage === 'chinese' ? '已按页定位；当前视图不支持精确标题定位。' : 'Located by page; exact heading navigation is unavailable in this view.');
  }

  openPdfPreview(selected) {
    require('./pdf-preview').openPreview(this,selected,{Modal,Notice,loadPdfJs,academicOptions});
  }

  async readFootnotes() {
    const file = this.getActiveFile();
    if (String(file?.extension).toLowerCase() !== 'pdf') { new Notice(getUi(this.settings).noFile); return; }
    await this.readPdf(file, { startPageNumber: 1, footnoteMode: 'footnotes', sourceLabel: getUi(this.settings).readFootnotes });
  }

  buildPdfChunks(pages, context) {
    const originalPages = pages.map(page => page.unfilteredText || page.text);
    const anchorRange = context.anchor ? (uniquePdfRange(originalPages[0] || '', context.anchor)
      || uniquePdfRange(originalPages.join('\n'), context.anchor)) : null;
    if (context.anchor && !anchorRange) throw new Error(this.t('Cannot uniquely locate the PDF starting point. Select a longer passage again. / 无法唯一定位 PDF 起读位置，请重新选择较长片段。', '无法唯一定位 PDF 起读位置，请重新选择较长片段。'));
    let sourceOffset = 0;
    const chunker = context.chunker || createIncrementalSpeechChunker(
      this.getChunkLimits(),
      { detailed: true }
    );
    const chunks = [];
    pages.forEach((page, pageIndex) => {
      let text = page.text;
      const original = originalPages[pageIndex], offset = sourceOffset;
      sourceOffset += original.length + 1;
      if (anchorRange && sourceOffset <= anchorRange.start) return;
      if (anchorRange && anchorRange.start >= offset) {
        const suffix = original.slice(anchorRange.start - offset);
        const filtered = uniquePdfRange(text, suffix);
        text = filtered ? text.slice(filtered.start) : suffix;
      }
      const mode = normalizeFootnoteMode(context.footnoteMode || this.settings.pdfFootnoteMode);
      if (mode !== 'inline') {
        const parts = splitFootnotesInRange(text, page.layout?.lines.filter((line) => line.footnote) || []);
        text = mode === 'footnotes' ? parts.notes : parts.body;
      }
      const clean = this.prepareText(this.settings.stripMarkdown ? preparePdfSpeech(text, page) : text, 'pdf');
      chunks.push(...chunker.push(clean, { pageNumber: page.pageNumber }));
    });
    if (!context.chunker || context.last) chunks.push(...chunker.finish());
    return chunks;
  }

  async readPdf(file, context) {
    const operationId = this.beginOperation('extracting');
    const ui = getUi(this.settings);
    const progressive = !context.resumePosition && !context.footnoteMode
      && (!context.anchor || !context.endPageNumber || context.endPageNumber < context.startPageNumber+3);
    const feed = progressive ? new (require('./pdf-feed').PdfFeed)(this,file,context) : null;
    const stale = () => (feed?.owner ?? operationId) !== this.sessionId;
    if (feed) feed.sourceLabel=context.sourceLabel;
    try {
      const pages = await extractPdfPages(this.app, file, {
        onBatch: feed && ((batch,last)=>feed.consume(batch,last)),
        beforePage: feed && (async () => {
          while (feed.current() && feed.started && !feed.drain && this.pauseRequested) await feed.changed();
        }),
        loadPdfJs,
        startPageNumber: context.startPageNumber,
        skipHeaders: this.settings.pdfSkipHeaders,
        highlight: true,
        chinese: this.settings.settingsLanguage === 'chinese',
        mathSettings: this.settings.stripMarkdown ? academicOptions(this.settings) : null,
        isCancelled: stale,
        onProgress: ({ pageNumber, totalPages }) => {
          if (feed?.started) return;
          this.statusDetail = `${ui.extracting} ${pageNumber}/${totalPages}`;
          this.renderViews();
        },
      });
      if (stale() || feed?.started) return;
      const chunks = this.buildPdfChunks(pages, context);
      if (!chunks.length && (context.footnoteMode || this.settings.pdfFootnoteMode) === 'footnotes') {
        this.stopReading({ quiet: true }); new Notice(ui.noFootnotes); return;
      }
      const startContext = {
        file,
        kind: 'pdf',
        sourceLabel: context.sourceLabel,
        highlightRanges: mapSpeechBlocks(pdfHighlightBlocks(pages, value => this.prepareText(value, 'pdf')), chunks),
      };
      if (context.resumePosition) await this.startResumeChunks(chunks,
        { ...startContext, highlightBlocks: pdfHighlightBlocks(pages, value => this.prepareText(value, 'pdf')) }, context.resumePosition);
      else this.startPreparedChunks(chunks, startContext);
    } catch (error) {
      if (!stale()) this.fail(error);
    } finally {
      feed?.close();
    }
  }

  isSettingsPreviewBusy() {
    return Boolean((this.exportModal && !this.exportModal.closed) || this.phaseOverride
      || (this.queue.items.length && !['complete', 'error'].includes(this.queue.status)));
  }

  async runSettingsPreview(sample, token) {
    if (this.isSettingsPreviewBusy() || token.cancelled) return 'cancelled';
    const outcome = await this.startPreparedChunks([sample], { kind: 'preview', sourceLabel: 'Voice test', settingsPreview: token });
    return outcome || 'cancelled';
  }

  stopSettingsPreview(token) {
    if (this.previewOwner === token) this.stopReading({ quiet: true });
  }

  startTextSession(text, context) {
    const kind = textKind(context.file, context.kind);
    const markdown = kind === 'markdown' && /^(md|markdown)$/i.test(context.file?.extension || '');
    if (markdown && typeof context.sourceText !== 'string') {
      throw new Error(this.t('Cannot verify the source. Select the text again. / 无法确认原文，请重新选择文字。', '无法确认原文，请重新选择文字。'));
    }
    const masked = markdown ? require('@laginae/note-reader-core/markdown-syntax').maskMarkdownRange(
      text, context.sourceText, context.sourceOffset, { preserveCode: !this.settings.stripMarkdown }) : text;
    const clean = this.prepareText(masked, kind);
    if (markdown && !clean) throw new Error(this.t('No visible text to read. / 没有可朗读的可见文字。', '没有可朗读的可见文字。'));
    const chunks = splitTextForSpeechChunks(
      clean,
      this.getChunkLimits()
    );
    this.startPreparedChunks(chunks, { ...context, highlightRaw: text,
      ...(context.highlightBlocks ? { highlightRanges: mapSpeechBlocks(context.highlightBlocks, chunks) } : {}) });
  }

  async startResumeChunks(chunks, context, position) {
    const owner = this.sessionId, file = context.file, mtime = file.stat?.mtime;
    const result = await restorePreparedChunks(chunks, position);
    if (this.sessionId !== owner || file.stat?.mtime !== mtime || this.getActiveFile() !== file) return;
    if (!result) throw new Error(this.t('The saved passage cannot be uniquely located. Select the starting point again. / 无法唯一定位保存位置，请重新选择起点。', '无法唯一定位保存位置，请重新选择起点。'));
    this.startPreparedChunks(result.chunks, { ...context, resumeCheckpoint: result.checkpoint,
      highlightRaw: result.chunks.map(chunk => chunk.text).join(' '),
      ...(context.highlightBlocks ? { highlightRanges: mapSpeechBlocks(context.highlightBlocks, result.chunks) } : {}) });
  }

  startPreparedChunks(chunks, context) {
    this.previewOwner = context.settingsPreview || null;
    this.sessionSpeechSettings = normalizeSettings(this.settings);
    if (this.previewOwner) {
      this.sessionSpeechSettings.speechTermsEnabled = false;
      this.sessionSpeechSettings.rapidStart = false;
      this.sessionSpeechSettings.openRouterContext = false;
    }
    this.toolbarEnabled = true;
    this.syncToolbar();
    const items = (Array.isArray(chunks) ? chunks : []).map((chunk, index) => {
      const detailed = chunk && typeof chunk === 'object' ? chunk : { metadata: null, text: chunk };
      return {
        id: `chunk-${index + 1}`,
        text: String(detailed.text || ''),
        metadata: {
          chunkIndex: index,
          fileMtime: Number(context.file && context.file.stat && context.file.stat.mtime) || 0,
          filePath: String(context.file && context.file.path || ''),
          kind: context.kind === 'text' ? 'markdown' : context.kind || 'markdown',
          pageNumber: Number(detailed.metadata && detailed.metadata.pageNumber) || Number(context.pageNumber) || 1,
        },
      };
    }).filter((item) => item.text.trim());
    if (!items.length) {
      this.fail(new Error(this.t('No readable text was found.', '未找到可朗读的文本。')));
      return;
    }
    this.cancelActivePlayback();
    this.sessionId += 1;
    this.runId += 1;
    this.pauseRequested = false;
    this.queue = createPlaybackQueueState(items);
    try {
      this.readingHighlights ||= new ReadingHighlights(this);
      this.readingHighlights.begin(context.highlightRaw, chunks, context, value => this.prepareText(value, textKind(context.file, context.kind)));
    } catch { this.readingHighlights?.dispose(); }
    this.resetPreparation(true);
    this.pdfFeed = context.pdfFeed || null;
    if (!this.previewOwner) this.practice = beginPractice(this,context.selectionOnly,Notice);
    const captured = this.readingHighlights?.session;
    if (context.kind === 'pdf' && context.file && this.pdfOutlineCache?.path === context.file.path
      && this.isOutlineCurrent(context.file, this.pdfOutlineCache.key)) this.sessionTimeline().pdfOutline = this.pdfOutlineCache.data;
    if (captured?.kind === 'markdown' && captured.blocks?.length) {
      const s = this.sessionTimeline();
      const { compact } = require('./highlight-source');
      const blocks = captured.blocks.filter(b=>b.speech).map(b => ({ speech:b.speech, text:captured.text.slice(b.target.from,b.target.to) }));
      if (this.sessionSpeechSettings.naturalPauses) s.rhythm = buildRhythm(s.chunks, blocks);
      let offset = 0;
      for (const b of blocks) {
        b.start=offset; offset+=b.speech.length;
        if (/^\s*#{1,6}\s/.test(b.text)) b.kind='heading';
      }
      if (blocks.map(b=>b.speech).join('') === s.chunks.map(compact).join('')) {
        offset = 0;
        s.markdownSource = { mappingValid:true, blocks, ranges:s.chunks.map(text => {
          const start = offset; offset += compact(text).length; return {start,end:offset};
        }) };
      }
    }
    this.resumeCheckpoint = this.practice?.sentences ? null : context.resumeCheckpoint || null;
    this.playbackTimings.begin('sessionToPlaying');
    this.sourceLabel = context.sourceLabel || '';
    this.statusDetail = '';
    this.phaseOverride = '';
    this.renderViews();
    const playback = this.runFromCurrent();
    context.onStarted?.();
    return playback;
  }

  beginOperation(status) {
    this.readingHighlights?.dispose();
    this.previewOwner = null;
    this.toolbarEnabled = true;
    this.syncToolbar();
    this.cancelActivePlayback();
    this.sessionId += 1;
    this.runId += 1;
    this.resetPreparation();
    this.extractionStarted = this.playbackTimings.now();
    this.pauseRequested = false;
    this.queue = createPlaybackQueueState();
    this.phaseOverride = status;
    this.sourceLabel = '';
    this.statusDetail = '';
    this.renderViews();
    return this.sessionId;
  }

  async runFromCurrent() {
    const sessionId = this.sessionId;
    const runId = ++this.runId;
    while (sessionId === this.sessionId && runId === this.runId) {
      this.pdfFeed?.wake();
      const item = getCurrentPlaybackItem(this.queue);
      if (!item) {
        return;
      }
      await this.waitUntilResumed(sessionId, runId);
      if (sessionId !== this.sessionId || runId !== this.runId) {
        return;
      }
      if (this.practice) this.practice.unit=null;
      if (this.sleepTimer?.check()) return;
      this.queue = reducePlaybackQueueState(this.queue, { type: 'play' });
      this.statusDetail = '';
      this.renderViews();
      try {
        const outcome = this.settings.speechEngine === 'system'
          ? await this.playSystemParts(item.text,sessionId,runId)
          : await this.playOnlineParts(item.text, sessionId, runId);
        if (outcome !== 'ended' || sessionId !== this.sessionId || runId !== this.runId) {
          return;
        }
        if (this.sleepTimer?.check(true)) return;
        await this.rememberPosition(item);
        if (sessionId !== this.sessionId || runId !== this.runId) return;
        while (this.pdfFeed && this.queue.currentIndex >= this.queue.items.length-1) {
          this.phaseOverride = 'extracting';
          this.renderViews();
          await this.pdfFeed.changed();
          if (sessionId !== this.sessionId || runId !== this.runId) return;
          this.phaseOverride = '';
        }
        if (this.queue.currentIndex >= this.queue.items.length - 1) {
          if (this.practice?.mode === 'selection') {
            const ready = () => this.settings.speechEngine === 'system' || this.queue.items.every((_, index) =>
              this.onlinePlans.get(index)?.every(part => this.preparationPool.state(part.key) === 'ready'));
            this.playbackTimings?.suspend();
            const again = await this.practice.repeatSelection(ready,
              () => new Notice(missingSelection(this.settings.settingsLanguage === 'chinese')), () => this.renderViews());
            if (sessionId !== this.sessionId || runId !== this.runId) return;
            if (again) {
              this.queue = reducePlaybackQueueState(this.queue, { type:'select',index:0 });
              this.playingPartIndex = this.gapUntil = 0;
              if (this.listening) this.listening.systemProgress = 0;
              continue;
            }
          }
          this.practice = null;
          this.queue = reducePlaybackQueueState(this.queue, { type: 'next' });
          this.statusDetail = '';
          this.renderViews();
          return 'complete';
        }
        this.queue = reducePlaybackQueueState(this.queue, { type: 'next' });
        this.playingPartIndex = 0;
        if (this.listening) this.listening.systemProgress = 0;
      } catch (error) {
        if (sessionId === this.sessionId && runId === this.runId) {
          this.fail(error);
          return String(error?.message || this.t('Test failed', '测试失败'));
        }
        return;
      }
    }
  }

  // Native speech exposes no audio bytes. Repeat the same utterance locally
  // through the selected system voice; never fall back to an online engine.
  async playSystemParts(text, sessionId, runId) {
    const practice = this.practice;
    if (!practice) return this.playSystemChunk(text);
    const current = () => sessionId === this.sessionId && runId === this.runId;
    const parts = practice.sentences ? practiceSentences(text) : [text];
    const from = Math.min(this.pendingSeek?.part || 0,parts.length-1);
    this.pendingSeek = null;
    practice.units = parts;
    let offset = 0;
    for (const [index,unit] of parts.entries()) {
      offset = text.indexOf(unit,offset);
      if (index<from) { offset+=unit.length; continue; }
      practice.unitIndex=index;
      practice.pass = 1;
      setUnit(practice,unit);
      while (current()) {
        const outcome = await this.playSystemChunk(unit,offset,text.length);
        if (!current() || outcome !== 'ended') return 'cancelled';
        if (practice.selection) practice.selectionMs += practice.spokenMs || 0;
        if (practice.pass >= practice.count) break;
        this.gapUntil = 0;
        this.playbackTimings?.suspend();
        const gap = practice.wait(practice.gapMs(practice.spokenMs));
        if (this.pauseRequested) practice.pause(true);
        this.renderViews();
        if (!await gap || !current()) break;
        practice.pass++;
        this.renderViews();
      }
      if (!current()) return 'cancelled';
      offset += unit.length;
    }
    return 'ended';
  }

  async playSystemChunk(text, offset = 0, length = text.length) {
    const sessionId = this.sessionId;
    const runId = this.runId;
    await this.waitUntilResumed(sessionId, runId);
    if (sessionId !== this.sessionId || runId !== this.runId) return 'cancelled';
    if (typeof window === 'undefined' || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
      return Promise.reject(new Error(this.t('System speech is unavailable on this device. Choose an online engine.', '此设备不支持系统语音，请选择在线语音引擎。')));
    }
    const synthesis = window.speechSynthesis;
    const speech = this.sessionSpeechSettings || this.settings;
    const part = {source:text,text:applyTerms(text,speech)};
    const unchangedTerms = part.text === text;
    if (speech.naturalPauses && !this.previewOwner) paceParts([part],this.sessionTimeline()?.rhythm?.[this.queue.currentIndex],Infinity);
    const gap = waitForGap(this, this.gapUntil);
    this.gapUntil = 0;
    if (gap) {
      await gap; await this.waitUntilResumed(sessionId,runId);
      if (sessionId !== this.sessionId || runId !== this.runId) return 'cancelled';
    }
    if (this.sleepTimer?.check()) return 'cancelled';
    const utterance = new SpeechSynthesisUtterance(part.text);
    let project, projectSentence;
    this.readingHighlights?.endWord?.(false);
    let lastBoundary = -Infinity;
    utterance.onboundary = event => {
      if (sessionId !== this.sessionId || runId !== this.runId || utterance !== this.activeUtterance
        || this.pauseRequested || !Number.isInteger(event.charIndex) || event.charIndex < 0 || event.charIndex >= part.text.length) return;
      const session = this.sessionTimeline();
      if (!session || !session.segmentOnly) return;
      session.systemProgress = (offset + text.length * event.charIndex / part.text.length) / length;
      if (this.sleepTimer?.check()) return;
      if (unchangedTerms && this.settings.readingHighlight && this.settings.highlightDetail !== 'segment' &&
          ['markdown','pdf'].includes(this.readingHighlights?.session?.kind)) {
        if (event.name === 'word') {
          project ||= boundaryTracker(text, part.text, offset);
          const cue = project(event);
          if (cue) this.readingHighlights.showBoundary(cue);
        } else if (event.name === 'sentence' && this.settings.highlightDetail === 'sentence') {
          projectSentence ||= sentenceBoundaryTracker(text, part.text, offset);
          const cue = projectSentence(event);
          if (cue) this.readingHighlights.showBoundary(cue);
        }
      }
      if (Date.now() - lastBoundary < 250) return;
      lastBoundary = Date.now();
      this.renderViews();
    };
    utterance.rate = this.settings.speed;
    utterance.volume = this.settings.volume ?? 1;
    const voice = synthesis.getVoices().find((entry) => entry.voiceURI === this.settings.systemVoiceUri);
    if (voice) {
      utterance.voice = voice;
    }
    this.activeUtterance = utterance;
    if (this.practice?.sentences) this.renderViews();
    this.playbackTimings ||= new PlaybackTimings();
    const loadingStarted = this.playbackTimings.now();
    utterance.onstart = () => {
      if (sessionId !== this.sessionId || runId !== this.runId || this.activeUtterance !== utterance) return;
      this.playbackTimings.playing(loadingStarted);
      if (this.practice) {
        this.practice.spokenMs = 0;
        this.practice.speakingSince = Date.now();
      }
    };
    return new Promise((resolve, reject) => {
      let settled = false;
      const settle = (outcome, error) => {
        if (settled) {
          return;
        }
        settled = true;
        this.activePlaybackSettle = null;
        if (this.activeUtterance === utterance) this.readingHighlights?.endWord?.(outcome === 'ended' && this.practice?.sentences);
        this.activeUtterance = null;
        if (error) {
          reject(error);
        } else {
          resolve(outcome);
        }
      };
      this.activePlaybackSettle = (outcome = 'cancelled') => settle(outcome);
      utterance.onend = () => {
        if (settled || sessionId !== this.sessionId || runId !== this.runId) return;
        if (this.practice) {
          if (this.practice.speakingSince != null) this.practice.spokenMs += Date.now() - this.practice.speakingSince;
          this.practice.speakingSince = null;
        }
        if (part.gap && sessionId === this.sessionId && runId === this.runId) this.gapUntil = Date.now() + part.gap;
        if (sessionId === this.sessionId && runId === this.runId) this.playbackTimings.ended();
        settle('ended');
      };
      utterance.onerror = (event) => {
        const code = String(event && event.error || 'speech error');
        if (code === 'canceled' || code === 'interrupted') {
          settle('cancelled');
        } else {
          settle('', new Error(this.t(`System speech failed: ${code}.`, `系统语音朗读失败：${code}。`)));
        }
      };
      synthesis.speak(utterance);
    });
  }

  resetPreparation(completeExtraction = false) {
    this.sleepTimer?.cancel();
    this.backgroundControls?.dispose();
    this.pdfFeed?.close();
    this.practice?.interrupt();
    this.practice = null;
    this.listening = null;
    this.playingPartIndex = 0;
    this.pendingSeek = null;
    this.preparationCosts = [];
    this.playbackTimings ||= new PlaybackTimings();
    this.preparationPool ||= new PreparationPool({ timings: this.playbackTimings });
    this.preparationPool.clear();
    this.preparationPool.pause(false);
    this.onlinePlans = new Map();
    this.playbackTimings.suspend();
    if (completeExtraction && this.extractionStarted != null) {
      this.playbackTimings.record('extraction', this.playbackTimings.now() - this.extractionStarted);
    }
    this.extractionStarted = null;
  }

  onlinePlan(index, text = this.queue.items[index]?.text || '') {
    this.onlinePlans ||= new Map();
    if (this.onlinePlans.has(index)) return this.onlinePlans.get(index);
    const settings = this.sessionSpeechSettings || this.settings;
    const opening = this.practice?.sentences ? practiceSentences(text)
      : applyTerms(text, settings) === text ? splitOpeningAudioParts(text, settings.rapidStart === true) : [text];
    const cap = settings.speechEngine === 'mimo' || (settings.speechEngine === 'byok' && settings.byokProfile?.provider === 'openai-realtime') ? 200 : 800;
    // Only split the tail of a future plan, and never increase the prefetch count.
    let bridge;
    const restoring = index === 0 && this.resumeCheckpoint;
    if (!this.practice?.sentences && (restoring || this.settings.onlinePrefetch) && opening.length > 1 && !this.previewOwner) {
      const seconds = estimateTextSeconds(opening.at(-2)) / this.settings.speed;
      const limit = restoring ? restoring.bridge : transitionLimit(this.preparationCosts, this.settings.speed, seconds);
      if (limit) {
        const tail = splitBridge(opening.pop(), limit);
        if (tail.length > 1) bridge = limit;
        opening.push(...tail);
      }
    }
    const parts = opening.flatMap(value => {
      const slices=fitSpeechParts(value,settings,cap);
      if (this.practice?.sentences && slices.length>1) slices.forEach((slice,i)=>{slice.sliceNumber=(i+1)+'/'+slices.length;});
      return slices;
    });
    const s = this.sessionTimeline();
    if (s) s.audioParts[index] = parts.map(p=>p.source);
    if (settings.naturalPauses && !this.previewOwner) paceParts(parts,s?.rhythm?.[index],cap);
    const plan = parts.map((part, partIndex) => ({ text: part.text, source: part.source, slice:part.sliceNumber, key: `${this.sessionId}:${index}:${partIndex}`,
      gap:part.gap, bridge,
      context: adjacentContext(parts.map(entry => entry.source), partIndex,
        this.queue.items[index - 1]?.text || '', this.queue.items[index + 1]?.text || '') }));
    this.onlinePlans.set(index, plan);
    return plan;
  }

  onlineCacheKey(part, settings) {
    return audioCacheKey(part.text, { ...settings, speed: 1 }, part.context, part.source);
  }

  prepareOnlineAudio(part, sessionId, background = false) {
    this.playbackTimings ||= new PlaybackTimings();
    this.preparationPool ||= new PreparationPool({ timings: this.playbackTimings });
    const pool = this.preparationPool;
    if (this.practice?.cacheOnly && pool.state(part.key) !== 'ready') {
      return Promise.reject(new Error(missingSelection(this.settings.settingsLanguage === 'chinese')));
    }
    if (!background) pool.select(part.key);
    const currentSettings = () => this.cacheSpeechSettings();
    return pool.get(part.key, async () => {
      const settings = currentSettings();
      const context = { ...part.context, isCurrent: () => sessionId === this.sessionId,
        receiving:()=>{ if (this.pendingAudioWait?.key===part.key && this.sessionId===sessionId) this.pendingAudioWait.receiving=true; } };
      if (settings.speechEngine==='openrouter' && settings.readingHighlight && settings.highlightDetail !== 'segment'
          && ['markdown','pdf'].includes(this.readingHighlights?.session?.kind) && !this.previewOwner &&
          part.source && applyTerms(part.source,settings)===part.source) {
        context.wordSync=true;
        context.wordSource=part.source;
      }
      const generate = async () => {
        // A failed prefetch or evicted practice part must not buy another
        // synthesis on the next pass. Memory and device hits remain reusable.
        const practice = this.practice;
        if (practice?.sentences || practice?.mode === 'selection') {
          const sent = practice.sentParts ||= new Set();
          if (practice.cacheOnly || sent.has(part.key)) throw new Error(this.settings.settingsLanguage === 'chinese'
            ? '跟读音频不可用，已停止，未重复合成。' : 'Practice audio unavailable. Stopped without resynthesizing.');
          sent.add(part.key);
        }
        const started = this.playbackTimings.now();
        const result = await synthesizeOnlineChunk(part.text, settings, this.app, undefined, currentSettings, context);
        if (sessionId === this.sessionId) recordPreparation(this.preparationCosts ||= [], this.playbackTimings.now() - started, part.text.length);
        return result;
      };
      if (!settings.persistentAudioCache) return generate();
      const signature = onlineConfiguration(settings);
      if (!this.cacheSpeechAllowed(settings)) throw new Error(this.t('Online speech permission is required.', '需要先授权在线语音处理。'));
      const cache = deviceCacheFor(this), token = cache.token();
      let key;
      try { key = await this.onlineCacheKey(part, settings); } catch {}
      const cached = await cache.get(key);
      if (sessionId !== this.sessionId || signature !== onlineConfiguration(currentSettings())) throw new Error(this.t('Speech configuration changed.', '语音配置已更改。'));
      if (cached) {
        this.playbackTimings.count('deviceCacheHit');
        if (!cached.wordCues?.length || !cached.sentenceCues?.length) (this.untimedCacheHits ||= new WeakSet()).add(cached);
        return cached;
      }
      this.playbackTimings.count('deviceCacheMiss');
      const audio = await generate();
      if (sessionId === this.sessionId) {
        audio.audioId = newAudioId();
        void cache.put(key, audio, token);
      }
      return audio;
    }, {
      background,
      valid: () => sessionId === this.sessionId && (!background || (this.settings.onlinePrefetch
        && !this.pauseRequested && !(typeof document !== 'undefined' && document.hidden && !mayPlayHidden(this.settings)))),
    });
  }

  cacheSpeechSettings() {
    const snapshot = this.sessionSpeechSettings || this.settings;
    return { ...this.settings, speechTerms: snapshot.speechTerms, speechTermsEnabled: snapshot.speechTermsEnabled,
      openRouterContext: snapshot.openRouterContext === true && this.settings.openRouterContext === true };
  }

  cacheSpeechAllowed(settings) {
    const prefix = settings.speechEngine === 'remote-cosyvoice' ? 'remote' : settings.speechEngine === 'openrouter' ? 'openRouter' : settings.speechEngine;
    return settings.speechEngine === 'byok' ? hasByokConsent(settings.byokProfile) : settings[prefix + 'Consent'] === true;
  }

  notifyUntimedCacheIfNeeded(audio, sessionId = this.sessionId) {
    const info = audio?.noteReaderUntimedCache;
    if (!info || this.untimedCacheNoticeSession === sessionId || this.previewOwner) return;
    const settings = this.cacheSpeechSettings();
    if (settings.speechEngine !== 'openrouter' || !settings.readingHighlight || settings.highlightDetail === 'segment') return;
    if (!['markdown', 'pdf'].includes(this.readingHighlights?.session?.kind)) return;
    if (!info.source || applyTerms(info.source, settings) !== info.source) return;
    if (!require('@laginae/note-reader-core/speech-timing').routerGranularity(settings.openRouterModel, info.text)) return;
    this.untimedCacheNoticeSession = sessionId;
    new Notice(this.t(
      'Reusing cached device audio without word/sentence timestamps. No new request was sent for this clip. Clearing the audio cache and reading again may incur charges.',
      '本机缓存音频缺少逐词/逐句时间戳，已按段高亮，本段没有重新发送。清除缓存后重新朗读可能产生费用。'
    ), 8000);
  }

  async playOnlineParts(text, sessionId, runId) {
    const index = this.queue.currentIndex;
    const plan = this.onlinePlan(index, text);
    const seek = this.pendingSeek?.index === index ? this.pendingSeek : null;
    const checkpoint = index === 0 ? this.resumeCheckpoint : null;
    const cache = checkpoint && this.settings.persistentAudioCache ? deviceCacheFor(this) : null, generation = cache?.token();
    let resumed = null;
    if (checkpoint && this.settings.persistentAudioCache && plan[checkpoint.partIndex]) {
      const part = plan[checkpoint.partIndex], settings = this.cacheSpeechSettings();
      const signature = onlineConfiguration(settings);
      if (this.cacheSpeechAllowed(settings)) {
        try { resumed = await cache.get(await this.onlineCacheKey(part, settings)); } catch {}
        if (!this.cacheSpeechAllowed(this.cacheSpeechSettings()) || signature !== onlineConfiguration(this.cacheSpeechSettings())
          || generation !== cache.token() || resumed?.audioId !== checkpoint.audioId) resumed = null;
        else if (resumed && (!resumed.wordCues?.length || !resumed.sentenceCues?.length)) (this.untimedCacheHits ||= new WeakSet()).add(resumed);
      }
    }
    if (sessionId !== this.sessionId || runId !== this.runId) return 'cancelled';
    this.resumeCheckpoint = null;
    for (const [partIndex, part] of plan.entries()) {
      if (seek && partIndex < seek.part) continue;
      if (resumed && partIndex < checkpoint.partIndex) continue;
      await this.waitUntilResumed(sessionId, runId);
      if (sessionId !== this.sessionId || runId !== this.runId) return 'cancelled';
      const prefetch = () => {
        if (this.practice?.mode === 'loop' || this.practice?.cacheOnly
          || !this.settings.onlinePrefetch || this.pauseRequested || sessionId !== this.sessionId || runId !== this.runId
          || (typeof document !== 'undefined' && document.hidden && !mayPlayHidden(this.settings))) return;
        if (plan[partIndex + 1] ? this.sleepTimer?.beyond(index, partIndex + 1) : this.sleepTimer?.beyond(index + 1)) return;
        const next = plan[partIndex + 1] || (this.queue.items[index + 1] && this.onlinePlan(index + 1)[0]);
        if (next) this.prepareOnlineAudio(next, sessionId, true).catch(() => {});
      };
      this.playingPartIndex = partIndex;
      if (this.sleepTimer?.check()) return 'cancelled';
      setUnit(this.practice,this.listening?.audioParts?.[index]?.[partIndex] || part.text,part.slice);
      const exact = resumed && partIndex === checkpoint.partIndex
        ? { data: resumed, time: checkpoint.audioTime, generation, signature: onlineConfiguration(this.cacheSpeechSettings()) } : null;
      const outcome = await this.playOnlineChunk(part.text, sessionId, runId, part.context, part.key, prefetch, exact, part.source);
      if (outcome === 'resume-fallback') {
        resumed = null;
        return this.playOnlineParts(text, sessionId, runId);
      }
      if (outcome !== 'ended' || sessionId !== this.sessionId || runId !== this.runId) return 'cancelled';
      if (this.sleepTimer?.check(true)) return 'cancelled';
      if (part.gap) this.gapUntil = Date.now() + part.gap;
    }
    return 'ended';
  }

  async waitForPreparedAudio(preparation,key,sessionId,runId) {
    const status=this.pendingAudioWait={key,elapsed:0};
    let last=Date.now();
    status.timer=setInterval(()=>{
      if (sessionId!==this.sessionId || runId!==this.runId || this.pendingAudioWait!==status) {
        clearInterval(status.timer);return;
      }
      const now=Date.now(),delta=now-last; last=now;
      if (this.pauseRequested) return;
      status.elapsed+=delta;
      if (status.elapsed<3000) return;
      const zh=this.settings.settingsLanguage==='chinese';
      const stage=status.receiving ? (zh?'正在接收音频':'Receiving audio')
        : this.preparationPool.state(key)==='queued' ? (zh?'等待合成队列':'Queued')
        : (zh?'等待语音服务':'Waiting for speech service');
      this.statusDetail=stage+' · '+Math.floor(status.elapsed/1000)+(zh?' 秒':' s');
      this.renderViews();
    },1000);
    try { return await preparation; }
    finally {
      clearInterval(status.timer);
      if (this.pendingAudioWait===status) this.pendingAudioWait=null;
    }
  }

  async playOnlineChunk(text, sessionId, runId, context = {}, key = `${sessionId}:direct:${text}`, prefetch = () => {}, exact = null, source = text) {
    this.playbackTimings ||= new PlaybackTimings();
    await this.waitUntilResumed(sessionId, runId);
    if (sessionId !== this.sessionId || runId !== this.runId) return 'cancelled';
    this.statusDetail = getUi(this.settings).synthesizing;
    this.phaseOverride = 'synthesizing';
    this.renderViews();
    const preparation = exact ? Promise.resolve(exact.data) : this.prepareOnlineAudio({ text, source, key, context }, sessionId);
    const waitStarted = this.playbackTimings.now();
    prefetch();
    const audioData = await this.waitForPreparedAudio(preparation,key,sessionId,runId);
    if (sessionId !== this.sessionId || runId !== this.runId) {
      return 'cancelled';
    }
    this.playbackTimings.record('foregroundWait', this.playbackTimings.now() - waitStarted);
    const gap = waitForGap(this, this.gapUntil);
    this.gapUntil = 0;
    if (gap) await gap;
    await this.waitUntilResumed(sessionId, runId);
    if (sessionId !== this.sessionId || runId !== this.runId) {
      return 'cancelled';
    }
    const item = getCurrentPlaybackItem(this.queue);
    let digest = null;
    if (this.settings.rememberReadingPosition && audioData.audioId) {
      try { digest = await chunkDigest(item.text); } catch {}
    }
    if (sessionId !== this.sessionId || runId !== this.runId) return 'cancelled';
    const gain = this.settings.volumeLeveling === true && !this.previewOwner
      ? await suggestPlaybackGain(audioData.arrayBuffer) : 1;
    if (sessionId !== this.sessionId || runId !== this.runId) return 'cancelled';
    const blob = new Blob([audioData.arrayBuffer], { type: audioData.mimeType });
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.noteReaderItem = item;
    const index = this.queue.currentIndex, part = this.playingPartIndex || 0;
    audio.noteReaderCheckpoint = { audioId: audioData.audioId, digest, length: item.text.length, partIndex: part,
      bridge: this.onlinePlans?.get(index)?.[part]?.bridge };
    const loadingStarted = this.playbackTimings.now();
    let measuredPlaying = false;
    if ((audioData.wordCues?.length || audioData.sentenceCues?.length) && ['markdown','pdf'].includes(this.readingHighlights?.session?.kind)) {
      audio.wordSync = require('./online-words').onlineWords(this,audio,audioData,item,index,part,sessionId,runId);
    } else if (this.untimedCacheHits?.has(audioData)) {
      audio.noteReaderUntimedCache = { text, source };
      this.notifyUntimedCacheIfNeeded(audio, sessionId);
    }
    audio.onplaying = () => {
      if (sessionId !== this.sessionId || runId !== this.runId || this.activeAudio !== audio) return;
      if (this.pauseRequested) { audio.pause(); return; }
      audio.wordSync?.tick();
      if (measuredPlaying) return;
      measuredPlaying = true;
      this.statusDetail='';
      this.renderViews();
      this.playbackTimings.playing(loadingStarted);
    };
    audio.playbackRate = this.settings.speed;
    const volume = this.settings.volume ?? 1;
    const volumeApplied = applyPlaybackVolume(audio, volume, this.sleepTimer, gain);
    if (volumeApplied === false && !this.deviceVolumeNotified && (volume !== 1 || this.settings.volumeLeveling === true)) {
      this.deviceVolumeNotified = true;
      new Notice(this.settings.settingsLanguage === 'chinese'
        ? '请用设备按键调节音量。音量均衡和定时渐弱不可用，定时仍会按时停止。'
        : 'Use device volume controls. Leveling and timer fade-out are unavailable. The timer still stops playback.');
    }
    audio.ontimeupdate = () => {
      if (this.activeAudio === audio && this.sleepTimer?.check()) return;
      audio.wordSync?.tick();
      this.renderViews();
      if (this.activeAudio === audio && Date.now() - (audio.noteReaderSavedAt || 0) >= 5000) {
        audio.noteReaderSavedAt = Date.now();
        void this.rememberPosition(item).catch(() => {});
      }
    };
    const recordDuration = () => {
      if (this.activeAudio !== audio || !Number.isFinite(audio.duration) || !(audio.duration > 0)) return;
      const s = this.sessionTimeline();
      if (!s || s.partDurations[index+':'+part] === audio.duration) return;
      s.partDurations[index+':'+part] = audio.duration;
      s.audioDurations[index] = this.partTiming(index).total;
      invalidateEstimate(s,index);
    };
    audio.ondurationchange = () => { recordDuration();this.renderViews(); };
    this.activeAudio = audio;
    recordDuration();
    this.activeAudioUrl = url;
    this.statusDetail = this.settings.settingsLanguage==='chinese'?'正在加载音频':'Loading audio';
    this.phaseOverride = '';
    this.renderViews();

    return new Promise((resolve, reject) => {
      let settled = false, metadataTimer;
      const settle = (outcome, error) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(metadataTimer);
        this.activePlaybackSettle = null;
        this.cleanupAudio();
        if (error) {
          reject(error);
        } else {
          resolve(outcome);
        }
      };
      this.activePlaybackSettle = (outcome = 'cancelled') => settle(outcome);
      // Calls, headset changes and OS media controls can pause without a UI click.
      audio.onpause = () => {
        audio.wordSync?.stop();
        if (!settled && !audio.ended && !audio.practiceAudio?.holding && audio.paused !== false && this.activeAudio === audio
          && sessionId === this.sessionId && runId === this.runId && !this.pauseRequested) this.pauseReading();
      };
      const complete = () => {
        if (measuredPlaying && sessionId === this.sessionId && runId === this.runId) this.playbackTimings.ended();
        settle('ended');
      };
      const playbackFailed = (invalid) => {
        if (settled) return;
        if (invalid && sessionId === this.sessionId && runId === this.runId && this.activeAudio === audio) {
          this.preparationPool?.discardReady(key, preparation);
          void this.deviceAudioCache?.discardAudio?.(audioData);
        }
        settle('', new Error(this.t('The synthesized audio could not be played on this device.', '合成的音频无法在此设备上播放。')));
      };
      audio.onerror = () => playbackFailed(!audio.error || [3, 4].includes(audio.error.code));
      const play = () => this.requestAudioPlayback(audio, (error) => {
        if (!settled && !this.pauseForBlockedAudio(error, audio)) {
          playbackFailed(error?.name === 'NotSupportedError' || error?.name === 'EncodingError');
        }
      });
      if (this.practice) audio.practiceAudio = bindPracticeAudio(this.practice, audio, {
        current: () => !settled && this.activeAudio === audio && sessionId === this.sessionId && runId === this.runId,
        play: () => { if (!this.pauseRequested) play(); }, complete,
        fail: error => settle('',error), update: () => { audio.wordSync?.tick(); this.renderViews(); },
      });
      if (audio.wordSync) audio.onseeked = audio.onratechange = audio.wordSync.tick;
      audio.onended = () => { if (!settled && !audio.practiceAudio?.ended()) complete(); };
      let requested = false;
      const seek = this.pendingSeek;
      const ready = () => {
        if (settled || requested) return;
        clearTimeout(metadataTimer);
        if (sessionId !== this.sessionId || runId !== this.runId || this.activeAudio !== audio) { settle('cancelled'); return; }
        recordDuration();
        if (seek && seek.index === index && seek.part === part) {
          this.pendingSeek = null;
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            try { audio.currentTime = Math.max(0, Math.min(audio.duration - .001, (seek.partFraction || 0) * audio.duration)); } catch { /* start at part */ }
          }
        }
        if (exact) {
          if (!this.settings.persistentAudioCache || !this.cacheSpeechAllowed(this.cacheSpeechSettings())
            || exact.signature !== onlineConfiguration(this.cacheSpeechSettings())
            || deviceCacheFor(this).token() !== exact.generation
            || !Number.isFinite(audio.duration) || exact.time >= audio.duration - .25) { settle('resume-fallback'); return; }
          try { audio.currentTime = exact.time; } catch { settle('resume-fallback'); return; }
          if (Math.abs(audio.currentTime - exact.time) > .2) { settle('resume-fallback'); return; }
        }
        requested = true;
        audio.noteReaderPendingMetadata = false;
        if (this.sleepTimer?.check()) return;
        if (!this.pauseRequested) play();
      };
      audio.onloadedmetadata = ready;
      if ((!seek && !exact) || audio.readyState >= 1 || (seek && audio.duration > 0)) ready();
      else {
        audio.noteReaderPendingMetadata = true;
        metadataTimer = setTimeout(() => exact ? settle('resume-fallback') : ready(), 5000);
        audio.load();
      }
    });
  }

  cleanupAudio() {
    this.playbackBlocked = false;
    if (this.activeAudio) {
      this.activeAudio.wordSync?.dispose();
      this.activeAudio.onseeked = this.activeAudio.onratechange = null;
      this.activeAudio.practiceAudio?.dispose();
      this.activeAudio.onplaying = null;
      this.activeAudio.onpause = null;
      this.activeAudio.onended = this.activeAudio.onerror = this.activeAudio.onloadedmetadata = this.activeAudio.ontimeupdate = this.activeAudio.ondurationchange = null;
      this.activeAudio.pause();
      this.activeAudio.removeAttribute('src');
      this.activeAudio.load();
      this.activeAudio = null;
    }
    if (this.activeAudioUrl) {
      URL.revokeObjectURL(this.activeAudioUrl);
      this.activeAudioUrl = '';
    }
  }

  requestAudioPlayback(audio, onError) {
    const request = audio.noteReaderPlayRequest = (audio.noteReaderPlayRequest || 0) + 1;
    const rejected = error => {
      if (this.activeAudio !== audio || request !== audio.noteReaderPlayRequest) return;
      if (error?.name === 'AbortError' && this.pauseRequested) return;
      onError(error);
    };
    try {
      const result = audio.play();
      if (result && typeof result.then === 'function') void result.then(() => {
        if (this.activeAudio === audio && this.pauseRequested) audio.pause();
      }, rejected);
    } catch (error) {
      rejected(error);
    }
  }

  cancelActivePlayback() {
    this.readingHighlights?.endWord?.(false);
    clearInterval(this.pendingAudioWait?.timer);
    this.pendingAudioWait=null;
    this.practice?.interrupt();
    this.cancelGap?.(); this.gapUntil = 0;
    if (this.settings.rememberReadingPosition && this.activeAudio) void this.rememberPosition(getCurrentPlaybackItem(this.queue)).catch(() => {});
    const settle = this.activePlaybackSettle;
    this.activePlaybackSettle = null;
    if (this.activeUtterance && typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    this.activeUtterance = null;
    this.cleanupAudio();
    if (settle) {
      settle('cancelled');
    }
    this.releaseResumeWaiters();
  }

  async waitUntilResumed(sessionId, runId) {
    if (typeof document !== 'undefined' && document.hidden && !mayPlayHidden(this.settings) && sessionId === this.sessionId && runId === this.runId) {
      this.pauseReading();
    }
    while (this.pauseRequested && sessionId === this.sessionId && runId === this.runId) {
      await new Promise((resolve) => this.resumeWaiters.push(resolve));
    }
  }

  releaseResumeWaiters() {
    const waiters = this.resumeWaiters.splice(0);
    waiters.forEach((resolve) => resolve());
  }

  pauseReading() {
    if (!this.queue.items.length || this.pauseRequested) {
      return;
    }
    this.pauseRequested = true;
    this.practice?.pause(true);
    if (this.practice?.speakingSince != null) {
      this.practice.spokenMs += Date.now() - this.practice.speakingSince;
      this.practice.speakingSince = null;
    }
    void this.rememberPosition(getCurrentPlaybackItem(this.queue)).catch(() => {});
    this.preparationPool?.pause(true);
    this.playbackTimings?.suspend();
    this.queue = reducePlaybackQueueState(this.queue, { type: 'pause' });
    if (this.activeAudio) {
      markPaused(this.activeAudio);
      this.activeAudio.pause();
    }
    if (this.activeUtterance && typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.pause();
    }
    this.renderViews();
  }

  resumeReading() {
    if (!this.pauseRequested) {
      return;
    }
    if (this.sleepTimer?.check()) return;
    if (typeof document !== 'undefined' && document.hidden && !mayPlayHidden(this.settings)) return;
    this.pauseRequested = false;
    this.queue = reducePlaybackQueueState(this.queue, { type: 'resume' });
    this.preparationPool?.pause(false);
    this.practice?.pause(false);
    this.pdfFeed?.wake();
    if (this.practice && this.activeUtterance) this.practice.speakingSince = Date.now();
    if (this.activeAudio && !this.activeAudio.noteReaderPendingMetadata && !this.practice?.waiting) {
      const sessionId = this.sessionId;
      const runId = this.runId;
      const audio = this.activeAudio;
      if (!this.practice?.sentences) resumeWithContext(audio, this.settings.resumeRewindSeconds);
      this.playbackBlocked = false;
      this.requestAudioPlayback(audio, (error) => {
        if (sessionId === this.sessionId && runId === this.runId && this.activeAudio === audio
          && !this.pauseForBlockedAudio(error, audio)) this.fail(new Error(this.t('The synthesized audio could not be played on this device.', '合成的音频无法在此设备上播放。')));
      });
    }
    this.statusDetail = '';
    if (this.activeUtterance && typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.resume();
    }
    this.releaseResumeWaiters();
    this.renderViews();
  }

  pauseForBlockedAudio(error, audio) {
    if (error?.name !== 'NotAllowedError' || this.activeAudio !== audio) return false;
    this.playbackBlocked = true;
    this.phaseOverride = '';
    this.pauseReading();
    this.renderViews();
    return true;
  }

  togglePause() {
    if (this.pauseRequested) {
      this.resumeReading();
    } else {
      this.pauseReading();
    }
  }

  moveChunk(delta) {
    if (!this.queue.items.length) {
      return;
    }
    const target = Math.max(0, Math.min(
      this.queue.items.length - 1,
      this.queue.currentIndex + Math.sign(Number(delta) || 0)
    ));
    if (target === this.queue.currentIndex) {
      return;
    }
    this.selectChunk(target);
  }

  selectChunk(target, seek = null) {
    if (!Number.isInteger(target) || !this.queue.items[target]) return;
    const paused = !!this.pauseRequested;
    this.runId += 1;
    this.pdfFeed?.wake();
    this.cancelActivePlayback();
    this.pauseRequested = paused;
    this.pendingSeek = seek;
    if (this.listening) this.listening.systemProgress = 0;
    this.playingPartIndex = seek?.part || 0;
    this.resumeCheckpoint = null;
    this.phaseOverride = this.statusDetail = '';
    this.queue = reducePlaybackQueueState(this.queue, { type: 'select', index: target });
    if (paused && this.queue.status !== 'paused') {
      this.queue = reducePlaybackQueueState(reducePlaybackQueueState(this.queue,{type:'play'}), {type:'pause'});
    }
    this.preparationPool?.select(this.onlinePlans?.get(target)?.[this.playingPartIndex]?.key);
    this.preparationPool?.pause(paused);
    this.playbackTimings?.begin('jumpToPlaying');
    this.renderViews();
    void this.runFromCurrent();
  }

  stopReading(options = {}) {
    this.readingHighlights?.dispose();
    this.previewOwner = null;
    this.sessionId += 1;
    this.runId += 1;
    this.resetPreparation();
    this.cancelActivePlayback();
    this.pauseRequested = false;
    this.queue = createPlaybackQueueState();
    this.sourceLabel = '';
    this.statusDetail = '';
    this.phaseOverride = '';
    this.renderViews();
    if (!options.quiet) {
      new Notice(getUi(this.settings).stop);
    }
  }

  fail(error) {
    const message = require('./reader-message').readerMessage(error);
    this.sessionId += 1;
    this.runId += 1;
    this.resetPreparation();
    this.cancelActivePlayback();
    this.phaseOverride = '';
    this.queue = reducePlaybackQueueState(this.queue, { type: 'fail', error: message });
    this.statusDetail = message;
    this.renderViews();
    new Notice(message, 10000);
  }

  async rememberPosition(item) {
    if (this.practice?.selection || !this.settings.rememberReadingPosition || !item || !item.metadata || !item.metadata.filePath) {
      return;
    }
    this.settings.readingPositions = normalizeReadingPositions(this.settings.readingPositions, {
      anchor: createReadingAnchor(item.text),
      chunkIndex: item.metadata.chunkIndex,
      fileMtime: item.metadata.fileMtime,
      filePath: item.metadata.filePath,
      kind: item.metadata.kind,
      pageNumber: item.metadata.pageNumber,
      updatedAt: Date.now(),
      ...(this.settings.persistentAudioCache && this.activeAudio?.noteReaderItem === item
        && audioCheckpoint(this.activeAudio) ? { cachedAudio: audioCheckpoint(this.activeAudio) } : {}),
    });
    await savePreferences(this, { ...this.settings });
  }
}

class NoteReaderMobileSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  clearVoicesListener() {
    if (this.voicesListener) {
      this.voicesListener.synth.removeEventListener?.('voiceschanged', this.voicesListener.handler);
      this.voicesListener = null;
    }
  }

  hide() { this.clearVoicesListener(); this.refreshOverview = null; this.engineControls = null; }

  describeEngine(ui, languageIndex) {
    const s = this.plugin.settings, engine = s.speechEngine;
    const t = (en, zh) => languageIndex === 2 ? zh : en;
    const custom = t('Custom voice', '自定义音色'), consent = t('Permission needed', '待授权');
    const pending = t('Setup needed', '待配置');
    if (engine === 'system') {
      const voices = globalThis.speechSynthesis?.getVoices?.() || [];
      const selected = voices.find(v => v.voiceURI === s.systemVoiceUri);
      return { voice: s.systemVoiceUri ? selected?.name : ui.deviceDefault,
        issue: !voices.length || (s.systemVoiceUri && !selected) ? t('Check voices', '请检查音色') : '',
        readyLabel: t('Available', '可用') };
    }
    if (engine === 'byok') return { voice: s.byokProfile?.voice ? custom : '',
      issue: getByokConfigurationError(s.byokProfile, false) ? pending : !hasByokConsent(s.byokProfile) ? consent : '' };
    if (engine === 'remote-cosyvoice') return { voice: s.remoteVoice ? custom : t('Service default', '服务默认'),
      issue: !s.remoteEndpoint ? pending : !s.remoteConsent ? consent : '' };
    const prefix = engine === 'openrouter' ? 'openRouter' : engine;
    const id = s[prefix + 'Voice'];
    const presets = engine === 'openrouter' ? getOpenRouterVoices(s.openRouterModel) : MICROSOFT_VOICES;
    const voice = engine === 'mimo' ? MIMO_VOICES.find(value => value === id) : presets.find(([key]) => key === id)?.[languageIndex];
    const issue = !s[prefix + 'Consent'] ? consent : !s[prefix + 'SecretName'] || !this.app.secretStorage
      ? t('Select API secret', '待选择密钥') : !id || (engine === 'azure' && !s.azureRegion) ? pending : '';
    return { voice: voice?.split(/[（(]/)[0].trim() || custom, issue };
  }

  addSecretSetting(containerEl, ui, description, settingKey) {
    const controls = this.engineControls;
    if (typeof SecretComponent !== 'function' || !this.app.secretStorage) {
      new Setting(containerEl).setName(ui.secret).setDesc(ui.secretUnavailable);
      return;
    }
    let component;
    new Setting(containerEl)
      .setName(ui.secret)
      .setDesc(description)
      .addComponent((element) => component = new SecretComponent(this.app, element)
        .setValue(this.plugin.settings[settingKey] || '')
        .onChange(async (value) => {
          if (!controls.active()) return;
          const name = String(value || '').trim();
          if (name === this.plugin.settings[settingKey]) return;
          this.plugin.settings[settingKey] = name;
          await this.plugin.saveSettings();
        }));
    return component;
  }

  display() {
    const { containerEl } = this;
    this.clearVoicesListener();
    this.engineControls = null;
    containerEl.empty();
    const ui = getUi(this.plugin.settings);
    containerEl.addClass('note-reader-mobile-settings');
    const heading = containerEl.createDiv({ cls: 'cozy-mobile-settings-header' });
    heading.createEl('strong', { text: ui.title });
    const languageIndex = this.plugin.settings.settingsLanguage === 'chinese' ? 2 : 1;
    const language = heading.createEl('select');
    language.setAttr('aria-label',ui.settingsLanguage);
    for (const [id, text] of [['english','English'], ['chinese','中文']]) language.createEl('option', { text }).value = id;
    language.value = this.plugin.settings.settingsLanguage;
    language.addEventListener('change', () => this.plugin.runSafely(async () => {
      this.plugin.settings.settingsLanguage = language.value;
      await this.plugin.saveSettings();
      this.plugin.refreshCommandNames?.();
      this.previewMessage = '';
      this.display();
      this.plugin.renderViews();
      containerEl.querySelector?.('.cozy-mobile-settings-header select')?.focus?.();
    }));

    const tabs = containerEl.createDiv({ cls: 'note-reader-mobile-settings-tabs' });
    tabs.setAttr('role', 'tablist');
    this.activeTab ||= 'engine';
    const buttons = new Map(), panels = new Map();
    // Keep first open cheap: another category is only mounted on request or search.
    const mount = id => {
      if (!panels.has(id)) {
        const page = containerEl.createDiv({ cls: 'note-reader-mobile-settings-panel' });
        page.setAttr('role', 'tabpanel');
        page.setAttr('aria-label', buttons.get(id).textContent);
        page.hidden = this.activeTab !== id;
        panels.set(id, page);
        this.renderPage(page, id, ui, languageIndex);
      }
      return panels.get(id);
    };
    for (const [id, label] of [['engine', ui.engineTab], ['playback', ui.playbackTab], ['academic', ui.academicTab], ['privacy', ui.privacyTab]]) {
      const button = tabs.createEl('button', { text: label });
      buttons.set(id, button);
      button.type = 'button';
      button.setAttr('role', 'tab');
      button.setAttr('aria-selected', String(this.activeTab === id));
      button.toggleClass('is-active', this.activeTab === id);
      button.addEventListener('click', () => {
        this.activeTab = id;
        mount(id);
        for (const [key, tab] of buttons) {
          tab.setAttr('aria-selected', String(id === key));
          tab.toggleClass('is-active', id === key);
          if (panels.has(key)) panels.get(key).hidden = id !== key;
        }
      });
    }
    mount(this.activeTab);
    require('./settings-search').installSettingsSearch(tabs, this.plugin.settings.settingsLanguage,
      () => Array.from(buttons, ([id, button]) => [button, mount(id)]), setIcon);
  }

  renderPage(containerEl, id, ui, languageIndex) {
    if (id === 'engine') {
    const engine = this.plugin.settings.speechEngine;
    let syncing = false;
    // Only accept edits from the live panel. A host setValue() may call onChange.
    const controls = this.engineControls = {
      active: () => !syncing && this.engineControls === controls && !containerEl.hidden
        && this.plugin.settings.speechEngine === engine,
      show(component, value) {
        if (!component) return;
        syncing = true;
        try { component.setValue(value); } finally { syncing = false; }
      },
    };

    renderEngineChoice(containerEl, this, Setting, true, { system: ui.system, local: ui.remote, byok: ui.byok,
      setIcon, describe: () => this.describeEngine(ui, languageIndex) });

    if (this.plugin.settings.speechEngine === 'system') {
      const zh = languageIndex === 2;
      const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
      const voices = synth?.getVoices?.() || [];
      const voiceSignature = list => list.map(v => `${v.voiceURI}\0${v.name}\0${v.lang}\0${v.localService}`).join('\n');
      const renderedSignature = voiceSignature(voices);
      new Setting(containerEl)
        .setName(ui.systemVoice)
        .setDesc(ui.systemVoiceDesc)
        .addDropdown((dropdown) => {
          dropdown.addOption('', ui.deviceDefault);
          voices.forEach((voice) => dropdown.addOption(voice.voiceURI, `${voice.name} (${voice.lang})${voice.localService === true ? (zh ? ' · 本地' : ' · Local') : ''}`));
          if (this.plugin.settings.systemVoiceUri && !voices.some(v => v.voiceURI === this.plugin.settings.systemVoiceUri)) {
            dropdown.addOption(this.plugin.settings.systemVoiceUri, this.plugin.settings.systemVoiceUri);
          }
          dropdown.setValue(this.plugin.settings.systemVoiceUri).onChange(async (value) => {
            if (!controls.active()) return;
            this.plugin.settings.systemVoiceUri = value;
            await this.plugin.saveSettings();
          });
        })
        .addButton((button) => button.setButtonText(zh ? '刷新音色' : 'Refresh voices').onClick(() => {
          if (!controls.active()) return;
          synth?.getVoices?.();
          this.display();
        }));
      if (synth?.addEventListener) {
        const handler = () => {
          if (this.engineControls !== controls || this.plugin.settings.speechEngine !== 'system' || containerEl.hidden || containerEl.isConnected === false) return;
          const next = synth.getVoices?.() || [];
          if (voiceSignature(next) === renderedSignature) return;
          this.display();
        };
        this.voicesListener = { synth, handler };
        synth.addEventListener('voiceschanged', handler);
      }
    }

    if (this.plugin.settings.speechEngine === 'azure') {
      this.engineConsentSetting = new Setting(containerEl)
        .setName(ui.consent)
        .setDesc(ui.azureConsentDesc)
        .addToggle((toggle) => toggle.setValue(this.plugin.settings.azureConsent).onChange(async (value) => {
          if (!controls.active()) return;
          this.plugin.settings.azureConsent = value;
          await this.plugin.saveSettings();
        }));
      new Setting(containerEl)
        .setName(ui.azureCloud)
        .addDropdown((dropdown) => dropdown
          .addOption('public', ui.publicCloud)
          .addOption('china', ui.chinaCloud)
          .setValue(this.plugin.settings.azureCloud)
          .onChange(async (value) => {
            this.plugin.settings.azureCloud = value;
            await this.plugin.saveSettings();
          }));
      new Setting(containerEl)
        .setName(ui.region)
        .addText((text) => {
          let pendingValue = this.plugin.settings.azureRegion;
          const commitRegion = async () => {
            if (!controls.active()) return;
            const normalized = normalizeAzureRegion(pendingValue);
            if (!normalized) {
              const restored = normalizeAzureRegion(this.plugin.settings.azureRegion) || DEFAULT_SETTINGS.azureRegion;
              this.plugin.settings.azureRegion = restored;
              pendingValue = restored;
              controls.show(text, restored);
              text.inputEl?.setAttribute?.('aria-invalid', 'false');
              await this.plugin.saveSettings();
              new Notice(this.plugin.t(
                `Invalid Azure region (use lowercase letters, digits, and hyphens). Kept ${restored}.`,
                `Azure 区域格式无效（请使用小写字母、数字和连字符），已恢复为 ${restored}。`
              ));
              return;
            }
            text.inputEl?.setAttribute?.('aria-invalid', 'false');
            if (pendingValue !== normalized) {
              pendingValue = normalized;
              controls.show(text, normalized);
            }
            if (normalized !== this.plugin.settings.azureRegion) {
              this.plugin.settings.azureRegion = normalized;
              await this.plugin.saveSettings();
            }
          };
          text.setValue(this.plugin.settings.azureRegion).onChange(async (value) => {
            if (!controls.active()) return;
            pendingValue = value;
            const normalized = normalizeAzureRegion(value);
            text.inputEl?.setAttribute?.('aria-invalid', String(!normalized));
            if (normalized) {
              if (normalized !== this.plugin.settings.azureRegion) {
                this.plugin.settings.azureRegion = normalized;
                await this.plugin.saveSettings();
              }
            } else if (typeof document === 'undefined' || document.activeElement !== text.inputEl) {
              await commitRegion();
            }
          });
          text.inputEl?.addEventListener?.('blur', () => { void commitRegion(); });
          text.inputEl?.addEventListener?.('change', () => { void commitRegion(); });
        });
      new Setting(containerEl)
        .setName(ui.voice)
        .addDropdown((dropdown) => {
          MICROSOFT_VOICES.forEach((voice) => dropdown.addOption(voice[0], voice[languageIndex]));
          dropdown.setValue(this.plugin.settings.azureVoice).onChange(async (value) => {
            this.plugin.settings.azureVoice = value;
            await this.plugin.saveSettings();
          });
        });
      this.addSecretSetting(containerEl, ui, ui.azureSecretDesc, 'azureSecretName');
    }

    if (this.plugin.settings.speechEngine === 'openrouter') {
      require('./catalog-settings').addCatalogSettings(containerEl,this.plugin,Setting,()=>this.display());
      const elevenModel = ELEVENLABS_MODELS.find(([id]) => id === this.plugin.settings.openRouterModel);
      this.engineConsentSetting = new Setting(containerEl)
        .setName(ui.consent)
        .setDesc(ui.openRouterConsentDesc)
        .addToggle((toggle) => toggle.setValue(this.plugin.settings.openRouterConsent).onChange(async (value) => {
          if (!controls.active()) return;
          this.plugin.settings.openRouterConsent = value;
          await this.plugin.saveSettings();
        }));
      new Setting(containerEl)
        .setName(ui.model)
        .setDesc(elevenModel ? elevenModel[languageIndex === 2 ? 5 : 4] : '')
        .addDropdown((dropdown) => {
          const choices=new Map(OPENROUTER_MODELS.map(m=>[m[0],m[languageIndex]]));
          for(const {id,name} of require('./catalog-client').catalogChoices()) if(!choices.has(id)) choices.set(id,name);
          const saved=this.plugin.settings.openRouterModel;
          if(!choices.has(saved)) choices.set(saved,saved);
          for(const [id,name] of choices)dropdown.addOption(id,name);
          dropdown.setValue(this.plugin.settings.openRouterModel).onChange(async (value) => {
            this.plugin.settings.openRouterModel = value;
            this.plugin.settings.openRouterVoice = getDefaultOpenRouterVoice(value);
            await this.plugin.saveSettings();
            this.display();
          });
        });
      const price = getOpenRouterPricing(this.plugin.settings.openRouterModel, this.plugin.settings.settingsLanguage);
      new Setting(containerEl).setName(price.name).setDesc(price.description)
        .addButton(button => button.setButtonText(price.button).onClick(() => {
          const url = getOpenRouterPricing(this.plugin.settings.openRouterModel, this.plugin.settings.settingsLanguage).url;
          if (!openExternalUrl(url)) new Notice(url, 8000);
        }));
      new Setting(containerEl)
        .setName(ui.voice)
        .addDropdown((dropdown) => {
          const list=getOpenRouterVoices(this.plugin.settings.openRouterModel);
          const saved=this.plugin.settings.openRouterVoice;
          if(!list.some(v=>v[0]===saved))dropdown.addOption(saved,saved);
          list.forEach((voice) => dropdown.addOption(voice[0], voice[languageIndex]));
          dropdown.setValue(this.plugin.settings.openRouterVoice).onChange(async (value) => {
            this.plugin.settings.openRouterVoice = value;
            await this.plugin.saveSettings();
          });
        });
      this.addSecretSetting(containerEl, ui, ui.openRouterSecretDesc, 'openRouterSecretName');
      addSpeechContextSetting(containerEl, this.plugin);
    }

    if (this.plugin.settings.speechEngine === 'remote-cosyvoice') {
      let remoteConsentToggle;
      let remoteSecretComponent;
      this.engineConsentSetting = new Setting(containerEl)
        .setName(ui.consent)
        .setDesc(ui.remoteConsentDesc)
        .addToggle((toggle) => {
          remoteConsentToggle = toggle;
          toggle.setValue(this.plugin.settings.remoteConsent).onChange(async (value) => {
            if (!controls.active() || value === this.plugin.settings.remoteConsent) return;
            this.plugin.settings.remoteConsent = value;
            await this.plugin.saveSettings();
          });
        });
      new Setting(containerEl)
        .setName(ui.endpoint)
        .setDesc(ui.endpointDesc)
        .addText((text) => text
          .setPlaceholder('https://tts.example.com/v1/audio/speech')
          .setValue(this.plugin.settings.remoteEndpoint)
          .onChange(async (value) => {
            if (!controls.active()) return;
            const saved = this.plugin.updateRemoteEndpoint(value);
            controls.show(remoteConsentToggle, this.plugin.settings.remoteConsent);
            controls.show(remoteSecretComponent, this.plugin.settings.remoteSecretName);
            await saved;
          }));
      new Setting(containerEl)
        .setName(ui.remoteVoice)
        .addText((text) => text.setValue(this.plugin.settings.remoteVoice).onChange(async (value) => {
          this.plugin.settings.remoteVoice = value.trim();
          await this.plugin.saveSettings();
        }));
      remoteSecretComponent = this.addSecretSetting(containerEl, ui, ui.remoteSecretDesc, 'remoteSecretName');
    }

    if (this.plugin.settings.speechEngine === 'mimo') {
      const zh = this.plugin.settings.settingsLanguage === 'chinese';
      this.engineConsentSetting = new Setting(containerEl).setName(ui.consent)
        .setDesc(zh ? '允许发送当前分段到小米 MiMo。请核对当前服务的数据政策和费用；每段最多 200 字符。' : 'Allow sending the current chunk to Xiaomi MiMo. Review its current data policy and pricing; chunks are capped at 200 characters.')
        .addToggle((toggle) => toggle.setValue(this.plugin.settings.mimoConsent).onChange(async (value) => {
          if (!controls.active()) return;
          this.plugin.settings.mimoConsent = value;
          await this.plugin.saveSettings();
        }));
      this.addSecretSetting(containerEl, ui, zh ? '选择保存 MiMo API 密钥的 Obsidian 秘密。' : 'Select the Obsidian secret containing your MiMo API key.', 'mimoSecretName');
      new Setting(containerEl).setName(ui.voice).addDropdown((dropdown) => {
        MIMO_VOICES.forEach((voice) => dropdown.addOption(voice, voice));
        dropdown.setValue(this.plugin.settings.mimoVoice).onChange(async (value) => {
          this.plugin.settings.mimoVoice = value;
          await this.plugin.saveSettings();
        });
      });
    }
    if (this.plugin.settings.speechEngine === 'byok') this.displayByok(containerEl, ui);
    if (this.engineConsentSetting?.settingEl.parentElement === containerEl) containerEl.insertBefore(this.engineConsentSetting.settingEl, null);
    renderPreview(containerEl, this, setIcon);
    }

    if (id === 'playback') {
    addComfortSettings(containerEl, this.plugin, Setting);
    new Setting(containerEl)
      .setName(this.plugin.settings.settingsLanguage === 'chinese' ? '自动跟随朗读（实验性）' : 'Auto-follow reading (experimental)')
      .setDesc(this.plugin.settings.settingsLanguage === 'chinese'
        ? '默认关闭。随新分段定位；手动滑动暂停本次跟随，在迷你目录中返回朗读位置后恢复。不是逐句滚动。'
        : 'Off by default. Locate each new segment; manual browsing pauses following for this session. Return to reading in the mini outline to resume. Not sentence-level scrolling.')
      .addToggle(toggle => toggle.setValue(this.plugin.settings.readingFollow).onChange(async value => {
        this.plugin.settings.readingFollow = value;
        if (this.plugin.readingHighlights?.session) this.plugin.readingHighlights.session.followPaused = false;
        this.plugin.readingHighlights?.update(true); await this.plugin.saveSettings();
      }));
    addReadingMenuSettings(containerEl, this.plugin, Setting);
    addMiniOutlineSettings(this.plugin, containerEl, Setting);
    require('./settings-heading').settingsHeading(containerEl, Setting, languageIndex === 2 ? '播放' : 'Playback');
    const zhMarks = languageIndex === 2;
    new Setting(containerEl).setName(zhMarks ? '正文朗读标记' : 'Reading text highlight')
      .setDesc(zhMarks ? 'Markdown 和文本型 PDF 逐词模式（实验性）支持能报告词位置的系统音色和部分 OpenRouter 模型。无法准确定位时按段标记，不额外合成。'
        : 'Word modes for Markdown and text PDFs (experimental) use system word events or supported OpenRouter models. Uncertain matches keep passage marks without extra synthesis.')
      .addDropdown(dropdown => dropdown.addOption('off', zhMarks ? '关闭' : 'Off')
        .addOption('segment', zhMarks ? '当前段' : 'Current segment')
        .addOption('sentence', zhMarks ? '当前句子' : 'Current sentence')
        .addOption('word', zhMarks ? '当前词语' : 'Current word')
        .addOption('dual', zhMarks ? '句子＋当前词语' : 'Sentence + current word')
        .setValue(this.plugin.settings.readingHighlight === false ? 'off' : this.plugin.settings.highlightDetail)
        .onChange(async value => {
        this.plugin.settings.readingHighlight = value !== 'off';
        if (value !== 'off') this.plugin.settings.highlightDetail = value;
        await this.plugin.saveSettings();
        this.plugin.readingHighlights?.update(true);
        this.plugin.activeAudio?.wordSync?.tick();
        this.plugin.notifyUntimedCacheIfNeeded?.(this.plugin.activeAudio, this.plugin.sessionId);
        this.plugin.renderViews();
      }));

    new Setting(containerEl)
      .setName(ui.speed)
      .addSlider((slider) => slider
        .setLimits(0.5, 3, 0.05)
        .setValue(this.plugin.settings.speed)
        .setDynamicTooltip()
        .onChange(async (value) => {
          await this.plugin.setPlaybackSpeed(value);
        }));
    const writableVolume = canAdjustVolume(this.plugin.settings);
    new Setting(containerEl).setName(ui.volume)
      .setDesc(!writableVolume ? (languageIndex === 2
        ? '请使用设备音量按键调节音量。此设备不支持播放器音量调节，已保存的偏好不变。'
        : 'Use device hardware volume buttons. Player volume control is unavailable on this device; saved preferences are unchanged.') : '')
      .addSlider((slider) => {
        slider.setLimits(0, 1, 0.01).setValue(this.plugin.settings.volume).setDynamicTooltip();
        if (!writableVolume) { slider.setDisabled?.(true); return; }
        slider.onChange(async (value) => {
          this.plugin.applyVolume(value);
          await this.plugin.saveSettings();
        });
      });
    if (this.plugin.settings.speechEngine === 'system') containerEl.createEl('p', { cls: 'setting-item-description', text: ui.systemControls });
    const playbackAdvanced = disclosure(containerEl, languageIndex === 2 ? '高级选项' : 'Advanced options');
    new Setting(playbackAdvanced).setName(languageIndex === 2 ? '后台纯音频（实验性）' : 'Background audio only (experimental)')
      .setDesc(languageIndex === 2
        ? '默认关闭。在线或自建语音在切到后台时尝试继续播放，并提供系统媒体控制；不显示文档名或正文。iOS 可能仍会挂起应用，不能保证锁屏连续播放；系统语音仍会暂停。'
        : 'Off by default. Try continuing online/self-hosted audio in the background with system media controls. No note titles or text on the lock screen. iOS may still suspend the app; uninterrupted background playback is not guaranteed. System speech still pauses.')
      .addToggle(toggle => toggle.setValue(this.plugin.settings.backgroundAudio).onChange(async value => {
        this.plugin.settings.backgroundAudio = value;
        await this.plugin.saveSettings();
        if (!value && typeof document !== 'undefined' && document.hidden) this.plugin.pauseReading();
        this.plugin.backgroundControls?.update();
      }));
    const quickStart = new Setting(playbackAdvanced).setName(ui.rapidStart)
      .setDesc(languageIndex === 2 ? '首句较短时可更早播放。' : 'Start sooner when the first sentence is short.')
      .addToggle((toggle) => toggle.setValue(this.plugin.settings.rapidStart).onChange(async (value) => {
        this.plugin.settings.rapidStart = value;
        await this.plugin.saveSettings();
      }));
    addTechnicalHelp(quickStart, this.plugin.settings.settingsLanguage, ui.rapidStartDesc);
    new Setting(playbackAdvanced).setName(this.plugin.settings.settingsLanguage === 'chinese' ? '提前准备下一小段' : 'Prepare the next audio part')
      .setDesc(this.plugin.settings.settingsLanguage === 'chinese'
        ? '默认关闭。最多提前发送下一小段，同时最多两个请求。1.5 倍速及以上可能按近期耗时缩短过渡段，增加请求。未收听内容也可能计费。'
        : 'Off by default. Prepare at most one upcoming part, with up to two requests in flight. At 1.5x or faster a slow service may trigger shorter parts and more requests. Unplayed text may be billed.')
      .addToggle(toggle => toggle.setValue(this.plugin.settings.onlinePrefetch).onChange(async value => {
        this.plugin.settings.onlinePrefetch = value;
        await this.plugin.saveSettings();
      }));
    new Setting(playbackAdvanced)
      .setName(ui.chunks)
      .setDesc(ui.chunksDesc)
      .addText((text) => {
        let pendingValue = this.plugin.settings.chunkLimits, syncingChunks = false;
        const commitChunks = async () => {
          const { valid, normalized } = parseChunkLimitsInput(pendingValue);
          text.inputEl?.setAttribute?.('aria-invalid', 'false');
          const changed = normalized !== this.plugin.settings.chunkLimits;
          this.plugin.settings.chunkLimits = normalized;
          if (!valid || pendingValue.trim() !== normalized) {
            pendingValue = normalized;
            syncingChunks = true;
            try { text.setValue(normalized); } finally { syncingChunks = false; }
          }
          if (changed) await this.plugin.saveSettings();
          if (!valid) {
            new Notice(this.plugin.t(
              `Invalid chunk limits (use comma-separated positive integers). Using ${normalized}.`,
              `分段长度格式无效（请填写英文逗号分隔的正整数），已调整为 ${normalized}。`
            ));
          }
        };
        text.setValue(this.plugin.settings.chunkLimits).onChange(async (value) => {
          if (syncingChunks) return;
          pendingValue = value;
          const { valid, normalized } = parseChunkLimitsInput(value);
          text.inputEl?.setAttribute?.('aria-invalid', String(!valid));
          if (valid) {
            if (normalized !== this.plugin.settings.chunkLimits) {
              this.plugin.settings.chunkLimits = normalized;
              await this.plugin.saveSettings();
            }
          } else if (typeof document === 'undefined' || document.activeElement !== text.inputEl) {
            await commitChunks();
          }
        });
        text.inputEl?.addEventListener?.('blur', () => { void commitChunks(); });
        text.inputEl?.addEventListener?.('change', () => { void commitChunks(); });
      });
    }
    if (id === 'academic') {
    const customProfile = require('./reading-profile-setting').addReadingProfileSetting(containerEl, this.plugin, Setting, () => this.display());
    const refreshPreview = require('./academic-preview').addAcademicPreview(containerEl, this.plugin.settings.settingsLanguage,
      sample => this.plugin.prepareText(sample));
    const saveAcademic = () => { refreshPreview(); return this.plugin.saveSettings(); };
    const zhProse=this.plugin.settings.settingsLanguage==='chinese';
    new Setting(containerEl).setName(zhProse?'正文括号读法':'Parentheses in prose')
      .setDesc(zhProse?'默认保留内容并自然停顿。跳过内容可能丢失重要条件。公式另按公式设置处理。下次朗读生效。'
        :'Natural pauses keep the words. Omitting asides may remove important conditions. Math has separate rules. Applies next reading.')
      .addDropdown(d=>d.addOption('natural',zhProse?'自然停顿（默认）':'Natural pauses')
        .addOption('omit',zhProse?'跳过括号及内容':'Omit asides')
        .addOption('keep',zhProse?'保留原始标点':'Keep punctuation')
        .setValue(this.plugin.settings.proseBrackets || 'natural').onChange(async value=>{
          this.plugin.settings.proseBrackets=require('@laginae/note-reader-core/prose').proseMode(value);
          await saveAcademic();
        }));
    addSpeechTermsSettings(containerEl, this.plugin);
    new Setting(containerEl)
      .setName(ui.stripMarkdown)
      .setDesc(ui.stripMarkdownDesc)
      .addToggle((toggle) => toggle.setValue(this.plugin.settings.stripMarkdown).onChange(async (value) => {
        this.plugin.settings.stripMarkdown = value;
        await saveAcademic();
      }));
    new Setting(containerEl)
      .setName(ui.mathLanguage)
      .addDropdown((dropdown) => dropdown
        .addOption('english', ui.english)
        .addOption('chinese', ui.chinese)
        .addOption('skip', ui.skip)
        .setValue(this.plugin.settings.mathReadingLanguage)
        .onChange(async (value) => {
          this.plugin.settings.mathReadingLanguage = value;
          await saveAcademic();
        }));
    const options = academicOptions(this.plugin.settings);
    addOcrSettings(containerEl, this.plugin, Setting);
    const zh = this.plugin.settings.settingsLanguage === 'chinese';
    const label = (en, cn) => zh ? cn : en;
    new Setting(containerEl).setName(label('Skip PDF headers and footers', '跳过 PDF 页眉页脚'))
      .setDesc(label('Locally filters repeated short edge lines and page numbers. Uncertain text and selection-only reading are preserved. Applies to the next reading session; disable if body text is omitted.', '在本地过滤页边重复短行和页码；不确定的文字和仅选中文字保留。下次朗读生效；发现正文误删时可关闭。'))
      .addToggle((toggle) => toggle.setValue(this.plugin.settings.pdfSkipHeaders).onChange(async (value) => {
        this.plugin.settings.pdfSkipHeaders = value;
        await saveAcademic();
      }));
    const footnoteMode = new Setting(containerEl).setName(label('PDF footnote reading', 'PDF 脚注朗读'))
      .setDesc(label('Body only by default. Applies to the next reading, not selection-only reading.', '默认只读正文。下次朗读生效，不影响仅朗读选中文字。'))
      .addDropdown((dropdown) => dropdown.addOption('body', label('Body only', '只读正文'))
        .addOption('inline', label('Original order, including footnotes', '保留原顺序（含脚注）'))
        .addOption('footnotes', label('Footnotes only', '只读脚注'))
        .setValue(this.plugin.settings.pdfFootnoteMode).onChange(async (value) => {
          this.plugin.settings.pdfFootnoteMode = normalizeFootnoteMode(value);
          await saveAcademic();
        }));
    addTechnicalHelp(footnoteMode, this.plugin.settings.settingsLanguage, label(
      'Uses bottom-page markers, smaller type and spacing to identify notes and first-page correspondence blocks. Uncertain text is preserved.',
      '结合页底标号、小字号和间距识别脚注及首页作者信息，无法确定的文字会保留。'));
    if (customProfile) {
    for (const [key, name] of [['academicMathMode', label('Formula reading', '公式朗读')], ['academicTableMode', label('Table reading', '表格朗读')]]) {
      new Setting(containerEl).setName(name)
        .setDesc(label('Applies when Strip Markdown is enabled. Smart mode skips complex formulas or long numeric tables. All mode still omits formulas that cannot be parsed safely.', '开启“移除 Markdown 格式”后生效。智能模式跳过复杂公式或较长数字表格；完整模式仍会略过无法可靠解析的公式。'))
        .addDropdown((dropdown) => dropdown.addOption('smart', label('Smart', '智能'))
          .addOption('all', label('All supported content', '全部支持的内容')).addOption('skip', label('Skip', '略过'))
          .setValue(options[key]).onChange(async (value) => {
            this.plugin.settings[key] = value;
            await saveAcademic();
          }));
    }
    new Setting(containerEl).setName(label('Repeat table headers for each row', '每行重复表头'))
      .setDesc(label('Turn off to hear headers once, then row numbers and values. Empty cells keep their position; PDF headers are not guessed.', '关闭后只在开头读一次表头，再读行号与数据。保留空单元格位置，不猜测 PDF 的列名。'))
      .addToggle(toggle => toggle.setValue(options.academicTableRepeatHeaders).onChange(async value => {
        this.plugin.settings.academicTableRepeatHeaders = value;
        await saveAcademic();
      }));
    const wording = disclosure(containerEl, label('Formula details', '公式读法细节'));
    new Setting(wording).setName(label('Formula wording', '公式用词'))
      .addDropdown((dropdown) => dropdown.addOption('concise', 'sub / bar').addOption('verbose', label('Expanded wording', '完整术语'))
        .setValue(options.academicMathStyle).onChange(async (value) => {
          this.plugin.settings.academicMathStyle = value;
          await saveAcademic();
        }));
    new Setting(wording).setName(label('Interval speech (concise style)', '区间读法（简洁模式）'))
      .setDesc(label('Natural comparisons preserve endpoint inclusion. Bounds only omits inclusion.', '自然读法用比较词保留端点条件；只读起止值会省略端点是否包含的信息。'))
      .addDropdown(dropdown => dropdown.addOption('natural', label('Natural comparisons', '自然读法（保留端点条件）'))
        .addOption('precise', label('Explicit endpoints', '明确端点条件'))
        .addOption('range', label('Only read lower to upper', '只读起点到终点'))
        .setValue(options.academicIntervalStyle).onChange(async value => {
          this.plugin.settings.academicIntervalStyle = academicOptions({ academicIntervalStyle: value }).academicIntervalStyle;
          await saveAcademic();
        }));
    new Setting(wording).setName(label('Simple function speech', '简单函数读法'))
      .setDesc(label('Follow formula language: Chinese uses f x, English uses f of x. Prose and explicit wording are unchanged.', '随公式朗读语言：中文读 f x，英文读 f of x。不改变正文或完整读法。'))
      .addDropdown(dropdown => dropdown.addOption('auto', label('Follow formula language', '随公式朗读语言'))
        .addOption('of', label('Keep of: f of x', '保留 of：f of x'))
        .addOption('compact', label('Omit of: f x', '省略 of：f x'))
        .setValue(options.academicFunctionStyle).onChange(async value => {
          this.plugin.settings.academicFunctionStyle = academicOptions({ academicFunctionStyle: value }).academicFunctionStyle;
          await saveAcademic();
        }));
    }
    new Setting(containerEl).setName(label('Announce omitted content', '提示略过内容'))
      .addToggle((toggle) => toggle.setValue(options.academicSkipNotice).onChange(async (value) => {
        this.plugin.settings.academicSkipNotice = value;
        await saveAcademic();
      }));
    }
    if (id === 'playback') {
    new Setting(containerEl)
      .setName(ui.remember)
      .setDesc(ui.rememberDesc)
      .addToggle((toggle) => toggle.setValue(this.plugin.settings.rememberReadingPosition).onChange(async (value) => {
        this.plugin.settings.rememberReadingPosition = value;
        await this.plugin.saveSettings();
      }));
    }
    if (id === 'privacy') {
    const label = (en, zh) => this.plugin.settings.settingsLanguage === 'chinese' ? zh : en;
    new Setting(containerEl).setName(ui.privacy).setDesc(ui.privacyDesc);
    addDeviceCacheSettings(containerEl, this.plugin, Setting, Notice);
    const maintenance = disclosure(containerEl, label('Clear caches and history', '清理缓存与记录'));
    new Setting(maintenance).setName(label('Clear session audio', '清除本次音频缓存'))
      .setDesc(label('Stop playback and release cached audio. Documents, exports, credentials and saved positions are kept.', '停止播放并释放音频缓存；保留文档、导出、凭据与续读记录。'))
      .addButton(button => button.setButtonText(label('Clear audio', '清除音频')).onClick(() => this.plugin.stopReading({ quiet: true })));
    new Setting(maintenance).setName(label('Clear outline cache', '清除大纲缓存'))
      .setDesc(label('Release the in-memory outline and close its panel. Playback, saved positions and exported files are kept.', '释放内存中的大纲并关闭大纲面板；不影响播放、续读记录或导出文件。'))
      .addButton((button) => button.setButtonText(label('Clear cache', '清除缓存')).onClick(() => {
        this.plugin.clearOutlineCache(); new Notice(label('Outline cache cleared.', '已清除大纲缓存。'));
      }));
    new Setting(maintenance).setName(label('Clear saved reading positions', '清除续读记录'))
      .setDesc(label('Remove saved positions after confirmation; do not delete audio exports or documents.', '确认后移除保存的阅读位置，不删除导出音频或文档。'))
      .addButton((button) => button.setButtonText(label('Clear positions…', '清除记录…')).onClick(() => this.plugin.confirmClearReadingPositions()));
    new Setting(containerEl).setName(label('Reset settings', '恢复默认设置'))
      .setDesc(label('Restore default reading, playback, and engine preferences after confirmation. API secrets, online permissions, the strict endpoint filter, endpoints, language, and saved reading positions are kept.', '确认后恢复默认的阅读、播放与引擎偏好设置；保留 API 秘密、在线授权、严格筛选端点、接口地址、界面语言和续读记录。'))
      .addButton((button) => {
        button.setButtonText(label('Reset settings…', '恢复默认设置…'));
        button.setWarning?.();
        button.onClick(() => this.plugin.confirmResetSettings(() => this.display()));
      });
    new Setting(containerEl)
      .setName(ui.feedback)
      .setDesc(ui.feedbackDesc)
      .addButton((button) => button.setButtonText(ui.openIssues).onClick(() => {
        if (!openExternalUrl(GITHUB_ISSUES_URL)) {
          new Notice(GITHUB_ISSUES_URL, 8000);
        }
      }));
    }
  }

  displayByok(containerEl, ui) {
    const zh = this.plugin.settings.settingsLanguage === 'chinese';
    const label = (en, cn) => zh ? cn : en;
    const settings = this.plugin.settings;
    const controls = this.engineControls;
    const provider = settings.byokProfile.provider;
    const canEdit = () => controls.active() && this.plugin.settings.byokProfile.provider === provider;
    let consentToggle;
    let secretComponent;
    const notice = new Setting(containerEl).setName(label('OpenAI API notice', 'OpenAI 接口提醒'));
    const refreshNotice = () => {
      const message = openAiSpeechNotice(this.plugin.settings.byokProfile, zh);
      notice.settingEl.hidden = !message; notice.setDesc(message);
    };
    refreshNotice();
    const update = async (patch, redraw = false) => {
      if (!canEdit()) return;
      const current = this.plugin.settings.byokProfile;
      const next = updateByokProfile(current, patch);
      if (Object.keys(next).every(key => next[key] === current[key])) return;
      this.plugin.settings.byokProfile = next;
      refreshNotice();
      controls.show(consentToggle, hasByokConsent(next));
      if (next.secretName !== current.secretName) controls.show(secretComponent, next.secretName);
      await this.plugin.saveSettings();
      if (redraw && this.engineControls === controls) this.display();
    };
    this.engineConsentSetting = new Setting(containerEl).setName(ui.consent)
      .setDesc(label('Allow this configuration to send text and incur charges. The service may retain text or use it for training; BYOK does not guarantee ZDR. Review the provider policy before enabling. Revoking consent cannot recall sent text.', '允许此配置发送文本并产生费用。服务可能留存文本或用于训练，BYOK 不保证 ZDR；开启前请核对服务商政策。撤销授权无法收回已发送文本。'))
      .addToggle((toggle) => {
        consentToggle = toggle;
        toggle.setValue(hasByokConsent(settings.byokProfile)).onChange(async (value) => {
          if (!canEdit()) return;
          const profile = this.plugin.settings.byokProfile;
          if (value === hasByokConsent(profile)) return;
          const error = value && getByokConfigurationError(profile, false);
          if (error) { controls.show(toggle, false); new Notice(error); return; }
          this.plugin.settings.byokProfile = value ? grantByokConsent(profile) : { ...profile, consent: '' };
          await this.plugin.saveSettings();
        });
      });
    new Setting(containerEl).setName(label('API type', '接口类型')).addDropdown((dropdown) => {
      Object.entries(BYOK_PROVIDERS).forEach(([id, preset]) => dropdown.addOption(id, preset.name));
      dropdown.setValue(settings.byokProfile.provider).onChange(async (value) => {
        const preset = BYOK_PROVIDERS[value];
        await update({ provider: value, endpoint: preset.endpoint, model: preset.model, voice: preset.voice }, true);
      });
    });
    if (settings.byokProfile.provider === 'openai-realtime') new Setting(containerEl)
      .setName(label('Experimental Realtime reading', '实验性 Realtime 朗读'))
      .setDesc(label('Separate session per segment; no microphone or tools. Transcripts must match before audio is played or exported as WAV; numbers may fail this conservative check. Audio-token billing; no automatic retry or ZDR guarantee. Live account, CORS and device validation remain required.',
        '每段独立会话，不使用麦克风或工具。转写核对一致后才播放或导出 WAV；数字读法差异也可能被拦截。按音频 token 计费，不自动重试、不保证 ZDR。仍需真实账户、CORS 和真机验证。'));
    const endpoint = new Setting(containerEl).setName(label('Speech endpoint', '语音接口地址'))
      .setDesc(label('HTTPS only, with browser CORS support. Redirects are refused. Changing the endpoint clears the selected secret and consent; no automatic fallback.', '仅支持 HTTPS，服务器须允许浏览器 CORS 请求。拒绝重定向；修改地址会清除密钥关联和授权，不自动回退。'));
    if (settings.byokProfile.provider === 'minimax') {
      endpoint.addDropdown((dropdown) => dropdown.addOption('https://api.minimax.io/v1/t2a_v2', label('International', '国际站'))
        .addOption('https://api.minimaxi.com/v1/t2a_v2', label('China', '中国站')).setValue(settings.byokProfile.endpoint)
        .onChange((value) => update({ endpoint: value }, true)));
    } else if (settings.byokProfile.provider === 'openai-compatible') {
      endpoint.addText((text) => text.setValue(settings.byokProfile.endpoint).onChange(async (value) => {
        await update({ endpoint: value });
      }));
    } else endpoint.setDesc(settings.byokProfile.endpoint);
    for (const [key, name] of [['model', ui.model], ['voice', label('Voice ID', '音色 ID')]]) {
      const row = new Setting(containerEl).setName(name);
      if (settings.byokProfile.provider === 'openai-realtime' && key === 'voice') {
        row.addDropdown(dropdown => {
          for (const voice of REALTIME_VOICES) dropdown.addOption(voice, voice);
          dropdown.setValue(settings.byokProfile.voice).onChange(value => update({ voice: value }));
        });
      } else row.addText((text) => text.setValue(settings.byokProfile[key])
        .setDisabled(settings.byokProfile.provider === 'openai-realtime' && key === 'model')
        .onChange((value) => update({ [key]: value })));
    }
    if (typeof SecretComponent === 'function' && this.app.secretStorage) {
      new Setting(containerEl).setName(ui.secret).addComponent((element) => {
        secretComponent = new SecretComponent(this.app, element)
          .setValue(settings.byokProfile.secretName).onChange((value) => update({ secretName: value }));
        return secretComponent;
      });
    } else new Setting(containerEl).setName(ui.secret).setDesc(ui.secretUnavailable);
    const help = containerEl.createEl('a', { text: label('Provider API and voice documentation', '接口与音色文档') });
    help.href = BYOK_PROVIDERS[settings.byokProfile.provider].docs;
    help.setAttr('target', '_blank'); help.setAttr('rel', 'noopener noreferrer');
  }
}

module.exports = { default: NoteReaderMobilePlugin };
COZY_TEST: {
  module.exports.__test = {
    GITHUB_ISSUES_URL,
    UI,
    VIEW_TYPE,
    detectSettingsLanguage,
    getUi,
    getWindowSelectionContext,
    isTextInputTarget,
    parseChunkLimitsInput,
    resetSettings,
    sentenceBoundaryTracker,
    NoteReaderMobileSettingTab,
  };
}
