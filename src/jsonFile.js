'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

/** Crash-safe JSON write: temp file + rename, so a crash mid-write never leaves a
 * truncated file. Mode 0600 keeps secrets (key hashes, webhook secrets) owner-only. */
function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/** Returns a function that runs `fn` once, `ms` after the first call in a burst.
 * Timer is unref'd so it never keeps the process alive. */
function debounce(fn, ms) {
  let timer = null;
  return () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      fn();
    }, ms);
    timer.unref?.();
  };
}

module.exports = { writeJsonAtomic, debounce };
