'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { writeJsonAtomic } = require('./jsonFile');

const MAX_TEXT = 4000;
const KEEP_FINISHED = 50;
// A message more than this overdue (app was closed, laptop asleep) is marked missed, never
// sent: a stale "see you in 5 minutes" arriving hours late is worse than not arriving.
const GRACE_MS = 10 * 60 * 1000;

/** Persistent queue of scheduled messages: <userData>/scheduled.json. */
class ScheduleStore {
  constructor(userDataDir) {
    this._file = path.join(userDataDir, 'scheduled.json');
    this._items = this._load();
    // An interrupted send may have reached WhatsApp. Keep it out of automatic retries.
    let recovered = false;
    for (const it of this._items) {
      if (it.status !== 'sending') continue;
      Object.assign(it, { status: 'unknown', error: 'interrupted; check the chat before sending again' });
      recovered = true;
    }
    if (recovered) this._save();
  }

  _load() {
    try {
      const parsed = JSON.parse(fs.readFileSync(this._file, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  _save() {
    const finished = this._items.filter((i) => i.status !== 'pending' && i.status !== 'sending');
    const drop = new Set(finished.slice(0, Math.max(0, finished.length - KEEP_FINISHED)).map((i) => i.id));
    this._items = this._items.filter((i) => !drop.has(i.id));
    writeJsonAtomic(this._file, this._items);
  }

  list() {
    return this._items.map((i) => ({ ...i })).sort((a, b) => a.sendAt - b.sendAt);
  }

  add({ chat, text, sendAt }, now = Date.now()) {
    if (typeof chat !== 'string' || !chat.trim() || chat.length > 200) throw new Error('chat must be a non-empty string up to 200 chars');
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) throw new Error(`text must be 1-${MAX_TEXT} chars`);
    if (!Number.isFinite(sendAt) || sendAt < now - 1000) throw new Error('sendAt must be a future time (ms since epoch)');
    const item = { id: crypto.randomUUID(), chat: chat.trim(), text, sendAt, status: 'pending', createdAt: now };
    this._items.push(item);
    this._save();
    return { ...item };
  }

  /** Only pending items can be cancelled. */
  cancel(id) {
    const before = this._items.length;
    this._items = this._items.filter((i) => !(i.id === id && i.status === 'pending'));
    if (this._items.length === before) return false;
    this._save();
    return true;
  }

  /** Marks due items "sending" and returns them; stale ones become "missed" instead. */
  takeDue(now = Date.now()) {
    const due = [];
    for (const it of this._items) {
      if (it.status !== 'pending' || it.sendAt > now) continue;
      if (now - it.sendAt > GRACE_MS) {
        Object.assign(it, { status: 'missed', finishedAt: now });
      } else {
        it.status = 'sending';
        due.push({ ...it });
      }
    }
    if (this._items.some((i) => i.status === 'missed' && i.finishedAt === now) || due.length) this._save();
    return due;
  }

  finish(id, { ok, error, unknown = false }, now = Date.now()) {
    const it = this._items.find((i) => i.id === id);
    if (!it) return;
    Object.assign(it, { status: ok ? 'submitted' : unknown ? 'unknown' : 'failed', finishedAt: now }, ok ? {} : { error: String(error || 'failed') });
    this._save();
  }
}

module.exports = { ScheduleStore, GRACE_MS, MAX_TEXT };
