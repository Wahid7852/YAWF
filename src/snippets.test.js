'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseSnippets } = require('./snippets');

test('parses triggers, expands \\n, skips junk', () => {
  const m = parseSnippets(';addr = 12 Main St\\nTown\nnot a snippet\n;ty=thanks!\n; = empty\n;bad name = x');
  assert.deepEqual({ ...m }, { addr: '12 Main St\nTown', ty: 'thanks!' });
});

test('prototype keys are not triggers', () => {
  const m = parseSnippets(';constructor = x');
  assert.equal(Object.getPrototypeOf(m), null);
  assert.equal(m.constructor, 'x');
  assert.equal(parseSnippets('')['toString'], undefined);
});

test('handles non-string input', () => {
  assert.deepEqual({ ...parseSnippets(null) }, {});
});
