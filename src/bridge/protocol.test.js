'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const protocol = require('./protocol');

test('sandboxed preload bridge channel names match the shared protocol', () => {
  const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  for (const name of ['EVT_CALL', 'EVT_RESULT', 'EVT_PUSH', 'IPC_CALL', 'IPC_RESULT', 'IPC_EVENT']) {
    assert.ok(preload.includes(`const ${name} = '${protocol[name]}'`), `${name} differs from protocol.js`);
  }
});
