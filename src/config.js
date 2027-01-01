'use strict';
const { MINI_DEFAULTS, normalizeMiniSettings } = require('./mini-outline');
const { storedReadingPreferences } = require('@laginae/note-reader-core/reading-profiles');

const { normalizeByokProfile } = require('./byok');
const { ELEVENLABS_MODELS, ELEVENLABS_VOICES } = require('./openrouter-elevenlabs');
const { normalizedTerms, contextOptions } = require('./speech-options');
const MIMO_ENDPOINT = 'https://api.xiaomimimo.com/v1/chat/completions';
const MIMO_VOICES = ['白桦', '苏打', '冰糖', '茉莉', 'Dean', 'Milo', 'Mia', 'Chloe'];

const DEFAULT_AZURE_VOICE = 'en-GB-SoniaNeural';
const routerCatalog = require('@laginae/note-reader-core/speech-catalog');
const { model:DEFAULT_OPENROUTER_MODEL, voice:DEFAULT_OPENROUTER_VOICE } = routerCatalog.ROUTER_DEFAULT;
const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/audio/speech';
const ONLINE_CHUNK_LIMITS = [200, 400, 800];
const SPEECH_ENGINES = ['system', 'azure', 'openrouter', 'mimo', 'remote-cosyvoice', 'byok'];
const OPENROUTER_DEFAULT_VOICES = Object.freeze({
  ...Object.fromEntries(routerCatalog.PRESETS.map(p=>[p.id,p.voices[0]])),
  ...Object.fromEntries(ELEVENLABS_MODELS.map(([model, voice]) => [model, voice])),
  'hexgrad/kokoro-82m': 'bf_emma',
  'microsoft/mai-voice-2': 'en-US-Harper:MAI-Voice-2',
  'microsoft/mai-voice-2-flash': 'en-US-Harper:MAI-Voice-2',
  'google/gemini-3.1-flash-tts-preview': 'Sulafat',
});

const MICROSOFT_VOICES = [
  ['zh-CN-XiaoxiaoNeural', 'Mandarin - Xiaoxiao (female)', '普通话 - 小晓（女声）'],
  ['zh-CN-XiaoyiNeural', 'Mandarin - Xiaoyi (female)', '普通话 - 小艺（女声）'],
  ['zh-CN-YunxiNeural', 'Mandarin - Yunxi (male)', '普通话 - 云希（男声）'],
  ['zh-CN-YunyangNeural', 'Mandarin - Yunyang (male)', '普通话 - 云扬（男声）'],
  ['en-US-JennyNeural', 'US English - Jenny (female)', '美式英语 - Jenny（女声）'],
  ['en-US-GuyNeural', 'US English - Guy (male)', '美式英语 - Guy（男声）'],
  ['en-GB-SoniaNeural', 'UK English - Sonia (female)', '英式英语 - Sonia（女声）'],
  ['en-GB-RyanNeural', 'UK English - Ryan (male)', '英式英语 - Ryan（男声）'],
];

const OPENROUTER_MODELS = [
  ...routerCatalog.PRESETS.map(p=>[p.id,p.name+' (preview)',p.name+'（试用）']),
  ...ELEVENLABS_MODELS.map(([model, , en, zh]) => [model, en, zh]),
  ['hexgrad/kokoro-82m', 'Kokoro 82M - low cost, broad voice choice', 'Kokoro 82M - 成本较低、音色丰富'],
  ['microsoft/mai-voice-2', 'Microsoft MAI-Voice-2 - expressive long-form voice', 'Microsoft MAI-Voice-2 - 表现力较强、适合长文'],
  ['microsoft/mai-voice-2-flash', 'Microsoft MAI-Voice-2 Flash - lower latency', 'Microsoft MAI-Voice-2 Flash - 延迟较低'],
  ['google/gemini-3.1-flash-tts-preview', 'Gemini 3.1 Flash TTS Preview - multilingual styles', 'Gemini 3.1 Flash TTS 预览版 - 多语言风格'],
];

