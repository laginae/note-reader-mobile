'use strict';

const {extractPdfPages}=require('./pdf-extractor');
const {pdfViewer}=require('./mini-outline-position');
const {preparePdfSelection,pdfChangesForRange}=require('./pdf-speech');
const {reviewRows,showReview}=require('./pdf-preview-details');
const {applyTerms}=require('./speech-options');

async function readPreview(p,request,loadPdfJs,mathSettings,stale) {
  const {file,selection,page}=request;
  const settings=p.settings;
  const pages=await extractPdfPages(p.app,file,{
    startPageNumber:page,endPageNumber:selection?.endPageNumber || page,
    loadPdfJs,skipHeaders:!selection && settings.pdfSkipHeaders,mathSettings,
    chinese: settings.settingsLanguage === 'chinese',
    isCancelled:stale, strictRange:true,
  });
  if (stale()) return null;
  let parts,rows=[];
  if (selection) {
    const raw=settings.stripMarkdown ? preparePdfSelection(selection.text,pages) : selection.text;
    if (raw===null) return null;
    parts=[p.prepareText(raw, 'pdf')];
    // Do not include surrounding page lines in a selection report.
    for (const page of pages) rows.push(...reviewRows(page.mathChanges?.filter(c=>selection.text.includes(c.source))));
  } else {
    parts=p.buildPdfChunks(pages,{}).map(c=>c.text);
    for (const page of pages) rows.push(...reviewRows(pdfChangesForRange(page,page.text),page.skippedEdges));
  }
  let text='';
  for (const part of parts) {
    text+=(text?' ':'')+applyTerms(part.slice(0,64000),settings);
    if (text.length>12000) break;
  }
  return {text:text.slice(0,12000).replace(/[\uD800-\uDBFF]$/,''),truncated:text.length>12000,rows};
}

function openPreview(p,selected,{Modal,Notice,loadPdfJs,academicOptions}) {
  const zh=p.settings.settingsLanguage==='chinese';
  const view=p.getSourceLeaf()?.view,file=view?.file;
  const selection=selected?p.getSelectionSnapshot():null;
  const page=selected?selection?.pageNumber:pdfViewer(view)?.currentPageNumber;
  if (file?.extension?.toLowerCase()!=='pdf' || !Number.isSafeInteger(page) || page<1 ||
      (selected && (!selection?.text || selection.filePath!==file.path))) {
    new Notice(zh?'请先打开 PDF 本页或重新选择文字。':'Open the PDF page or select the text again.');return;
  }
  const mtime=file.stat?.mtime,path=file.path;
  p.pdfPreview?.close();
  const dialog=p.pdfPreview=new Modal(p.app);
  const stale=()=>p.pdfPreview!==dialog || view.file!==file || file.path!==path ||
    file.stat?.mtime!==mtime || p.getSourceLeaf()?.view!==view;
  dialog.onClose=()=>{
    if (p.pdfPreview===dialog) p.pdfPreview=null;
    dialog.contentEl.empty();
  };
  dialog.onOpen=async()=>{
    dialog.titleEl.setText(selected ? (zh?'PDF 选区朗读预览':'Selected PDF text') : (zh?'PDF 本页朗读预览':'PDF page preview'));
    const status=dialog.contentEl.createEl('p',{text:zh?'正在本机提取…':'Preparing on device…'});
    try {
      const data=await readPreview(p,{file,selection,page},loadPdfJs,
        p.settings.stripMarkdown ? academicOptions(p.settings) : null,stale);
      if (stale() || !data) {
        status.textContent=zh?'无法核对来源，请重新选择。':'Source unavailable. Choose the range again.';return;
      }
      status.textContent=data.truncated ? (zh?'预览已截断':'Preview truncated') : (zh?'仅本机预览':'On-device preview');
      showReview(dialog.contentEl,data.rows,zh);
      const box=dialog.contentEl.createEl('textarea',{cls:'cozy-preview-text'});
      box.setAttribute('aria-label',zh?'朗读文本':'Reading text');
      box.readOnly=true;box.rows=12;box.value=data.text;
    } catch {
      if (p.pdfPreview===dialog) status.textContent=zh?'本页无法提取文字。扫描页可手动使用本机 OCR。':'No text available. For scans, try on-device OCR.';
    }
  };
  dialog.open();
}
module.exports={readPreview,openPreview};
