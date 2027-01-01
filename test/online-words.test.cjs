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