const OPENROUTER_VOICES = {
  ...Object.fromEntries(routerCatalog.PRESETS.map(p=>[p.id,p.voices.map(id=>[id,id,id])])),
  ...Object.fromEntries(ELEVENLABS_MODELS.map(([model]) => [model, ELEVENLABS_VOICES])),
  'hexgrad/kokoro-82m': [
    ['zf_xiaoxiao', 'Xiaoxiao (Chinese female)', '小晓（中文女声）'],
    ['zm_yunyang', 'Yunyang (Chinese male)', '云扬（中文男声）'],
    ['af_heart', 'Heart (US English female)', 'Heart（美式英语女声）'],
    ['am_michael', 'Michael (US English male)', 'Michael（美式英语男声）'],
    ['bf_emma', 'Emma (UK English female)', 'Emma（英式英语女声）'],
    ['bm_george', 'George (UK English male)', 'George（英式英语男声）'],
  ],
  'microsoft/mai-voice-2': [
    ['en-US-Ethan:MAI-Voice-2', 'Ethan (US English male, compatibility preset)', 'Ethan（美式英语男声，兼容预设）'],
    ['en-US-Grant:MAI-Voice-2', 'Grant (US English male, compatibility preset)', 'Grant（美式英语男声，兼容预设）'],
    ['en-US-Jasper:MAI-Voice-2', 'Jasper (US English male, compatibility preset)', 'Jasper（美式英语男声，兼容预设）'],
    ['zh-CN-Bo:MAI-Voice-2', 'Bo (Mandarin male, compatibility preset)', 'Bo（普通话男声，兼容预设）'],
    ['zh-CN-Lan:MAI-Voice-2', 'Lan (Mandarin female, compatibility preset)', 'Lan（普通话女声，兼容预设）'],
    ['zh-CN-Mei:MAI-Voice-2', 'Mei (Mandarin female, compatibility preset)', 'Mei（普通话女声，兼容预设）'],
    ['en-US-Harper:MAI-Voice-2', 'Harper (US English)', 'Harper（美式英语）'],
    ['fr-FR-Soleil:MAI-Voice-2', 'Soleil (French)', 'Soleil（法语）'],
    ['de-DE-Klaus:MAI-Voice-2', 'Klaus (German)', 'Klaus（德语）'],
  ],
  'microsoft/mai-voice-2-flash': [
    ['en-US-Ethan:MAI-Voice-2-Flash', 'Ethan (US English male, compatibility preset)', 'Ethan（美式英语男声，兼容预设）'],
    ['en-US-Olivia:MAI-Voice-2-Flash', 'Olivia (US English female, compatibility preset)', 'Olivia（美式英语女声，兼容预设）'],
    ['zh-CN-Bo:MAI-Voice-2-Flash', 'Bo (Mandarin male, compatibility preset)', 'Bo（普通话男声，兼容预设）'],
    ['zh-CN-Wei:MAI-Voice-2-Flash', 'Wei (Mandarin male, compatibility preset)', 'Wei（普通话男声，兼容预设）'],
    ['zh-CN-Lan:MAI-Voice-2-Flash', 'Lan (Mandarin female, compatibility preset)', 'Lan（普通话女声，兼容预设）'],
    ['zh-CN-Mei:MAI-Voice-2-Flash', 'Mei (Mandarin female, compatibility preset)', 'Mei（普通话女声，兼容预设）'],
    ['en-US-Harper:MAI-Voice-2', 'Harper (US English female, OpenRouter-listed ID)', 'Harper（美式英语女声，OpenRouter 已列出）'],
    ['es-MX-Valeria:MAI-Voice-2', 'Valeria (Mexican Spanish)', 'Valeria（墨西哥西班牙语）'],
    ['fr-FR-Soleil:MAI-Voice-2', 'Soleil (French)', 'Soleil（法语）'],
    ['de-DE-Klaus:MAI-Voice-2', 'Klaus (German)', 'Klaus（德语）'],
  ],
  'google/gemini-3.1-flash-tts-preview': [
    ['Charon', 'Charon (informative)', 'Charon（信息型）'],
    ['Rasalgethi', 'Rasalgethi (informative)', 'Rasalgethi（信息型）'],
    ['Schedar', 'Schedar (even)', 'Schedar（平稳）'],
    ['Iapetus', 'Iapetus (clear)', 'Iapetus（清晰）'],
    ['Gacrux', 'Gacrux (mature)', 'Gacrux（成熟）'],
    ['Sulafat', 'Sulafat (warm)', 'Sulafat（温暖）'],
  ],
};

