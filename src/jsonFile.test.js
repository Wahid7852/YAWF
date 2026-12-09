'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { writeJsonAtomic } = require('./jsonFile');
const { Settings } = require('./settings');

test('writeJsonAtomic writes valid JSON, owner-only, no temp file left', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yawf-json-'));
  const file = path.join(dir, 'a.json');
  writeJsonAtomic(file, { a: 1 });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { a: 1 });
  assert.deepEqual(fs.readdirSync(dir), ['a.json']);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

test('Settings.set rejects unknown keys and wrong types', () => {
  const s = new Settings(fs.mkdtempSync(path.join(os.tmpdir(), 'yawf-set-')));
  assert.throws(() => s.set('nope', 1), /unknown setting/);
  assert.throws(() => s.set('apiPort', '80'), /must be a number/);
  s.set('apiPort', 8000);
  assert.equal(s.get('apiPort'), 8000);
});
