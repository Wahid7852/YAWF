'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateBridgeEvent } = require('./validateEvent');

test('accepts known bridge payloads and discards extra page fields', () => {
  assert.deepEqual(validateBridgeEvent('session.status', { state: 'CONNECTED', secret: 'x' }), { state: 'CONNECTED' });
  const message = { id: 'a', body: 'hi', fromMe: false, hasMedia: false, time: '12:00', sender: null, recipient: null, isGroup: null, mentions: [], extra: 'x' };
  const result = validateBridgeEvent('message.received', message);
  assert.equal(result.extra, undefined);
  assert.equal(result.body, 'hi');
});

test('rejects oversized and malformed page events', () => {
  assert.equal(validateBridgeEvent('session.status', { state: 'ADMIN' }), null);
  assert.equal(validateBridgeEvent('message.received', { id: 'a', body: 'x'.repeat(16_385) }), null);
});