const DEFAULT_SETTINGS = Object.freeze({
  ...MINI_DEFAULTS,
  ocrEnabled: false,
  readingContextMenu: true,
  readingFloatingToolbar: false,
  floatingPauseButton: false,
  floatingButtonStyle: 'standard',
  ...require('./cat-button').petSettings(),
  proseBrackets:'natural', strictSpeechRoutes:false,
  floatingStopButton: true,
  floatingSeekButtons: false,
  floatingSpeedButtons: false,
  floatingRightClickVolume: false,
  floatingExtra1:'', floatingExtra2:'', floatingExtra3:'', practicePreset:'',
  readingFloatingAction: 'selection',
  settingsLanguage: 'english',
  speechEngine: 'system',
  systemVoiceUri: '',
  azureConsent: false,
  azureCloud: 'public',
  azureRegion: 'eastasia',
  azureVoice: DEFAULT_AZURE_VOICE,
  azureSecretName: '',
  openRouterConsent: false,
  openRouterContext: false,
  speechTermsEnabled: false,
  speechTerms: '',
  openRouterModel: DEFAULT_OPENROUTER_MODEL,
  openRouterVoice: DEFAULT_OPENROUTER_VOICE,
  openRouterSecretName: '',
  remoteConsent: false,
  remoteEndpoint: '',
  remoteVoice: '',
  remoteSecretName: '',
  mimoConsent: false,
  mimoSecretName: '',
  mimoVoice: '冰糖',
  byokProfile: Object.freeze(normalizeByokProfile()),
  volume: 1,
  rapidStart: false,
  resumeRewindSeconds: 0,
  naturalPauses: false,
  volumeLeveling: false,
  onlinePrefetch: false,
  persistentAudioCache: false,
  backgroundAudio: false,
  ...storedReadingPreferences(null),
  academicSkipNotice: true,
  pdfSkipHeaders: true,
  pdfFootnoteMode: 'body',
  speed: 1,
  chunkLimits: ONLINE_CHUNK_LIMITS.join(','),
  stripMarkdown: true,
  mathReadingLanguage: 'english',
  rememberReadingPosition: false,
  readingHighlight: true,
  highlightDetail: 'segment',
  readingFollow: false,
  readingPositions: {},
});

function normalizeSpeechEngine(value) {
  const engine = String(value || '').trim().toLowerCase();
  return SPEECH_ENGINES.includes(engine) ? engine : DEFAULT_SETTINGS.speechEngine;
}

function normalizeSpeed(value) {
  const speed = Number(value);
  return Number.isFinite(speed) ? Math.max(0.5, Math.min(3, speed)) : 1;
}

function normalizeAzureRegion(value) {
  const region = String(value || '').trim().toLowerCase();
  return /^[a-z0-9-]{2,40}$/.test(region) ? region : '';
}

function normalizeAzureVoice(value) {
  const voice = String(value || '').trim();
  return /^[a-z]{2,3}-[a-z]{2}-[a-z0-9][a-z0-9._:-]{1,190}$/i.test(voice)
    ? voice
    : DEFAULT_AZURE_VOICE;
}

function normalizeOpenRouterModel(value) {
  const model = String(value || '').trim();
  return /^[a-z0-9][a-z0-9._-]{0,79}\/[a-z0-9][a-z0-9._-]{1,149}(?::[a-z0-9._-]+)?$/i.test(model)
    ? model
    : DEFAULT_OPENROUTER_MODEL;
}

function normalizeOpenRouterVoice(value, model = DEFAULT_OPENROUTER_MODEL) {
  const voice = String(value || '').trim();
  return /^[a-z0-9][a-z0-9._:-]{0,199}$/i.test(voice) ? voice : getDefaultOpenRouterVoice(model);
}

function normalizeSecretName(value) {
  const name = String(value || '').trim();
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) ? name : '';
}

function normalizeChunkLimits(value) {
  const limits = String(value || '')
    .split(',')
    .map((item) => Math.floor(Number(item.trim())))
    .filter((item) => Number.isFinite(item) && item > 0);
  return (limits.length ? limits : ONLINE_CHUNK_LIMITS).join(',');
}

