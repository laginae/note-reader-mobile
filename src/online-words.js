'use strict';
const { numericCues } = require('@laginae/note-reader-core/speech-timing');
const { wordIndex, wantsWords } = require('@laginae/note-reader-core/word-sync');

function onlineWords(plugin,audio,prepared,item,index,part,sessionId,runId) {
  const words=numericCues(prepared.wordCues), sentences=numericCues(prepared.sentenceCues);
  const parts=plugin.onlinePlans?.get(index);
  if (!words.length || !sentences.length || !parts?.[part]) return null;
  let offset=0;
  for (let i=0;i<=part;i++) {
    offset=item.text.indexOf(parts[i].source,offset);
    if (offset<0) return null;
    if (i<part) offset+=parts[i].source.length;
  }
  const length=parts[part].source.length;
  if (words.at(-1).end>length || sentences.at(-1).end>length) return null;
  const shift=c=>({start:c.start+offset,end:c.end+offset});
  let timer, disposed=false;
  function stop(){clearTimeout(timer);timer=null;}
  function tick(){
    stop();
    if (disposed || plugin.activeAudio!==audio || plugin.sessionId!==sessionId || plugin.runId!==runId ||
        plugin.queue.currentIndex!==index || plugin.playingPartIndex!==part || !plugin.settings.readingHighlight ||
        !wantsWords(plugin.settings.highlightDetail) || audio.seeking || (typeof document!=='undefined' && document.hidden)) return;
    if (audio.practiceAudio?.holding) { plugin.readingHighlights?.endWord(true); return; }
    const now=audio.currentTime, i=wordIndex(words,now);
    const sentence=sentences[wordIndex(sentences,now)], word=words[i];
    if (sentence && now<sentence.until && word && word.start>=sentence.start && word.end<=sentence.end) {
      plugin.readingHighlights?.showBoundary({sentence:shift(sentence),word:now<word.until?shift(word):null});
    } else plugin.readingHighlights?.endWord(false);
    if (audio.paused || audio.ended || plugin.pauseRequested) return;
    const target=word?.until>now?word.until:words[i+1]?.time;
    if (Number.isFinite(target)) timer=setTimeout(()=>{
      if (audio.currentTime!==now) tick();
    },Math.max(16,Math.ceil((target-now)*1000/(audio.playbackRate||1))));
  }
  return {tick,stop,dispose(){
    stop(); disposed=true;
    if (plugin.activeAudio===audio) plugin.readingHighlights?.endWord(false);
  }};
}
module.exports={onlineWords};
