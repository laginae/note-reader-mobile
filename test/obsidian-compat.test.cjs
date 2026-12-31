'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { JSDOM } = require('jsdom');
const { workspaceFocus } = require('../src/workspace-focus');
const { MiniOutlineManager } = require('../src/mini-outline');

function mockHost(t, host) {
  const load = Module._load;
  t.mock.method(Module, '_load', function (name, ...args) {
    return name === 'obsidian' ? host : load.call(this, name, ...args);
  });
}

test('typed focus never substitutes a recent leaf for a sidebar, detached view or null', t => {
  class View {}
  mockHost(t, { View });
  const leaf = { view: new View() };
  leaf.view.leaf = leaf;
  let current = leaf.view;
  const workspace = {
    getActiveViewOfType(type) { assert.equal(type, View); return current; },
    get activeLeaf() { assert.fail('deprecated getter'); },
    getMostRecentLeaf() { assert.fail('recent is not active'); },
  };
  const manager = Object.create(MiniOutlineManager.prototype);
  manager.plugin = { app: { workspace } };
  manager.adapter = { activeView: () => leaf.view };
  assert.equal(workspaceFocus(workspace).leaf, leaf);
  assert.equal(manager.activePane(), current);
  current = Object.assign(new View(), { getViewType: () => 'search' });
  assert.equal(manager.activePane(), current);
  assert.equal(workspaceFocus(workspace).leaf, null);
  current.leaf = leaf; // A different view now owns the leaf.
  assert.equal(manager.activePane(), null);
  assert.equal(workspaceFocus(workspace).leaf, null);
  current = null;
  assert.equal(manager.activePane(), null);
  assert.equal(workspaceFocus(workspace).leaf, null);
});

test('legacy focus preserves leaf identity only when the typed API is unavailable', t => {
  mockHost(t, {});
  const leaf = { view: { file: { path: 'sample.md' } } };
  assert.equal(workspaceFocus({ activeLeaf: leaf }).leaf, leaf);
  assert.equal(workspaceFocus({ activeLeaf: leaf, getActiveViewOfType: assert.fail }).view, leaf.view);
  assert.equal(workspaceFocus(null).view, null);
  assert.equal(workspaceFocus({ getMostRecentLeaf: () => leaf }).leaf, null);
});

test('pane layers and logical spacing preserve physical placement and unrelated controls', t => {
  const dom = new JSDOM('<body dir="rtl"><button data-pet-drag="true"></button>' +
    '<div class="cozy-mini-toc" data-side="left"><div class="cozy-mini-row" style="--cozy-mini-depth:2"></div></div>' +
    '<div class="cozy-floating-controls"></div><div class="cozy-timeline-preview"></div>' +
    '<button class="cozy-floating-playback" data-cozy-cat="cat-full" data-cat-phase="resting">' +
    '<span class="cozy-cat-awake"></span><span class="cozy-cat-listen"></span>' +
    '<span class="cozy-cat-action"></span></button></body>');
  t.after(() => dom.window.close());
  const doc = dom.window.document, style = doc.createElement('style');
  style.textContent = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
  doc.head.append(style);
  const css = selector => dom.window.getComputedStyle(doc.querySelector(selector));
  assert.equal(css('.cozy-mini-toc').left, '10px');
  assert.equal(css('.cozy-mini-row').paddingInlineStart, '26px');
  assert.notEqual(css('[data-pet-drag]').cursor, 'grab');
  assert.equal(css('.cozy-cat-awake').display, 'inline');
  assert.equal(css('.cozy-cat-listen').display, 'none');
  assert.equal(css('.cozy-cat-action').opacity, '1');
  doc.querySelector('.cozy-floating-playback').dataset.catPhase = 'playing';
  assert.equal(css('.cozy-cat-awake').display, 'none');
  assert.notEqual(css('.cozy-cat-listen').display, 'none');
  const rules = Array.from(style.sheet.cssRules);
  const layer = selector => rules.find(rule => rule.selectorText === selector && rule.style.zIndex).style.zIndex;
  assert.match(layer('.cozy-mini-toc'), /--layer-cover/);
  assert.match(layer('.cozy-floating-controls'), /--layer-cover.*\+ 1/);
  assert.match(layer('.cozy-pet-finish'), /--layer-cover.*\+ 2/);
  assert.match(layer('.cozy-timeline-preview'), /--layer-popover/);
});

test('only the active HTML pane may update or clear the selection, even with the reader panel open', t => {
  class View {}
  mockHost(t, { View, Plugin: class {}, ItemView: class {}, MarkdownView: class {},
    Modal: class {}, Notice: class {}, PluginSettingTab: class {} });
  const api = require('../src/main');
  const plugin = Object.create(api.default.prototype);
  function pane(type) {
    const view = Object.assign(new View(), { getViewType: () => type, containerEl: { isConnected: true } });
    view.leaf = { view };
    return view;
  }
  const doc = new EventTarget();
  const html = pane('html');
  html.file = { extension: 'html', path: 'sample.html' };
  html.mainView = { iframe: { contentDocument: doc } };
  let current = pane('search'), captures = 0;
  plugin.app = { workspace: {
    getActiveViewOfType: Type => current instanceof Type ? current : null,
    get activeLeaf() { assert.fail('deprecated getter'); },
    getMostRecentLeaf: () => html.leaf,
  } };
  plugin.sourceLeaf = html.leaf;
  plugin.captureSelection = () => captures++;
  plugin.selectionSnapshot = 'sample';
  plugin.syncHtmlSelectionListener(html.leaf);
  function fire() {
    doc.dispatchEvent(new Event('selectionchange'));
    doc.dispatchEvent(new Event('pointerdown'));
  }
  assert.equal(plugin.getSourceLeaf(), null);
  fire();
  current = pane(api.__test.VIEW_TYPE);
  assert.equal(plugin.getSourceLeaf(), html.leaf);
  fire();
  assert.equal(captures, 0);
  assert.equal(plugin.selectionSnapshot, 'sample');
  current = html;
  assert.equal(plugin.getSourceLeaf(), html.leaf);
  fire();
  assert.equal(captures, 1);
  assert.equal(plugin.selectionSnapshot, null);
  plugin.clearHtmlSelectionListener();
  fire();
  assert.equal(captures, 1);
});