function normalizeSettings(value) {
  const source = value && typeof value === 'object' ? value : {};
  const openRouterModel = normalizeOpenRouterModel(source.openRouterModel);
  return {
    ...normalizeMiniSettings(source),
    ocrEnabled: source.ocrEnabled === true,
    readingContextMenu: source.readingContextMenu !== false,
    persistentAudioCache: source.persistentAudioCache === true,
    backgroundAudio: source.backgroundAudio === true,
    readingFloatingToolbar: source.readingFloatingToolbar === true,
    floatingPauseButton: source.floatingPauseButton === true,
    proseBrackets:require('@laginae/note-reader-core/prose').proseMode(source.proseBrackets),
    strictSpeechRoutes: source.strictSpeechRoutes===true,
    ...require('./cat-button').petSettings(source),
    floatingButtonStyle: require('./cat-button').floatingStyle(source.floatingButtonStyle),
    floatingStopButton: source.floatingStopButton !== false,
    floatingSeekButtons: source.floatingSeekButtons === true,
    floatingSpeedButtons: source.floatingSpeedButtons === true,
    floatingRightClickVolume: source.floatingRightClickVolume === true,
    ...Object.fromEntries(['floatingExtra1','floatingExtra2','floatingExtra3'].map(key=>[key,
      ['prev','next','locate','skip','exit','practice','replay'].includes(source[key]) ? source[key] : ''])),
    practicePreset: /^(?:2|3|5|loop|off):(?:0|1|2|3|match)$/.test(source.practicePreset) ? source.practicePreset : '',
    readingFloatingAction: source.readingFloatingAction === 'from-selection' ? 'from-selection' : 'selection',
    settingsLanguage: source.settingsLanguage === 'chinese' ? 'chinese' : 'english',
    speechEngine: normalizeSpeechEngine(source.speechEngine),
    systemVoiceUri: String(source.systemVoiceUri || '').trim().slice(0, 500),
    azureConsent: source.azureConsent === true,
    azureCloud: source.azureCloud === 'china' ? 'china' : 'public',
    azureRegion: normalizeAzureRegion(source.azureRegion) || DEFAULT_SETTINGS.azureRegion,
    azureVoice: normalizeAzureVoice(source.azureVoice),
    azureSecretName: normalizeSecretName(source.azureSecretName),
    openRouterConsent: source.openRouterConsent === true,
    openRouterContext: source.openRouterContext === true,
    speechTermsEnabled: source.speechTermsEnabled === true,
    speechTerms: normalizedTerms(source.speechTerms),
    openRouterModel,
    openRouterVoice: normalizeOpenRouterVoice(source.openRouterVoice, openRouterModel),
    openRouterSecretName: normalizeSecretName(source.openRouterSecretName),
    remoteConsent: source.remoteConsent === true,
    remoteEndpoint: String(source.remoteEndpoint || '').trim().slice(0, 2048),
    remoteVoice: String(source.remoteVoice || '').trim().slice(0, 200),
    remoteSecretName: normalizeSecretName(source.remoteSecretName),
    mimoConsent: source.mimoConsent === true,
    mimoSecretName: normalizeSecretName(source.mimoSecretName),
    mimoVoice: MIMO_VOICES.includes(source.mimoVoice) ? source.mimoVoice : DEFAULT_SETTINGS.mimoVoice,
    byokProfile: normalizeByokProfile(source.byokProfile),
    volume: Number.isFinite(Number(source.volume)) && source.volume != null ? Math.max(0, Math.min(1, Number(source.volume))) : 1,
    rapidStart: source.rapidStart === true,
    resumeRewindSeconds: [1,2].includes(source.resumeRewindSeconds) ? source.resumeRewindSeconds : 0,
    naturalPauses: source.naturalPauses === true,
    volumeLeveling: source.volumeLeveling === true,
    onlinePrefetch: source.onlinePrefetch === true,
    ...storedReadingPreferences(source),
    academicSkipNotice: source.academicSkipNotice !== false,
    pdfSkipHeaders: source.pdfSkipHeaders !== false,
    pdfFootnoteMode: ['inline', 'footnotes'].includes(source.pdfFootnoteMode) ? source.pdfFootnoteMode : 'body',
    speed: normalizeSpeed(source.speed),
    chunkLimits: normalizeChunkLimits(source.chunkLimits),
    stripMarkdown: source.stripMarkdown !== false,
    mathReadingLanguage: ['english', 'chinese', 'skip'].includes(source.mathReadingLanguage)
      ? source.mathReadingLanguage
      : DEFAULT_SETTINGS.mathReadingLanguage,
    rememberReadingPosition: source.rememberReadingPosition === true,
    readingHighlight: source.readingHighlight !== false,
    highlightDetail: ['sentence','word','dual'].includes(source.highlightDetail) ? source.highlightDetail : 'segment',
    readingFollow: source.readingFollow === true,
    readingPositions: source.readingPositions && typeof source.readingPositions === 'object'
      ? source.readingPositions
      : {},
  };
}

