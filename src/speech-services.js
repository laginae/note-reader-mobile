'use strict';

const { requestUrl } = require('obsidian');
const { routerGranularity, readTimedEnvelope, timedSpeech } = require('@laginae/note-reader-core/speech-timing');
const {
  OPENROUTER_ENDPOINT,
  MIMO_ENDPOINT,
  normalizeSettings,
  buildAzureEndpoint,
  buildAzureSsml,
  buildOpenRouterRequestBody,
  requireHttpsEndpoint,
} = require('./config');
const { MAX_AUDIO_BYTES, bytesOf, asAudio, decodeMimoAudio, decodeMinimaxAudio } = require('./audio-data');
const { buildByokRequest, hasByokConsent, byokConsentFingerprint, getByokConfigurationError } = require('./byok');
const { wavBytes } = require('./audio-export');
const REQUEST_TIMEOUT_MS = 90000;

// Custom destinations use fail-closed redirects. Never fall back to a transport
// that could forward credentials to another origin when CORS rejects a request.
async function guardedFetch(request, fetchFn = fetch) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  request.signal?.addEventListener('abort', abort, { once: true });
  if (request.signal?.aborted) controller.abort();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let reader;
  try {
    const response = await fetchFn(request.url, { method: 'POST', headers: request.headers, body: request.body,
      credentials: 'omit', redirect: 'error', cache: 'no-store', signal: controller.signal });
    if (!response.ok) return { status: response.status, headers: {}, arrayBuffer: new ArrayBuffer(0) };
    const zh = request.chinese === true;
    const declared = Number(response.headers.get('content-length'));
    if (declared > Math.min(MAX_AUDIO_BYTES, request.maximumBytes || MAX_AUDIO_BYTES)) throw new Error(zh ? '响应内容过大。' : 'Response too large.');
    if (!response.body?.getReader) throw new Error(zh ? '当前环境不支持受限流式响应。' : 'Bounded response streaming unavailable.');
    reader = response.body.getReader();
    const parts = []; let length = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      request.receiving?.();
      length += part.value.byteLength;
      if (length > Math.min(MAX_AUDIO_BYTES, request.maximumBytes || MAX_AUDIO_BYTES)) throw new Error(zh ? '响应内容过大。' : 'Response too large.');
      parts.push(part.value);
    }
    const bytes = new Uint8Array(length); let offset = 0;
    for (const part of parts) { bytes.set(part, offset); offset += part.byteLength; }
    return { status: response.status, headers: { 'content-type': response.headers.get('content-type') || '' }, arrayBuffer: bytes.buffer };
  } finally {
    clearTimeout(timer);
    request.signal?.removeEventListener('abort', abort);
    if (reader) { try { await reader.cancel(); } catch {} }
    controller.abort();
  }
}

async function postResponse(request, label, requestFn, zh = false) {
  let timer;
  let response;
  try {
    response = await Promise.race([
      requestFn({ ...request, method: 'POST', throw: false, ...(zh ? { chinese: true } : {}) }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), REQUEST_TIMEOUT_MS); }),
    ]);
  } catch {
    throw new Error(zh
      ? `${label}：请求失败或超时；请检查网络、HTTPS 地址和 CORS 支持，未自动重试。`
      : `${label}: request failed or timed out. Check network, HTTPS endpoint and CORS support. No automatic retry. / 请求失败或超时；请检查网络、HTTPS 地址和 CORS 支持，未自动重试。`);
  } finally { clearTimeout(timer); }
  if (!Number.isInteger(response?.status) || response.status < 200 || response.status >= 300) throw createHttpError(response?.status, label, zh);
  bytesOf(response.arrayBuffer);
  return response;
}

