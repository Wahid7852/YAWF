'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { writeJsonAtomic, debounce } = require('../../jsonFile');

const RETRY_COUNT_MIN = 0;
const RETRY_COUNT_MAX = 5;
const RESERVED_HEADERS = new Set(['host', 'content-type', 'content-length', 'x-yawf-signature', 'x-yawf-event']);

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Throws a descriptive Error for any provided field with the wrong shape. Fields left
 * undefined are skipped, so the same check serves create (after defaults) and partial update. */
function validateFields({ url, events, secret, headers, filters, retryCount, active }) {
  if (url !== undefined) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error('webhook url must be a valid URL');
    }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
    if (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) throw new Error('webhook url must use https (http is allowed on loopback)');
    if (parsed.username || parsed.password) throw new Error('webhook url cannot include credentials');
  }
  if (events !== undefined && !(Array.isArray(events) && events.every((e) => typeof e === 'string'))) {
    throw new Error('events must be an array of strings');
  }
  if (secret !== undefined && (typeof secret !== 'string' || !secret)) throw new Error('webhook secret must be a non-empty string');
  if (headers !== undefined && !(isPlainObject(headers) && Object.values(headers).every((v) => typeof v === 'string'))) {
    throw new Error('headers must be an object of strings');
  }
  if (headers !== undefined && Object.keys(headers).some((name) => !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name) || RESERVED_HEADERS.has(name.toLowerCase()))) {
    throw new Error('webhook headers contain a reserved or invalid name');
  }
  if (filters !== undefined && !(isPlainObject(filters) && (filters.conditions === undefined || (Array.isArray(filters.conditions) && filters.conditions.every(isPlainObject))))) {
    throw new Error('filters must be { conditions: [objects] }');
  }
  if (retryCount !== undefined && !Number.isFinite(retryCount)) throw new Error('retryCount must be a number');
  if (active !== undefined && typeof active !== 'boolean') throw new Error('active must be a boolean');
}

/** Flat JSON store of registered webhooks, mirrors settings.js's load/save idiom. */
class WebhookStore {
  constructor(userDataDir) {
    this._file = path.join(userDataDir, 'webhooks.json');
    this._data = this._load();
    this._saveSoon = debounce(() => this._save(), 2000);
  }

  _load() {
    try {
      const raw = fs.readFileSync(this._file, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  _save() {
    writeJsonAtomic(this._file, this._data);
  }

  list() {
    return this._data.map((w) => ({ ...w }));
  }

  get(id) {
    const record = this._data.find((w) => w.id === id);
    return record ? { ...record } : null;
  }

  create({ url, events = [], secret, headers = {}, filters = { conditions: [] }, retryCount = 3, active = true }) {
    if (!url) throw new Error('webhook url is required');
    if (!secret) throw new Error('webhook secret is required');
    validateFields({ url, events, secret, headers, filters, retryCount, active });
    const clampedRetryCount = Math.min(RETRY_COUNT_MAX, Math.max(RETRY_COUNT_MIN, retryCount));
    const now = new Date().toISOString();
    const record = {
      id: crypto.randomUUID(),
      url,
      events,
      secret,
      headers,
      filters,
      retryCount: clampedRetryCount,
      active,
      createdAt: now,
      updatedAt: now,
      lastTriggeredAt: null,
      lastStatus: null,
    };
    this._data.push(record);
    this._save();
    return { ...record };
  }

  update(id, patch) {
    const record = this._data.find((w) => w.id === id);
    if (!record) return null;
    validateFields(patch);
    for (const key of ['url', 'events', 'secret', 'headers', 'filters', 'retryCount', 'active']) {
      if (patch[key] !== undefined) record[key] = patch[key];
    }
    if (record.retryCount !== undefined) {
      record.retryCount = Math.min(RETRY_COUNT_MAX, Math.max(RETRY_COUNT_MIN, record.retryCount));
    }
    record.updatedAt = new Date().toISOString();
    this._save();
    return { ...record };
  }

  remove(id) {
    const before = this._data.length;
    this._data = this._data.filter((w) => w.id !== id);
    if (this._data.length === before) return false;
    this._save();
    return true;
  }

  recordDelivery(id, { status }) {
    const record = this._data.find((w) => w.id === id);
    if (!record) return;
    record.lastTriggeredAt = new Date().toISOString();
    record.lastStatus = status;
    this._saveSoon();
  }

  /** Active webhooks subscribed to a given event type (or '*'). */
  findForEvent(eventType) {
    return this._data.filter((w) => w.active && Array.isArray(w.events) && (w.events.includes(eventType) || w.events.includes('*'))).map((w) => ({ ...w }));
  }
}

module.exports = { WebhookStore };