function buildAzureEndpoint(settings = {}) {
  const region = normalizeAzureRegion(settings.azureRegion);
  if (!region) {
    throw new Error('Set a valid Azure Speech region.');
  }
  const domain = settings.azureCloud === 'china'
    ? 'tts.speech.azure.cn'
    : 'tts.speech.microsoft.com';
  return `https://${region}.${domain}/cognitiveservices/v1`;
}

const { escapeXml } = require('@laginae/note-reader-core/speech-safety');

function buildAzureSsml(text, settings = {}) {
  const voice = normalizeAzureVoice(settings.azureVoice);
  const locale = voice.split('-').slice(0, 2).join('-');
  const speed = 1;
  const rate = `${Math.round((speed - 1) * 100)}%`;
  return `<speak version="1.0" xml:lang="${locale}"><voice name="${escapeXml(voice)}"><prosody rate="${rate}">${escapeXml(text)}</prosody></voice></speak>`;
}

function buildOpenRouterRequestBody(text, settings = {}, context = {}) {
  const model = normalizeOpenRouterModel(settings.openRouterModel);
  return {
    model,
    input: String(text || ''),
    voice: normalizeOpenRouterVoice(settings.openRouterVoice, model),
    response_format: 'mp3',
    speed: 1,
    provider: {
      ...routerCatalog.routerPolicy(model,settings.strictSpeechRoutes),
      ...contextOptions(settings, context),
    },
  };
}

function requireHttpsEndpoint(value) {
  const endpoint = String(value || '').trim();
  let parsed;
  try {
    parsed = new URL(endpoint);
  } catch (_error) {
    throw new Error('Set a valid HTTPS remote CosyVoice endpoint.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Remote CosyVoice must use HTTPS.');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash || /[\s\\]/.test(endpoint)) {
    throw new Error('Remote CosyVoice endpoint must not contain credentials, query parameters or fragments.');
  }
  return parsed.toString();
}

function getOpenRouterVoices(model) {
  const id=normalizeOpenRouterModel(model);
  const voices=[...(OPENROUTER_VOICES[id] || [])];
  for(const voice of routerCatalog.currentCatalog()?.get(id)?.voices || []) {
    if(!voices.some(row=>row[0]===voice)) voices.push([voice,voice,voice]);
  }
  return voices;
}

function getDefaultOpenRouterVoice(model) {
  const normalizedModel = normalizeOpenRouterModel(model);
  return OPENROUTER_DEFAULT_VOICES[normalizedModel] || routerCatalog.currentCatalog()?.get(normalizedModel)?.voices[0] || DEFAULT_OPENROUTER_VOICE;
}

module.exports = {
  MIMO_ENDPOINT,
  MIMO_VOICES,
  DEFAULT_AZURE_VOICE,
  DEFAULT_OPENROUTER_MODEL,
  DEFAULT_OPENROUTER_VOICE,
  DEFAULT_SETTINGS,
  MICROSOFT_VOICES,
  ONLINE_CHUNK_LIMITS,
  OPENROUTER_ENDPOINT,
  OPENROUTER_DEFAULT_VOICES,
  OPENROUTER_MODELS,
  OPENROUTER_VOICES,
  buildAzureEndpoint,
  buildAzureSsml,
  buildOpenRouterRequestBody,
  escapeXml,
  getDefaultOpenRouterVoice,
  getOpenRouterVoices,
  normalizeAzureRegion,
  normalizeAzureVoice,
  normalizeChunkLimits,
  normalizeOpenRouterModel,
  normalizeOpenRouterVoice,
  normalizeSecretName,
  normalizeSettings,
  normalizeSpeechEngine,
  normalizeSpeed,
  requireHttpsEndpoint,
};
