'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { createPlaybackQueueState } = require('@laginae/note-reader-core');
const { mobileSleepTimer, BackgroundAudioControls } = require('../src/background-audio');

function player(t) {
  const load = Module._load;
  const options = [];
  class Menu {
    addItem(cb) {
      const item = { setTitle(title) { this.title = title; return this; }, setChecked() { return this; },
        onClick(click) { this.click = click; } };
      cb(item);
      options.push(item);
    }
    showAtPosition() {}
  }
  t.mock.method(Module, '_load', function (name, ...rest) {
    if (name === 'obsidian') return { Plugin: class {}, ItemView: class {}, Modal: class {}, Menu,
      PluginSettingTab: class {}, MarkdownView: class {}, Notice: class {} };
    return load.call(this, name, ...rest);
  });
  const p = new (require('../src/main').default)();
  Object.assign(p, { sessionId: 1, runId: 1, resumeWaiters: [],
    settings: { speechEngine: 'mimo', onlinePrefetch: true, backgroundAudio: true },
    queue: createPlaybackQueueState(['A one.', 'B two.']), renderViews() {} });
  p.resetPreparation();
  p.sleepTimer = mobileSleepTimer(p);
  t.after(() => p.sleepTimer.cancel());
  p.sessionTimeline().markdownSource = { mappingValid: true, ranges: [{ start: 0, end: 5 }, { start: 5, end: 10 }],
    blocks: [{ kind: 'heading', start: 0 }, { kind: 'heading', start: 5 }] };
  return { p, options };
}

test('mobile player stops before scheduling or playing the next chapter', async t => {
  const { p } = player(t);
  const played = [], prefetched = [];
  p.prepareOnlineAudio = async part => { prefetched.push(part); };
  p.playOnlineChunk = async (text, session, run, ctx, key, prefetch) => {
    played.push(text);
    prefetch();
    return 'ended';
  };
  p.sleepTimer.start('chapter');
  await p.runFromCurrent();
  assert.deepEqual(played, ['A one.']);
  assert.deepEqual(prefetched, []);
  assert.equal(p.queue.status, 'idle');
  assert.equal(p.sleepTimer.status(true), '');
});

test('mobile timer menu cancels and cannot target a later session', t => {
  const { p, options } = player(t);
  const button = { getBoundingClientRect: () => ({ left: 0, bottom: 0 }) };
  p.sleepTimer.open(button, true);
  assert.deepEqual(options.map(item => item.title), ['15 分钟', '30 分钟', '60 分钟', '读完当前章节停']);
  options[1].click();
  assert.equal(p.sleepTimer.status(true), '定时 30:00');
  p.sleepTimer.open(button, true);
  options.at(-1).click();
  assert.equal(p.sleepTimer.status(true), '');
  p.sessionId++;
  options[0].click();
  assert.equal(p.sleepTimer.status(false), '');
});

test('mobile headset events do not control unrelated speech or a displaced session', t => {
  const { p } = player(t);
  const calls = [], handlers = {};
  const previous = global.window;
  global.window = { speechSynthesis: { pause: () => calls.push('pause'), resume: () => calls.push('resume'),
    cancel: () => calls.push('cancel') } };
  t.after(() => { global.window = previous; });
  const media = { setActionHandler(k, fn) { handlers[k] = fn; } };
  p.backgroundControls = new BackgroundAudioControls(p, media, class {});
  p.activeAudio = { pause() {}, currentTime: 0, duration: 10 };
  p.backgroundControls.update();
  handlers.pause();
  assert.equal(p.pauseRequested, true);
  p.activeAudio = null;
  handlers.play();
  assert.equal(p.pauseRequested, false);
  media.metadata = { title: 'Another player' };
  handlers.stop();
  p.backgroundControls.update();
  assert.equal(p.sessionId, 1);
  p.stopReading({ quiet: true });
  assert.equal(media.metadata.title, 'Another player');
  assert.deepEqual(calls, []);
});
