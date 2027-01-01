'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { createPlaybackQueueState } = require('@laginae/note-reader-core');
const { Practice } = require('@laginae/note-reader-core/practice');
const { normalizeSettings } = require('../src/config');
const { DeviceAudioCache, audioCacheKey } = require('../src/device-audio-cache');
const { wave } = require('./audio-fixtures.cjs');

const load = Module._load;
const notices = [];
let Player;
try {
  Module._load = function (name, ...args) {
    if (name === 'obsidian') return { Plugin: class {}, Modal: class {}, ItemView: class {}, PluginSettingTab: class {},
      Notice: class { constructor(text) { notices.push(text); } } };
    if (name === './speech-services') return {
      onlineConfiguration: settings => JSON.stringify([settings.mimoVoice, settings.mimoConsent]),
      synthesizeOnlineChunk: (text, settings, app) => app.generate(text),
    };
    return load.call(this, name, ...args);
  };
  Player = require('../src/main').default;
} finally { Module._load = load; }

const wav = () => ({ arrayBuffer: wave().buffer, mimeType: 'audio/wav' });
function fixture(t, chunks = ['First example.']) {
  const rows = new Map(), reads = [], sent = [], times = [];
  const player = new Player();
  Object.assign(player, {
    sessionId: 1, runId: 1, queue: createPlaybackQueueState(chunks), renderViews() {},
    settings: normalizeSettings({ speechEngine: 'mimo', mimoConsent: true, persistentAudioCache: true,
      onlinePrefetch: true, speed: 1.5, speechTermsEnabled: true, speechTerms: 'ABC = example\nXYZ = example' }),
    app: { generate(text) { sent.push(text); return wav(); } },
    deviceAudioCache: new DeviceAudioCache({
      get(key) { reads.push(key); return rows.get(key); },
      put(key, value) { rows.set(key, value); },
      delete(key) { rows.delete(key); },
    }, () => true),
  });
  const previous = globalThis.Audio;
  globalThis.Audio = class {
    constructor() { this.currentTime = 0; this.duration = 12; this.readyState = 1; }
    play() {
      times.push(this.currentTime);
      this.onplaying?.();
      setImmediate(() => { this.currentTime = this.duration; this.onended?.(); });
      return Promise.resolve();
    }
    pause() {}
    load() {}
    removeAttribute() {}
  };
  t.after(() => { if (previous) globalThis.Audio = previous; else delete globalThis.Audio; });
  const keyFor = part => audioCacheKey(part.text, { ...player.cacheSpeechSettings(), speed: 1 }, part.context, part.source);
  return { player, rows, reads, sent, times, keyFor };
}

test('foreground, lookahead and exact resume distinguish original phrases with identical speech', async t => {
  const { player, rows, reads, sent, times, keyFor } = fixture(t, ['ABC.', 'XYZ.']);
  const [first, next] = [player.onlinePlan(0)[0], player.onlinePlan(1)[0]];
  assert.equal(first.text, next.text);
  assert.deepEqual([first.source, next.source], ['ABC.', 'XYZ.']);
  const a = await keyFor(first), b = await keyFor(next);
  assert.notEqual(a, b);
  const audioId = 'a'.repeat(32);
  rows.set(a, { ...wav(), audioId });
  rows.set(b, { ...wav(), audioId: 'b'.repeat(32) });
  assert.equal(await player.playOnlineParts(first.source, 1, 1), 'ended');
  assert.ok(player.preparationPool.state(next.key));
  await player.prepareOnlineAudio(next, 1);
  assert.deepEqual(reads.sort(), [a, b].sort());
  player.resetPreparation();
  player.settings.onlinePrefetch = false;
  player.resumeCheckpoint = { partIndex: 0, audioId, audioTime: 3 };
  assert.equal(await player.playOnlineParts(first.source, 1, 1), 'ended');
  assert.equal(reads.at(-1), a);
  assert.deepEqual(times, [0, 3]);
  assert.deepEqual(sent, []);
});

test('corrupt checkpoint restarts at zero, replaces once and reuses the result for practice', async t => {
  const { player, rows, sent, times, keyFor } = fixture(t);
  player.practice = new Practice({ mode: '3', gap: 0 });
  const part = player.onlinePlan(0)[0], key = await keyFor(part);
  const audioId = 'a'.repeat(32);
  rows.set(key, { ...wav(), audioId, arrayBuffer: wave().buffer.slice(0, -1) });
  player.resumeCheckpoint = { partIndex: 0, audioId, audioTime: 3 };
  assert.equal(await player.playOnlineParts(part.source, 1, 1), 'ended');
  assert.deepEqual(times, [0, 0, 0]);
  assert.deepEqual(sent, [part.text]);
  assert.notEqual(rows.get(key).audioId, audioId);
  player.preparationPool.clear();
  rows.clear();
  await assert.rejects(player.prepareOnlineAudio(part, 1), /without resynthesizing|未重复合成/);
  assert.equal(sent.length, 1);
});