function readSecret(app, name, serviceLabel, zh = false) {
  const secretName = String(name || '').trim();
  if (!secretName) {
    throw new Error(zh ? `请为 ${serviceLabel} 选择或创建 Obsidian 秘密。` : `Select or create an Obsidian secret for ${serviceLabel}.`);
  }
  if (!app || !app.secretStorage || typeof app.secretStorage.getSecret !== 'function') {
    throw new Error(zh ? 'Obsidian SecretStorage 不可用，请更新 Obsidian 后重试。' : 'Obsidian SecretStorage is unavailable. Update Obsidian and try again.');
  }
  let value;
  try {
    value = app.secretStorage.getSecret(secretName);
  } catch (_error) {
    throw new Error(zh ? `无法读取 ${serviceLabel} 的秘密。` : `Could not read the ${serviceLabel} secret.`);
  }
  const secret = String(value || '').replace(/^\uFEFF/, '').trim();
  if (!secret || /[\r\n]/.test(secret)) {
    throw new Error(zh ? `${serviceLabel} 的秘密必须且只能包含一行非空内容。` : `${serviceLabel} secret must contain exactly one non-empty line.`);
  }
  return secret;
}

function createHttpError(status, serviceLabel, zh = false) {
  const code = Math.floor(Number(status) || 0);
  if (code === 401) {
    return new Error(zh ? `${serviceLabel} 拒绝了凭据（HTTP 401），请检查所选秘密。` : `${serviceLabel} rejected the credential (HTTP 401). Check the selected secret.`);
  }
  if (code === 402) {
    return new Error(zh ? `${serviceLabel} 报告余额或额度不足（HTTP 402），已停止发送后续分段。` : `${serviceLabel} reported insufficient balance or quota (HTTP 402). No further chunks were sent.`);
  }
  if (code === 403) {
    return new Error(zh ? `${serviceLabel} 拒绝了当前模型、音色、区域或隐私路由（HTTP 403）。` : `${serviceLabel} denied this model, voice, region, or privacy route (HTTP 403).`);
  }
  if (code === 429) {
    return new Error(zh ? `${serviceLabel} 达到速率或额度限制（HTTP 429），请稍后再试或检查账号限额。` : `${serviceLabel} rate or quota limit was reached (HTTP 429). Wait or check the account limit.`);
  }
  if (code >= 500) {
    return new Error(zh ? `${serviceLabel} 暂时不可用（HTTP ${code}），当前分段未播放。` : `${serviceLabel} is temporarily unavailable (HTTP ${code}). This chunk was not played.`);
  }
  return new Error(zh ? `${serviceLabel} 返回 HTTP ${code || '错误'}。` : `${serviceLabel} returned HTTP ${code || 'error'}.`);
}

async function postForAudio(request, serviceLabel, requestFn = requestUrl, zh = false) {
  const response = await postResponse(request, serviceLabel, requestFn, zh);
  const bytes = bytesOf(response.arrayBuffer);
  const wav = bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF';
  return asAudio(bytes, wav);
}

async function synthesizeAzure(text, settings, app, requestFn) {
  const zh = settings.settingsLanguage === 'chinese';
  if (settings.azureConsent !== true) {
    throw new Error(zh ? '发送文本前，请先在设置中允许 Azure 在线处理。' : 'Enable Azure online processing in settings before sending text.');
  }
  const key = readSecret(app, settings.azureSecretName, 'Azure Speech', zh);
  return postForAudio({
    url: buildAzureEndpoint(settings),
    headers: {
      'Content-Type': 'application/ssml+xml',
      'Ocp-Apim-Subscription-Key': key,
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
    },
    body: buildAzureSsml(text, settings),
  }, 'Azure Speech', requestFn, zh);
}

