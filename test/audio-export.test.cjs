'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const { synthesizeWav } = require('../src/audio-export');

class Decoder {
  sampleRate = 24000;
  async decodeAudioData(bytes) {
    return { sampleRate: this.sampleRate, length: 1, numberOfChannels: 1,
      getChannelData: () => Float32Array.of(new Uint8Array(bytes)[0] / 8) };
  }
  async close() {}
}

function modalFixture(t) {
  const source = require.resolve('../src/audio-export-ui');
  const local = createRequire(source);
  const sent = [], saved = [];
  const plugin = {
    sessionId: 3, settings: { speechEngine: 'azure', azureConsent: true },
    queue: { items: [{ text: 'Sample north.' }, { text: 'Sample south.' }, { text: 'Sample west.' }] },
    app: { vault: { getAbstractFileByPath: name => name.includes('/') ? null : { children: [] },
      createBinary: async (name, bytes) => saved.push({ name, bytes }) } },
    pauseReading() {},
  };
  const services = {};
  new Function('require', 'module', fs.readFileSync(local.resolve('./speech-services'), 'utf8'))(
    name => name === 'obsidian' ? {} : local(name), services);
  const speech = { ...services.exports, synthesizeOnlineChunk: async text => {
    sent.push(text);
    if (sent.length === 2) throw new Error('Simulated interruption');
    return { arrayBuffer: Uint8Array.of(sent.length).buffer };
  } };
  const loaded = {};
  new Function('require', 'module', fs.readFileSync(source, 'utf8'))(
    name => name === 'obsidian' ? { Modal: class {} } : name === './speech-services' ? speech : local(name), loaded);
  const previous = globalThis.AudioContext;
  globalThis.AudioContext = Decoder;
  const modal = new loaded.exports.AudioExportModal(plugin);
  Object.assign(modal, { status: {}, startButton: {}, nameInput: { value: 'Demo' },
    contentEl: { createEl: () => ({ addEventListener() {} }), empty() {} } });
  t.after(() => {
    modal.onClose();
    if (previous === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = previous;
  });
  return { modal, plugin, sent, saved };
}

test('mobile export requires a second confirmation and only requests the remainder', async t => {
  const { modal, sent, saved } = modalFixture(t);
  await modal.start();
  assert.equal(modal.resume.parts.length, 1);
  assert.match(modal.startButton.textContent, /Confirm and resume/);
  assert.equal(saved.length, 0);
  await modal.start();
  assert.deepEqual(sent, ['Sample north.', 'Sample south.', 'Sample south.', 'Sample west.']);
  assert.equal(saved.length, 1);
  assert.deepEqual([44, 46, 48].map(offset => new DataView(saved[0].bytes).getInt16(offset, true)), [4096, 12288, 16384]);
  assert.equal(modal.resume.parts, undefined);
  assert.equal(modal.startButton.disabled, true);
});

for (const [reason, change] of Object.entries({
  close: modal => modal.onClose(),
  expiry: modal => { modal.resume.expiresAt = 1; },
  queue: (_, plugin) => { plugin.queue.items[0].text = 'A different sample.'; },
  engine: (_, plugin) => { plugin.settings.speechEngine = 'mimo'; },
  consent: (_, plugin) => { plugin.settings.azureConsent = false; },
})) {
  test(`mobile resume discards held PCM on ${reason}`, async t => {
    const { modal, plugin, sent, saved } = modalFixture(t);
    await modal.start();
    assert.equal(modal.resume.parts.length, 1);
    change(modal, plugin);
    await modal.start();
    assert.equal(modal.resume.parts, undefined);
    assert.equal(sent.length, 2);
    assert.equal(saved.length, 0);
  });
}

test('mobile cancellation during final assembly clears PCM and closes decoder', async () => {
  const resume = {};
  let cancelled = false, closed = false;
  await assert.rejects(synthesizeWav(['A'], {
    decoder: { decodeAudioData: async () => ({ sampleRate: 24000, length: 600000, numberOfChannels: 1,
      getChannelData: () => new Float32Array(600000) }), close: () => { closed = true; } },
    synthesize: async () => ({ arrayBuffer: new ArrayBuffer(1) }),
    progress: (done, total) => { if (done === total) setTimeout(() => { cancelled = true; }, 0); },
    cancelled: () => cancelled, resume,
  }), /cancelled/);
  assert.equal(closed, true);
  assert.equal(resume.parts, undefined);
});