test('read-only player volume gives a single fade warning without overwriting preferences', async t => {
  const { player, times } = fixture(t);
  notices.length = 0;
  Object.defineProperty(globalThis.Audio.prototype, 'volume', { get: () => 1, set() {} });
  Object.assign(player.settings, { settingsLanguage: 'chinese', volume: 0.4, volumeLeveling: true });
  const part = player.onlinePlan(0)[0];
  for (let i = 0; i < 2; i++) assert.equal(await player.playOnlineParts(part.source, 1, 1), 'ended');
  assert.deepEqual(times, [0, 0]);
  assert.equal(notices.length, 1);
  assert.match(notices[0], /设备按键.*定时渐弱.*按时停止/);
  assert.equal(player.settings.volume, 0.4);
  assert.equal(player.settings.volumeLeveling, true);
});

test('playback decode failures evict only the failed audio and never auto-resend', async t => {
  for (const cached of [true, false]) await t.test(cached ? 'cached' : 'generated', async t => {
    const { player, rows, sent, keyFor } = fixture(t);
    const part = player.onlinePlan(0)[0], key = await keyFor(part);
    if (cached) rows.set(key, { ...wav(), audioId: 'a'.repeat(32) });
    globalThis.Audio.prototype.play = function () {
      if (cached) { this.error = { code: 3 }; this.onerror(); }
      else return Promise.reject(Object.assign(new Error('bad payload'), { name: 'NotSupportedError' }));
    };
    await assert.rejects(player.playOnlineParts(part.source, 1, 1), /could not be played/);
    await player.deviceAudioCache.tail;
    assert.equal(rows.has(key), false);
    assert.equal(player.preparationPool.state(part.key), undefined);
    assert.equal(player.preparationPool.bytes, 0);
    assert.equal(sent.length, cached ? 0 : 1);
  });
});

test('failed practice prefetch is not purchased again by the foreground', async t => {
  const { player, sent } = fixture(t);
  player.practice = new Practice({ mode: '2', gap: 0 });
  const part = player.onlinePlan(0)[0];
  player.app.generate = text => { sent.push(text); throw new Error('incomplete response'); };
  await assert.rejects(player.prepareOnlineAudio(part, 1, true), /incomplete response/);
  await assert.rejects(player.prepareOnlineAudio(part, 1), /without resynthesizing|未重复合成/);
  assert.deepEqual(sent, [part.text]);
});

test('untimed cached OpenRouter clip never re-bills in word/sentence mode and warns once per session in EN and ZH', async t => {
  for (const [settingsLanguage, expected] of [
    ['english', /cached device audio without word\/sentence timestamps/i],
    ['chinese', /本机缓存音频.*逐词\/逐句时间戳/],
  ]) {
    const { player, rows, sent, keyFor } = fixture(t, ['First sentence.', 'Second sentence.']);
    notices.length = 0;
    Object.assign(player.settings, {
      settingsLanguage,
      speechEngine: 'openrouter',
      openRouterConsent: true,
      openRouterModel: 'hexgrad/kokoro-82m',
      openRouterVoice: 'bf_emma',
      readingHighlight: true,
      highlightDetail: 'sentence',
      speechTermsEnabled: false,
      onlinePrefetch: false,
    });
    player.readingHighlights = { session: { kind: 'markdown' } };
    const part0 = player.onlinePlan(0)[0], part1 = player.onlinePlan(1)[0];
    rows.set(await keyFor(part0), { ...wav(), audioId: 'c'.repeat(32) });
    rows.set(await keyFor(part1), { ...wav(), audioId: 'd'.repeat(32) });

    assert.equal(await player.playOnlineParts(part0.source, 1, 1), 'ended');
    player.queue.currentIndex = 1;
    assert.equal(await player.playOnlineParts(part1.source, 1, 1), 'ended');
    assert.deepEqual(sent, []);
    assert.equal(notices.length, 1);
    assert.match(notices[0], expected);

    // Unsupported model (no routerGranularity) does not emit a false timestamp notice on a new session.
    player.sessionId = 2;
    player.settings.openRouterModel = 'google/gemini-3.1-flash-tts-preview';
    player.settings.openRouterVoice = 'Sulafat';
    player.onlinePlans.clear();
    player.queue.currentIndex = 0;
    const unsupportedPart = player.onlinePlan(0)[0];
    rows.set(await keyFor(unsupportedPart), { ...wav(), audioId: 'e'.repeat(32) });
    assert.equal(await player.playOnlineParts(unsupportedPart.source, 2, 1), 'ended');
    assert.equal(notices.length, 1);
    assert.deepEqual(sent, []);
  }
});
