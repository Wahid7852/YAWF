'use strict';

const crypto = require('node:crypto');

const KEY_LEN = 64;
const SCRYPT = { N: 16384, r: 8, p: 1 };

/** "salt:hash" (hex). scrypt, per-passphrase random salt. */
function hashPassphrase(passphrase) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(passphrase, salt, KEY_LEN, SCRYPT);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

function verifyPassphrase(passphrase, stored) {
  if (typeof passphrase !== 'string' || typeof stored !== 'string') return false;
  const [saltHex, hashHex] = stored.split(':');
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(passphrase, Buffer.from(saltHex, 'hex'), expected.length, SCRYPT);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/** Wrong-guess throttle: free tries, then 1s doubling up to 30s. In memory, so a relaunch resets it;
 * the lock is a shoulder-surfing and walk-away guard, not protection against someone with disk access. */
class AttemptThrottle {
  constructor({ freeTries = 3, now = () => Date.now() } = {}) {
    this._free = freeTries;
    this._now = now;
    this._fails = 0;
    this._until = 0;
  }

  /** Milliseconds the caller must still wait before another guess is allowed (0 = go ahead). */
  waitMs() {
    return Math.max(0, this._until - this._now());
  }

  fail() {
    this._fails += 1;
    const over = this._fails - this._free;
    if (over > 0) this._until = this._now() + Math.min(30_000, 1000 * 2 ** (over - 1));
  }

  succeed() {
    this._fails = 0;
    this._until = 0;
  }
}

module.exports = { hashPassphrase, verifyPassphrase, AttemptThrottle };
