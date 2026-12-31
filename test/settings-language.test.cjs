'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { localizedCommands } = require('../src/command-language');
const { installSettingsSearch } = require('../src/settings-search');

test('command names refresh in place with a host prefix and without re-registering', () => {
  const commands = [];
  const plugin = { settings: { settingsLanguage: 'english' }, addCommand(options) {
    const command = { ...options, name: 'Example: ' + options.name };
    commands.push(command);
    return command;
  } };
  const add = localizedCommands(plugin);
  const callback = () => {}, hotkeys = [];
  add('停止朗读', { id: 'stop-reading', name: 'Stop reading', callback, hotkeys });
  for (const [language, name] of [['chinese', '停止朗读'], ['english', 'Stop reading']]) {
    plugin.settings.settingsLanguage = language;
    plugin.refreshCommandNames();
    assert.deepEqual(commands, [{ id: 'stop-reading', name: 'Example: ' + name, callback, hotkeys }]);
  }
});

test('search matches folded labels and accents but not field values or actions', t => {
  const dom = new JSDOM('<nav><button>Audio</button></nav><main hidden><details><summary>Options</summary>' +
    '<div class="setting-item"><span class="setting-item-name">Voíce</span>' +
    '<input value="example-only"><button>Run</button></div></details></main>');
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const page = doc.querySelector('main'), tab = doc.querySelector('nav button');
  tab.onclick = () => { page.hidden = false; };
  page.querySelector('button').onclick = () => assert.fail('must not activate an action');
  installSettingsSearch(tab.parentNode, 'english', () => [[tab, page]]);
  const input = doc.querySelector('[role=combobox]');
  const find = text => {
    input.value = text;
    input.dispatchEvent(new dom.window.Event('input'));
    return doc.querySelector('[role=option]');
  };
  assert.equal(find('example-only'), null);
  assert.ok(find('voice'));
  find('音色').click();
  assert.ok(page.querySelector('details').open);
  assert.equal(doc.activeElement, page.querySelector('.setting-item'));
});
