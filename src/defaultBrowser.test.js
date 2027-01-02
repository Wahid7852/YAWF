'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerAsDefault, openInPreviousBrowser, validDesktopId } = require('./defaultBrowser');

test('browser IDs exclude YAWF and path-shaped values', () => {
  assert.equal(validDesktopId('firefox.desktop'), true);
  assert.equal(validDesktopId('yawf.desktop'), false);
  assert.equal(validDesktopId('../firefox.desktop'), false);
});

test('Linux registration saves the old browser before changing both schemes', { skip: process.platform !== 'linux' }, async () => {
  const data = { externalBrowserDesktopId: '' };
  const settings = { get: (key) => data[key], set: (key, value) => { data[key] = value; } };
  const calls = [];
  let changed = false;
  const exec = async (_cmd, args) => {
    calls.push(args);
    if (args[0] === 'default') { changed = true; return { stdout: '' }; }
    return { stdout: `${changed ? 'yawf.desktop' : 'firefox.desktop'}\n` };
  };
  const result = await registerAsDefault(settings, {}, exec, 'yawf.desktop');
  assert.deepEqual(result, { browser: 'firefox.desktop' });
  assert.equal(data.externalBrowserDesktopId, 'firefox.desktop');
  assert.deepEqual(calls.find((args) => args[0] === 'default'), ['default', 'yawf.desktop', 'x-scheme-handler/http', 'x-scheme-handler/https']);
});

test('other links launch the saved browser directly', { skip: process.platform !== 'linux' }, () => {
  const calls = [];
  openInPreviousBrowser('https://example.org', { get: () => 'firefox.desktop' }, (command, args) => {
    calls.push([command, args]);
    return { on: () => {}, unref: () => {} };
  });
  assert.deepEqual(calls, [['gtk-launch', ['firefox.desktop', 'https://example.org']]]);
});