async function synthesizeOpenRouter(text, settings, app, requestFn, context = {}) {
  const zh = settings.settingsLanguage === 'chinese';
  if (settings.openRouterConsent !== true) {
    throw new Error(zh ? '发送文本前，请先在设置中允许 OpenRouter 在线处理。' : 'Enable OpenRouter online processing in settings before sending text.');
  }
  if (settings.strictSpeechRoutes && !require('@laginae/note-reader-core/speech-catalog').currentCatalog()) {
    await require('./catalog-client').renewStrictCatalog();
    context.assertCurrent?.();
  }
  const key = readSecret(app, settings.openRouterSecretName, 'OpenRouter API', zh);
  const body = buildOpenRouterRequestBody(text, settings, context);
  const granularity = context.wordSync ? routerGranularity(body.model,text) : null;
  if (granularity) body.timestamp_granularities=[granularity];
  const request = {
    url: OPENROUTER_ENDPOINT,
    headers: {
      Accept: granularity ? 'application/json' : 'audio/mpeg',
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://github.com/laginae/note-reader-mobile',
      'X-Title': 'CozyCat Read Aloud Mobile',
    },
    body: JSON.stringify(body),
  };
  if (!granularity) return postForAudio(request,'OpenRouter TTS',requestFn,zh);
  const response=await postResponse(request,'OpenRouter TTS',requestFn || requestUrl,zh);
  context.assertCurrent?.();
  if (/^audio\/mpeg(?:;|$)/i.test(response.headers?.['content-type'] || response.headers?.['Content-Type'] || ''))
    return asAudio(response.arrayBuffer);
  const {audioBytes,events}=readTimedEnvelope(response.arrayBuffer,granularity,b64=>{
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(b64);
    const binary=atob(b64), bytes=new Uint8Array(binary.length);
    for(let i=0;i<bytes.length;i++) bytes[i]=binary.charCodeAt(i);
    return bytes;
  });
  const info={};
  const audio=asAudio(audioBytes,false,info);
  return {...audio,...timedSpeech(context.wordSource || text,text,events,info.duration)};
}

async function synthesizeRemoteCosyVoice(text, settings, app, requestFn = guardedFetch) {
  const zh = settings.settingsLanguage === 'chinese';
  if (settings.remoteConsent !== true) {
    throw new Error(zh ? '发送文本前，请先在设置中允许远程 CosyVoice 处理。' : 'Enable remote CosyVoice processing in settings before sending text.');
  }
  const endpoint = requireHttpsEndpoint(settings.remoteEndpoint);
  const headers = {
    Accept: 'audio/mpeg, audio/wav',
    'Content-Type': 'application/json',
  };
  if (settings.remoteSecretName) {
    headers.Authorization = `Bearer ${readSecret(app, settings.remoteSecretName, zh ? '远程 CosyVoice' : 'remote CosyVoice', zh)}`;
  }
  return postForAudio({
    url: endpoint,
    headers,
    body: JSON.stringify({
      input: String(text || ''),
      response_format: 'mp3',
      speed: 1,
      voice: String(settings.remoteVoice || '').trim(),
    }),
  }, zh ? '远程 CosyVoice' : 'Remote CosyVoice', requestFn, zh);
}

async function synthesizeMimo(text, settings, app, requestFn = requestUrl) {
  const zh = settings.settingsLanguage === 'chinese';
  if (!settings.mimoConsent) throw new Error(zh ? '请先允许 MiMo 在线处理。' : 'Enable MiMo online processing before sending text. / 请先允许 MiMo 在线处理。');
  if (!text.trim() || text.length > 200) throw new Error(zh ? 'MiMo 分段须为 1 至 200 字符。' : 'MiMo chunks must contain 1 to 200 characters. / MiMo 分段须为 1 至 200 字符。');
  const key = readSecret(app, settings.mimoSecretName, 'MiMo', zh);
  const response = await postResponse({ url: MIMO_ENDPOINT, headers: { 'Content-Type': 'application/json', 'api-key': key },
    body: JSON.stringify({ model: 'mimo-v2.5-tts', messages: [
      { role: 'user', content: 'Read the supplied text exactly once, in order, at normal speed. Never restart a sentence after a formula. Stop at the end. Do not summarize or add words.' },
      { role: 'assistant', content: text },
    ], audio: { format: 'wav', voice: settings.mimoVoice }, stream: false }) }, 'MiMo', requestFn, zh);
  return decodeMimoAudio(response.arrayBuffer);
}

