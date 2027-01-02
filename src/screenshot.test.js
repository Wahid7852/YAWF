'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { commandExists, detectTool, validatePngDimensions } = require('./screenshot');

test('commandExists finds a binary that is definitely on PATH', () => {
  // node itself is what's running this test, so it must be resolvable
  assert.equal(commandExists('node'), true);
});

test('commandExists returns false for a binary that cannot plausibly exist', () => {
  assert.equal(commandExists('yawf-definitely-not-a-real-binary-xyz'), false);
});

test('detectTool returns either a known tool name or null, never throws', () => {
  const tool = detectTool();
  assert.ok(tool === null || typeof tool === 'string');
});

test('capture rejects oversized PNG dimensions before decoding', () => {
  const png = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(png);
  png.write('IHDR', 12);
  png.writeUInt32BE(1000, 16);
  png.writeUInt32BE(1000, 20);
  assert.doesNotThrow(() => validatePngDimensions(png));
  png.writeUInt32BE(100000, 16);
  assert.throws(() => validatePngDimensions(png), /dimensions/);
});
