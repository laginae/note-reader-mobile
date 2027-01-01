'use strict';
const { numericCues } = require('@laginae/note-reader-core/speech-timing');
const { wordIndex, wantsWords } = require('@laginae/note-reader-core/word-sync');

function onlineWords(plugin,audio,prepared,item,index,part,sessionId,runId) {
  const words=numericCues(prepared.wordCues), sentences=numericCues(prepared.sentenceCues);
  const parts=plugin.onlinePlans?.get(index);
  if (!sentences.length || !parts?.[part]) return null;
  let offset=0;
  for (let i=0;i<=part;i++) {
    offset=item.text.indexOf(parts[i].source,offset);
    if (offset<0) return null;
    if (i<part) offset+=parts[i].source.length;
  }
  const length=parts[part].source.length;
  if ((words.length && words.at(-1).end>length) || sentences.at(-1).end>length) return null;
  const shift=c=>({start:c.start+offset,end:c.end+offset});
  let timer, disposed=false;
  function stop(){clearTimeout(timer);timer=null;}
  function schedule(now,target,retries) {
    const delay=retries>0 ? 25 : Math.max(16,Math.ceil((target-now)*1000/(audio.playbackRate||1)));
    timer=setTimeout(()=>{
      if (disposed || plugin.activeAudio!==audio || plugin.sessionId!==sessionId || plugin.runId!==runId ||
          audio.paused || audio.ended || plugin.pauseRequested) return;
      if (audio.currentTime!==now) tick(0);
      else if (retries<4) schedule(now,target,retries+1);
    },delay);
  }
  function tick(retries=0){
    stop();
    if (disposed || plugin.activeAudio!==audio || plugin.sessionId!==sessionId || plugin.runId!==runId ||
        plugin.queue.currentIndex!==index || plugin.playingPartIndex!==part || audio.seeking ||
        (typeof document!=='undefined' && document.hidden)) return;
    const detail=plugin.settings.highlightDetail;
    const sentenceOnly=detail==='sentence';
    const wordMode=wantsWords(detail);
    if (!plugin.settings.readingHighlight || (!sentenceOnly && !wordMode)) {
      plugin.readingHighlights?.endWord(false);
      return;
    }
    if (audio.practiceAudio?.holding) { plugin.readingHighlights?.endWord(true); return; }
    const now=audio.currentTime;
    const si=wordIndex(sentences,now), sentence=sentences[si];
    let target;
    if (sentenceOnly || !words.length) {
      if (sentence && now<sentence.until) {
        plugin.readingHighlights?.showBoundary({sentence:shift(sentence),word:null});
      } else plugin.readingHighlights?.endWord(false);
      target=sentence?.until>now?sentence.until:sentences[si+1]?.time;
    } else {
      const i=wordIndex(words,now), word=words[i];
      if (sentence && now<sentence.until && word && word.start>=sentence.start && word.end<=sentence.end) {
        plugin.readingHighlights?.showBoundary({sentence:shift(sentence),word:now<word.until?shift(word):null});
      } else plugin.readingHighlights?.endWord(false);
      target=word?.until>now?word.until:words[i+1]?.time;
    }
    if (audio.paused || audio.ended || plugin.pauseRequested) return;
    if (Number.isFinite(target)) schedule(now,target,retries);
  }
  return {tick:()=>tick(0),stop,dispose(){
    stop(); disposed=true;
    if (plugin.activeAudio===audio) plugin.readingHighlights?.endWord(false);
  }};
}
module.exports={onlineWords};
