'use strict';

function pdfViewer(view) {
  const child = view?.viewer?.child || view?.pdfViewer?.child;
  return [child?.pdfViewer?.pdfViewer, child?.pdfViewer, child?.pdfViewerApplication?.pdfViewer]
    .find(viewer => typeof viewer?.getPageView === 'function');
}
function locateReadingTarget(data) {
  const target = data?.targets?.[0], view = data?.view;
  if (!target || !view) return false;
  if (target.kind === 'markdown') {
    const from = view.editor?.offsetToPos?.(target.from) || { line: data.text.slice(0, target.from).split('\n').length - 1, ch: 0 };
    if (view.getMode?.() === 'preview') {
      if (!view.previewMode?.applyScroll) return false;
      view.previewMode.applyScroll(from.line);
    } else if (view.editor?.scrollIntoView) view.editor.scrollIntoView({ from, to: from }, true);
    else return false;
  } else if (target.kind === 'html') {
    if (!target.element?.isConnected) return false;
    target.element.scrollIntoView({ block: 'center', behavior: 'auto' });
  } else {
    const viewer = pdfViewer(view);
    if (!viewer?.scrollPageIntoView) return false;
    viewer.scrollPageIntoView({ pageNumber: target.page,
      destArray: [null, { name: 'XYZ' }, target.rect[0], Math.max(target.rect[1], target.rect[3]), null] });
  }
  return true;
}

function watchReadingBrowse(controller, root, session) {
  if (!controller.plugin.settings.readingFollow || !root?.addEventListener) return () => {};
  const view = controller.plugin.getSourceLeaf()?.view;
  const pause = event => {
    if (controller.session !== session || controller.plugin.getSourceLeaf()?.view !== view || view?.file !== session.file) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.touches?.length > 1
      || event.target?.closest?.('.cozy-mini-panel, button, select, input, textarea')) return;
    if (event.type === 'pointerdown' && event.button !== 1
      && !(event.target?.clientWidth > 0 && event.target.scrollHeight > event.target.clientHeight
        && event.offsetX >= event.target.clientWidth)) return;
    if (session.followPaused) return;
    session.followPaused = true;
    controller.plugin.updateFollowControls?.();
  };
  const events = ['wheel', 'touchmove', 'pointerdown'];
  for (const type of events) root.addEventListener(type, pause, { passive: true, capture: true });
  return () => { for (const type of events) root.removeEventListener(type, pause, true); };
}

module.exports = { locateReadingTarget, watchReadingBrowse, pdfViewer };
