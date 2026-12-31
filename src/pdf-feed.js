'use strict';

const {createIncrementalSpeechChunker} = require('./sentence-chunker');
const {compact, mapSpeechBlocks, pdfHighlightBlocks} = require('./highlight-source');
const {reducePlaybackQueueState} = require('@laginae/note-reader-core');

// One producer per read, independent of seek/run IDs. Slow consumers exert
// backpressure; neither the PDF reader nor the player polls a paused session.
class PdfFeed {
  constructor(plugin, file, context) {
    this.plugin = plugin;
    this.file = file;
    this.mtime = file.stat?.mtime;
    this.context = context;
    this.owner = plugin.sessionId;
    this.pendingBlocks = [];
    this.waiters = new Set();
    this.chunker = createIncrementalSpeechChunker(plugin.getChunkLimits(),{detailed:true,streaming:true});
  }
  current() { return this.owner === this.plugin.sessionId && !this.done; }
  changed() { return new Promise(resolve=>this.waiters.add(resolve)); }
  wake() { for (const fn of this.waiters) fn(); this.waiters.clear(); }
  close() {
    this.done = true;
    this.wake();
    if (this.plugin.pdfFeed === this) this.plugin.pdfFeed = null;
  }
  async consume(pages,last) {
    if (!this.current()) return;
    const p=this.plugin, file=this.file;
    if (file.stat?.mtime !== this.mtime) throw new Error('PDF changed. / PDF 已更新，请重新朗读。');
    const chunks = p.buildPdfChunks(pages,{...this.context,chunker:this.chunker,last});
    this.context = {};
    const rest = this.chunker.pending();
    const blocks = this.pendingBlocks.concat(pdfHighlightBlocks(pages, t=>p.prepareText(t, 'pdf')));
    const ranges = mapSpeechBlocks(blocks,rest ? chunks.concat({text:rest}) : chunks);
    // Carry only the unspoken suffix and its original page rectangles.
    let left = compact(rest).length;
    this.pendingBlocks = [];
    for(let i=blocks.length-1;i>=0 && left>0;i--) {
      const block=blocks[i];
      this.pendingBlocks.push({...block,speech:block.speech.slice(-left)});
      left-=block.speech.length;
    }
    this.pendingBlocks.reverse();
    ranges.length=chunks.length;
    if (chunks.length && !this.started) {
      this.started=true;
      this.ranges=ranges;
      void p.startPreparedChunks(chunks,{file,kind:'pdf',sourceLabel:this.sourceLabel,highlightRanges:ranges,pdfFeed:this});
      if (p.pdfFeed !== this) return;
      this.owner=p.sessionId;
    } else if (chunks.length) {
      const index=p.queue.items.length;
      const items=chunks.map((chunk,i)=>({id:'chunk-'+(index+i+1),text:chunk.text,metadata:{
        chunkIndex:index+i,fileMtime:this.mtime || 0,filePath:file.path,kind:'pdf',pageNumber:chunk.metadata?.pageNumber || 1}}));
      this.ranges.push(...ranges);
      p.queue=reducePlaybackQueueState(p.queue,{type:'append',items});
      if (p.listening) {
        p.listening.items=p.queue.items;
        p.listening.chunks.push(...items.map(item=>item.text));
        p.listening.chunkPageNumbers.push(...items.map(item=>item.metadata.pageNumber));
      }
    }
    if (last) {
      if (!this.started) throw new Error('No readable text. Try OCR. / 没有可读文本，请尝试 OCR。');
      this.close();
    }
    this.wake();
    if (this.started) p.renderViews();
    while (this.current() && this.started && !this.drain &&
      (p.pauseRequested || p.queue.items.length-p.queue.currentIndex > 8)) await this.changed();
  }
}

module.exports = {PdfFeed};
