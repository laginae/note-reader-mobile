const test=require('node:test'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const {watchReadingBrowse,locateReadingTarget}=require('../src/reading-follow');
const {normalizeSettings}=require('../src/config');
test('auto-follow is opt-in; touch/wheel pause only the captured session and file', t=>{
 const dom=new JSDOM('<main></main>');t.after(()=>dom.window.close());
 const root=dom.window.document.querySelector('main'),file={path:'public.md'},view={file};
 const old={file},controller={plugin:{settings:normalizeSettings({}),getSourceLeaf:()=>({view})},session:old};
 let remove=watchReadingBrowse(controller,root,old);
 root.dispatchEvent(new dom.window.Event('touchmove'));assert.equal(old.followPaused,undefined);remove();
 controller.plugin.settings.readingFollow=true;remove=watchReadingBrowse(controller,root,old);
 root.dispatchEvent(new dom.window.Event('touchmove'));assert.equal(old.followPaused,true);
 const next=controller.session={file};root.dispatchEvent(new dom.window.Event('wheel'));assert.equal(next.followPaused,undefined);remove();
 const done=watchReadingBrowse(controller,root,next);view.file={path:'elsewhere.md'};
 root.dispatchEvent(new dom.window.Event('touchmove'));assert.equal(next.followPaused,undefined);done();
});
test('source navigation uses Markdown lines, HTML elements and PDF page coordinates',()=>{
 let result;
 assert.equal(locateReadingTarget({view:{getMode:()=> 'preview',previewMode:{applyScroll:n=>result=n}},
  text:'# Title\n\nA public line.',targets:[{kind:'markdown',from:9}]}),true);assert.equal(result,2);
 assert.equal(locateReadingTarget({view:{},targets:[{kind:'html',element:{isConnected:false}}]}),false);
 const viewer={getPageView(){},scrollPageIntoView:x=>result=x};
 assert.ok(locateReadingTarget({view:{viewer:{child:{pdfViewer:{pdfViewer:viewer}}}},targets:[{kind:'pdf',page:2,rect:[40,500,90,512]}]}));
 assert.equal(result.pageNumber,2);assert.equal(result.destArray[3],512);
});
test('an unready preview never falls through to the hidden editor',()=>{
  const view = {getMode:()=> 'preview', editor:{scrollIntoView:()=>assert.fail('inactive editor')}};
  assert.equal(locateReadingTarget({view,text:'Sample note.',targets:[{kind:'markdown',from:0}]}),false);
});
test('stale touch listeners in a previous copy of the file cannot pause following',t=>{
  const dom=new JSDOM('<main></main>');t.after(()=>dom.window.close());
  const root=dom.window.document.querySelector('main'),file={path:'public.md'};
  let view={file};
  const controller={plugin:{settings:{readingFollow:true},getSourceLeaf:()=>({view})},session:{file}};
  const remove=watchReadingBrowse(controller,root,controller.session);
  view={file};root.dispatchEvent(new dom.window.Event('touchmove'));
  assert.equal(controller.session.followPaused,undefined);remove();
});
test('a pinch or a control gesture is not a reading scroll',t=>{
  const dom=new JSDOM('<main><button></button></main>');t.after(()=>dom.window.close());
  const root=dom.window.document.querySelector('main'),file={path:'public.md'},view={file};
  const controller={plugin:{settings:{readingFollow:true},getSourceLeaf:()=>({view})},session:{file}};
  const remove=watchReadingBrowse(controller,root,controller.session);
  const pinch=new dom.window.Event('touchmove');Object.defineProperty(pinch,'touches',{value:[{},{}]});
  root.dispatchEvent(pinch);root.firstChild.dispatchEvent(new dom.window.Event('touchmove'));
  assert.equal(controller.session.followPaused,undefined);
  root.dispatchEvent(new dom.window.Event('touchmove'));assert.equal(controller.session.followPaused,true);remove();
});
