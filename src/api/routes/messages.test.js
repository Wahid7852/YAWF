'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createApiServer } = require('../server');
const { ApiKeyStore } = require('../apiKeyStore');
const { AuditLog } = require('../auditLog');
const { WebhookStore } = require('../webhooks/webhookStore');
const { WebhookDispatcher } = require('../webhooks/dispatcher');
const { ScheduleStore } = require('../../scheduler');

async function start({ sender = true, msgLimit = 50 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yawf-msg-'));
  const apiKeyStore = new ApiKeyStore(dir);
  const webhookStore = new WebhookStore(dir);
  const scheduleStore = new ScheduleStore(dir);
  const sent = [];
  const server = createApiServer({
    settings: { get: (k) => ({ apiPort: 0, apiBindAddress: '127.0.0.1', apiRateLimitPerMin: 600, apiMessageRateLimitPerMin: msgLimit, apiAuditLogBodies: false })[k] },
    apiKeyStore,
    auditLog: new AuditLog(dir),
    webhookStore,
    dispatcher: new WebhookDispatcher({ webhookStore, fetchImpl: async () => ({ ok: true }) }),
    getSender: () => (sender ? { send: async (m) => { if (m.chat === 'boom') throw new Error('chat "boom" not found'); sent.push(m); }, scheduleStore } : null),
  });
  const http = await server.start();
  const base = `http://127.0.0.1:${http.address().port}/api/v1/messages`;
  const key = (role) => ({ 'X-API-Key': apiKeyStore.create({ name: role, role }).rawKey, 'Content-Type': 'application/json' });
  return { server, base, sent, scheduleStore, key };
}

test('POST sends now, validates, and maps sender errors to 502', async () => {
  const { server, base, sent, key } = await start();
  try {
    const h = key('operator');
    const post = (body) => fetch(base, { method: 'POST', headers: h, body: JSON.stringify(body) });
    const submitted = await post({ chat: 'Mom', text: 'hi' });
    assert.equal(submitted.status, 200);
    assert.deepEqual(await submitted.json(), { submitted: true });
    assert.deepEqual(sent, [{ chat: 'Mom', text: 'hi' }]);
    assert.equal((await post({ chat: 'Mom' })).status, 400);
    assert.equal((await post({ chat: 'Mom', text: 'x'.repeat(4001) })).status, 400);
    assert.equal((await post({ chat: 'boom', text: 'x' })).status, 502);
  } finally {
    await server.stop();
  }
});

test('viewer cannot send, scheduling returns 202, list and cancel work', async () => {
  const { server, base, scheduleStore, key } = await start();
  try {
    assert.equal((await fetch(base, { method: 'POST', headers: key('viewer'), body: JSON.stringify({ chat: 'a', text: 'b' }) })).status, 403);
    const h = key('operator');
    const res = await fetch(base, { method: 'POST', headers: h, body: JSON.stringify({ chat: 'Mom', text: 'later', sendAt: new Date(Date.now() + 3600_000).toISOString() }) });
    assert.equal(res.status, 202);
    const { scheduled } = await res.json();
    assert.equal(scheduleStore.list().length, 1);
    const list = await (await fetch(`${base}/scheduled`, { headers: key('viewer') })).json();
    assert.equal(list.scheduled[0].id, scheduled.id);
    assert.equal((await fetch(`${base}/scheduled/${scheduled.id}`, { method: 'DELETE', headers: h })).status, 204);
    assert.equal((await fetch(`${base}/scheduled/${scheduled.id}`, { method: 'DELETE', headers: h })).status, 404);
    const past = await fetch(base, { method: 'POST', headers: h, body: JSON.stringify({ chat: 'a', text: 'b', sendAt: 1 }) });
    assert.equal(past.status, 400);
  } finally {
    await server.stop();
  }
});

test('503 while messaging is unavailable; message rate limit applies', async () => {
  const off = await start({ sender: false });
  try {
    assert.equal((await fetch(off.base, { method: 'POST', headers: off.key('operator'), body: '{}' })).status, 503);
  } finally {
    await off.server.stop();
  }
  const { server, base, key } = await start({ msgLimit: 2 });
  try {
    const h = key('operator');
    const post = () => fetch(base, { method: 'POST', headers: h, body: JSON.stringify({ chat: 'Mom', text: 'hi' }) });
    assert.equal((await post()).status, 200);
    assert.equal((await post()).status, 200);
    assert.equal((await post()).status, 429);
  } finally {
    await server.stop();
  }
});
