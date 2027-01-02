'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
const DEFAULT_BACKUPS = 3;
const TAIL_BYTES = 1024 * 1024;

/**
 * Append-only JSONL audit log at <userData>/api-audit.jsonl, one line per API
 * request. Also an EventEmitter so the dashboard can live-tail via 'entry'.
 * Bodies are never included by the caller unless apiAuditLogBodies is on -
 * that policy lives in the caller (auth.js/server.js), not here.
 */
class AuditLog extends EventEmitter {
  constructor(userDataDir, { maxBytes = DEFAULT_MAX_BYTES, maxBackups = DEFAULT_BACKUPS } = {}) {
    super();
    this._file = path.join(userDataDir, 'api-audit.jsonl');
    this._maxBytes = maxBytes;
    this._maxBackups = maxBackups;
    fs.mkdirSync(path.dirname(this._file), { recursive: true });
    this._size = this._statSize();
    this._writeQueue = Promise.resolve();
    this._pendingWrites = 0;
  }

  _statSize() {
    try {
      return fs.statSync(this._file).size;
    } catch {
      return 0;
    }
  }

  append(entry) {
    const record = { ts: new Date().toISOString(), ...entry };
    this._rotateIfNeeded();
    const line = JSON.stringify(record) + '\n';
    fs.appendFileSync(this._file, line);
    this._size += Buffer.byteLength(line);
    this.emit('entry', record);
    return record;
  }

  appendAsync(entry) {
    if (this._pendingWrites >= 1000) return Promise.reject(new Error('audit log queue is full'));
    this._pendingWrites += 1;
    const record = { ts: new Date().toISOString(), ...entry };
    const write = async () => {
      try {
        this._rotateIfNeeded();
        const line = JSON.stringify(record) + '\n';
        await fs.promises.appendFile(this._file, line, { mode: 0o600 });
        this._size += Buffer.byteLength(line);
        this.emit('entry', record);
        return record;
      } finally {
        this._pendingWrites -= 1;
      }
    };
    this._writeQueue = this._writeQueue.then(write, write);
    return this._writeQueue;
  }

  _rotateIfNeeded() {
    if (this._size < this._maxBytes) return;
    for (let i = this._maxBackups - 1; i >= 1; i--) {
      const src = `${this._file}.${i}.jsonl`;
      const dest = `${this._file}.${i + 1}.jsonl`;
      if (fs.existsSync(src)) fs.renameSync(src, dest);
    }
    fs.renameSync(this._file, `${this._file}.1.jsonl`);
    this._size = 0;
    // Drop anything past the retention window instead of growing unbounded.
    const overflow = `${this._file}.${this._maxBackups + 1}.jsonl`;
    if (fs.existsSync(overflow)) fs.rmSync(overflow);
  }

  /** Returns entries newest-first, optionally filtered to since a given ISO timestamp. */
  read({ since = null, limit = 100 } = {}) {
    // Only the tail of the file: newest entries are last, and callers want a page of them.
    // ponytail: 1MB window, so a huge `since` range is truncated to what fits.
    let raw;
    try {
      const fd = fs.openSync(this._file, 'r');
      try {
        const size = fs.fstatSync(fd).size;
        const len = Math.min(size, TAIL_BYTES);
        const buf = Buffer.alloc(len);
        fs.readSync(fd, buf, 0, len, size - len);
        raw = buf.toString('utf8');
        if (size > len) raw = raw.slice(raw.indexOf('\n') + 1); // drop the partial first line
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      return [];
    }
    const sinceMs = since ? new Date(since).getTime() : null;
    const entries = raw
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .filter((e) => !sinceMs || new Date(e.ts).getTime() >= sinceMs)
      .reverse();
    return entries.slice(0, limit);
  }
}

module.exports = { AuditLog };