async function synthesizeByok(text, settings, app, requestFn = guardedFetch, context = {}) {
  const zh = settings.settingsLanguage === 'chinese';
  const profile = settings.byokProfile;
  const error = getByokConfigurationError(profile);
  if (error) throw new Error(error);
  const key = readSecret(app, profile?.secretName, 'BYOK', zh);
  if (profile.provider === 'openai-realtime') {
    const { synthesizeRealtimePcm, realtimeError } = require('./openai-realtime');
    const pcm = await synthesizeRealtimePcm({ profile, text, apiKey: key, assertAuthorized: context.assertCurrent,
      requestJson: async (request, signal) => {
        const response = await postResponse({ ...request, signal, maximumBytes: 65536 }, 'OpenAI Realtime', requestFn, zh);
        if (!/^application\/json(?:;|$)/i.test(response.headers?.['content-type'] || '')) throw realtimeError('credential');
        try { return JSON.parse(new TextDecoder().decode(response.arrayBuffer)); }
        catch { throw realtimeError('credential'); }
      } });
    return asAudio(wavBytes([pcm], 24000), true);
  }
  const request = buildByokRequest(profile, text, key);
  const response = await postResponse(request, 'BYOK', requestFn, zh);
  return profile.provider === 'minimax' ? decodeMinimaxAudio(response.arrayBuffer) : asAudio(response.arrayBuffer);
}

function onlineConfiguration(settings) {
  const s = normalizeSettings(settings);
  const engine = s.speechEngine;
  if (engine === 'byok') return JSON.stringify([engine, byokConsentFingerprint(s.byokProfile), hasByokConsent(s.byokProfile)]);
  const prefix = engine === 'remote-cosyvoice' ? 'remote' : engine === 'openrouter' ? 'openRouter' : engine;
  return JSON.stringify([engine, engine==='openrouter' && s.strictSpeechRoutes, Object.keys(s).filter(key => key.startsWith(prefix)).sort().map(key => [key, s[key]])]);
}

async function synthesizeOnlineChunk(text, settings, app, requestFn, getCurrentSettings = () => settings, context = {}) {
  const snapshot = normalizeSettings(settings);
  const zh = snapshot.settingsLanguage === 'chinese';
  const signature = onlineConfiguration(snapshot);
  const assertCurrent = () => {
    if (typeof context.isCurrent === 'function' && !context.isCurrent()) throw new Error(zh ? '已停止朗读。' : 'Reading stopped.');
    if (signature !== onlineConfiguration(getCurrentSettings())) throw new Error(zh ? '语音配置或授权已更改，已停止播放。' : 'Speech configuration or consent changed; playback stopped. / 语音配置或授权已更改，已停止播放。');
  };
  assertCurrent();
  if (typeof text !== 'string' || !text.trim() || text.length > (snapshot.speechEngine === 'mimo' ? 200 : 800)) throw new Error(zh ? '文本超出当前引擎分段上限。' : 'Text exceeds this engine\'s chunk limit. / 文本超出当前引擎分段上限。');
  const engines = { azure: synthesizeAzure, openrouter: synthesizeOpenRouter, mimo: synthesizeMimo, byok: synthesizeByok, 'remote-cosyvoice': synthesizeRemoteCosyVoice };
  if (!Object.hasOwn(engines, snapshot.speechEngine)) throw new Error(zh ? '所选引擎不使用在线音频接口。' : 'The selected engine does not use an online audio endpoint.');
  if (!requestFn && context.receiving && ['byok','remote-cosyvoice'].includes(snapshot.speechEngine))
    requestFn=request=>guardedFetch({...request,receiving:context.receiving});
  const audio = await engines[snapshot.speechEngine](text, snapshot, app, requestFn, { ...context, assertCurrent });
  assertCurrent();
  return audio;
}

module.exports = {
  MAX_AUDIO_BYTES,
  guardedFetch,
  onlineConfiguration,
  synthesizeMimo,
  synthesizeByok,
  createHttpError,
  postForAudio,
  readSecret,
  synthesizeAzure,
  synthesizeOnlineChunk,
  synthesizeOpenRouter,
  synthesizeRemoteCosyVoice,
};
