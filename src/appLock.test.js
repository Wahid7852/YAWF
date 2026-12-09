'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { hashPassphrase, verifyPassphrase, AttemptThrottle } = require('./appLock');

test('hash verifies the right passphrase only, salts differ', () => {
  const a = hashPassphrase('correct horse');
  assert.equal(verifyPassphrase('correct horse', a), true);
  assert.equal(verifyPassphrase('wrong', a), false);
  assert.notEqual(a, hashPassphrase('correct horse'));
});

test('verify fails closed on garbage', () => {
  assert.equal(verifyPassphrase('x', ''), false);
  assert.equal(verifyPassphrase('x', 'nocolon'), false);
  assert.equal(verifyPassphrase(5, 'a:b'), false);
});

test('throttle: free tries, then doubling wait, reset on success', () => {
  let t = 0;
  const th = new AttemptThrottle({ freeTries: 2, now: () => t });
  th.fail(); th.fail();
  assert.equal(th.waitMs(), 0);
  th.fail();
  assert.equal(th.waitMs(), 1000);
  t = 1000; th.fail();
  assert.equal(th.waitMs(), 2000);
  th.succeed();
  assert.equal(th.waitMs(), 0);
});
