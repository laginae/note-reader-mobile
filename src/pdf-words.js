'use strict';

const { pdfRun, pdfRects, PdfInk } = require('@laginae/note-reader-core/pdf-words');
const compact = text => text.replace(/\s/g,'');

function viewportRect(viewport, rect) {
  if (!viewport || !rect || rect.length!==4) return null;
  let projected;
  if (typeof viewport.convertToViewportRectangle==='function') projected=viewport.convertToViewportRectangle(rect);
  else if (typeof viewport.convertToViewportPoint==='function') {
    const [x,y,u,v]=rect;
    projected=[...viewport.convertToViewportPoint(x,y),...viewport.convertToViewportPoint(u,v)];
  }
  return projected?.length===4 && projected.every(Number.isFinite) ? projected : null;
}

// Index only the mounted pages contributing to the current chunk. Validate
// both the PDF coordinates and literal content before using a character range.
function renderedRuns(viewer, targets, chunk) {
  const pages=new Map(), runs=[], expected=compact(chunk);
  for (const target of targets) {
    if (!target.literalLength || !Number.isInteger(target.start)) continue;
    const page=viewer?.getPageView?.(target.page-1);
    const projected=viewportRect(page?.viewport,target.rect);
    if (!page?.div?.isConnected || !projected) continue;
    const root=page.div;
    if (!pages.has(root)) {
      const bounds=root.getBoundingClientRect(), spans=[];
      if (!(bounds.width>0 && bounds.height>0)) continue;
      const sx=(page.viewport.width || bounds.width)/bounds.width;
      const sy=(page.viewport.height || bounds.height)/bounds.height;
      for (const node of root.querySelectorAll('.textLayer span')) {
        if (node.childNodes.length!==1 || !node.textContent.trim()) continue;
        const rect=node.getBoundingClientRect();
        if (!(rect.width>0 && rect.height>0)) continue;
        spans.push({node,x:(rect.left+rect.width/2-bounds.left)*sx,y:(rect.top+rect.height/2-bounds.top)*sy});
      }
      pages.set(root,spans);
    }
    const [x,y,x2,y2]=projected;
    const row=pages.get(root).filter(span=>span.x>=Math.min(x,x2)-1 && span.x<=Math.max(x,x2)+1
      && span.y>=Math.min(y,y2)-1 && span.y<=Math.max(y,y2)+1);
    const vertical=Math.abs(page.viewport.transform?.[1])>Math.abs(page.viewport.transform?.[0]);
    const axis=vertical?'y':'x', sign=(vertical?y2<y:x2<x)?-1:1;
    row.sort((a,b)=>sign*(a[axis]-b[axis]));
    const pieces=row.map(({node})=>compact(node.textContent));
    if (target.joined && pieces.at(-1)?.endsWith('-')) pieces[pieces.length-1]=pieces.at(-1).slice(0,-1);
    const line=pieces.join('');
    let start=target.start;
    const from=Math.max(start,0), end=Math.min(start+target.literalLength,expected.length);
    if (end<=from || line.length!==target.literalLength ||
        line.slice(from-start,end-start)!==expected.slice(from,end)) continue;
    for (const [i,entry] of row.entries()) {
      const extent= !vertical && row.length===1 && page.viewport.width>0 && entry.node.dir!=='rtl'
        ? {width:Math.abs(x2-x)*root.getBoundingClientRect().width/page.viewport.width} : null;
      const run=pdfRun(entry.node,root,start,pieces[i],null,target,extent);
      if (run) runs.push(run);
      start+=pieces[i].length;
    }
  }
  return runs;
}

class MobilePdfWords {
  constructor(viewer,targets,text) {
    this.text=text;
    this.viewer=viewer;
    this.targets=targets;
    this.retries=0;
    this.runs=renderedRuns(viewer,targets,text);
    this.sentence=new PdfInk('sentence');
    this.word=new PdfInk('word');
  }
  draw(cue,mode,overlays) {
    const word=mode!=='sentence' && cue?.word;
    const key=[mode,cue?.sentence?.start,word?.start,word?.end].join(':');
    if (key===this.key && this.retryTimer==null && this.word.marks.every(el=>el.isConnected) && this.sentence.marks.every(el=>el.isConnected)) return;
    clearTimeout(this.retryTimer);
    this.retryTimer=null;
    if (this.cueStart!==cue?.sentence?.start) {
      this.cueStart=cue?.sentence?.start;
      this.retries=0;
    }
    this.key=key;
    const precise=this.word.draw(word ? pdfRects(this.runs,this.text,word) : []);
    const sentence=cue && (mode!=='word'||!precise) && cue.sentence;
    if (this.active!==sentence?.start || (sentence && !this.sentence.marks.length) || !this.sentence.marks.every(el=>el.isConnected)) {
      this.active=sentence?.start;
      this.sentence.draw(sentence ? pdfRects(this.runs,this.text,sentence) : []);
    }
    const hide=!!(this.sentence.marks.length || mode==='word' && precise);
    for (const overlay of overlays) overlay.classList.toggle('cozycat-pdf-muted',hide);
    // The text layer may mount before its ranges have geometry. Retry even
    // when paused, but never poll an unmappable formula for the whole chunk.
    if (((sentence && !this.sentence.marks.length) || (word && !precise)) &&
        this.retries<3 && this.targets.some(target=>target.literalLength) && overlays.some(el=>el.isConnected)) {
      this.retryTimer=setTimeout(()=>{
        this.retryTimer=null;
        if (!overlays.some(el=>el.isConnected) || globalThis.document?.hidden) return;
        this.retries++;
        try {
          this.runs=renderedRuns(this.viewer,this.targets,this.text);
          this.key=undefined;
          this.draw(cue,mode,overlays);
        } catch {
          // The viewer can close or swap pages between scheduling and layout.
          this.clear();
          for (const overlay of overlays) overlay.classList.remove('cozycat-pdf-muted');
        }
      },[80,200,500][this.retries]);
    }
  }
  clear(){
    clearTimeout(this.retryTimer);
    this.retryTimer=null; this.retries=0;
    this.cueStart=this.active=this.key=undefined;
    this.sentence.clear(); this.word.clear();
  }
}
module.exports={MobilePdfWords,viewportRect};
