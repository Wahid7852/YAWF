'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildTemplate, attachContextMenu } = require('./contextMenu');

const t = (k) => k;
const noop = {};
const labels = (items) => items.map((i) => i.label || i.type);

test('plain page click gives no menu', () => {
  assert.deepEqual(buildTemplate({}, t, noop), []);
});

test('editable misspelling: suggestions first, capped at 5, then dictionary and edit items', () => {
  const picked = [];
  const items = buildTemplate(
    { isEditable: true, misspelledWord: 'teh', dictionarySuggestions: ['the', 'ten', 'tea', 'tech', 'tee', 'tel'], editFlags: { canPaste: true } },
    t,
    { replaceMisspelling: (s) => picked.push(s), addToDictionary: () => {} },
  );
  assert.deepEqual(labels(items).slice(0, 5), ['the', 'ten', 'tea', 'tech', 'tee']);
  assert.ok(labels(items).includes('ctx.addToDictionary'));
  items[0].click();
  assert.deepEqual(picked, ['the']);
  assert.equal(items.find((i) => i.role === 'paste').enabled, true);
});

test('only http(s) links get link items', () => {
  assert.ok(labels(buildTemplate({ linkURL: 'https://a.b' }, t, noop)).includes('ctx.openLink'));
  assert.deepEqual(buildTemplate({ linkURL: 'javascript:alert(1)' }, t, noop), []);
});

test('context-menu Open link uses the app link router', () => {
  let handler;
  let menu;
  const opened = [];
  const win = { webContents: { on: (_event, callback) => { handler = callback; } } };
  attachContextMenu(win, t, {
    Menu: { buildFromTemplate: (template) => { menu = template; return { popup: () => {} }; } },
    clipboard: { writeText: () => {} },
    openLink: (url) => opened.push(url),
  });
  handler({}, { linkURL: 'https://chat.whatsapp.com/AbC123' });
  menu.find((item) => item.label === 'ctx.openLink').click();
  assert.deepEqual(opened, ['https://chat.whatsapp.com/AbC123']);
});
