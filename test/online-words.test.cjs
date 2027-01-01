'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {onlineWords}=require('../src/online-words');

test('online words follow split and repeated parts, gaps, speed and seek; stale callbacks are ignored',()=>{
  const audio={currentTime:.2,paused:true,playbackRate:1.75};
  let cue;
  const plugin={activeAudio:audio,sessionId:2,runId:3,queue:{currentIndex:0},playingPartIndex:1,
    settings:{readingHighlight:true,highlightDetail:'dual'},onlinePlans:new Map([[0,[{source:'Go.'},{source:'Go.'}]]]),
    readingHighlights:{showBoundary:value=>cue=value,endWord:hold=>cue=hold?'held':null}};
  const clock=onlineWords(plugin,audio,{wordCues:[{start:0,end:2,time:.1,until:.4}],
    sentenceCues:[{start:0,end:3,time:.1,until:1}]},{text:'Go. Go.'},0,1,2,3);
  clock.tick();assert.deepEqual(cue.word,{start:4,end:6});
  audio.currentTime=.6;clock.tick();assert.equal(cue.word,null);
  audio.practiceAudio={holding:true};clock.tick();assert.equal(cue,'held');
  audio.practiceAudio.holding=false;audio.currentTime=.1;clock.tick();assert.equal(cue.word.start,4);
  clock.dispose();clock.tick();assert.equal(cue,null);
});

test('online words support sentence mode, clear stale highlights on segment/off, and retry stagnant currentTime', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const audio = { currentTime: 0.1, paused: false, ended: false, playbackRate: 1 };
  const calls = [];
  const plugin = {
    activeAudio: audio, sessionId: 1, runId: 1, queue: { currentIndex: 0 }, playingPartIndex: 0,
    settings: { readingHighlight: true, highlightDetail: 'sentence' },
    onlinePlans: new Map([[0, [{ source: 'First. Second.' }]]]),
    readingHighlights: {
      showBoundary: value => calls.push(['show', value]),
      endWord: hold => calls.push(['end', hold]),
    },
  };
  const prepared = {
    wordCues: [
      { start: 0, end: 5, time: 0.05, until: 0.4 },
      { start: 7, end: 13, time: 0.6, until: 1.0 },
    ],
    sentenceCues: [
      { start: 0, end: 6, time: 0.05, until: 0.45 },
      { start: 7, end: 14, time: 0.6, until: 1.0 },
    ],
  };
  const clock = onlineWords(plugin, audio, prepared, { text: 'First. Second.' }, 0, 0, 1, 1);
  assert.ok(clock);
  clock.tick();
  assert.deepEqual(calls.at(-1), ['show', { sentence: { start: 0, end: 6 }, word: null }]);

  // Timer fires while audio.currentTime is still 0.1 -> bounded 25ms retry picks up subsequent movement.
  t.mock.timers.tick(350);
  assert.equal(calls.length, 1);
  audio.currentTime = 0.65;
  t.mock.timers.tick(25);
  assert.deepEqual(calls.at(-1), ['show', { sentence: { start: 7, end: 14 }, word: null }]);

  // Switching to segment or turning highlight off clears stale sentence highlight via endWord(false).
  plugin.settings.highlightDetail = 'segment';
  clock.tick();
  assert.deepEqual(calls.at(-1), ['end', false]);

  plugin.settings.highlightDetail = 'sentence';
  clock.tick();
  assert.deepEqual(calls.at(-1), ['show', { sentence: { start: 7, end: 14 }, word: null }]);

  plugin.settings.readingHighlight = false;
  clock.tick();
  assert.deepEqual(calls.at(-1), ['end', false]);

  // Bounded retry stops after cap if audio.currentTime never moves.
  plugin.settings.readingHighlight = true;
  audio.currentTime = 0.7;
  clock.tick();
  const countBefore = calls.length;
  t.mock.timers.tick(5000);
  assert.equal(calls.length, countBefore);
  clock.dispose();
});
