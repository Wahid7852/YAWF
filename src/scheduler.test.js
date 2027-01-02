'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ScheduleStore, GRACE_MS } = require('./scheduler');

const mk = () => new ScheduleStore(fs.mkdtempSync(path.join(os.tmpdir(), 'yawf-sched-')));

test('add validates and lists soonest first', () => {
  const s = mk();
  const t = 1_000_000;
  s.add({ chat: 'B', text: 'later', sendAt: t + 5000 }, t);
  s.add({ chat: 'A', text: 'sooner', sendAt: t + 1000 }, t);
  assert.deepEqual(s.list().map((i) => i.chat), ['A', 'B']);
  assert.throws(() => s.add({ chat: '', text: 'x', sendAt: t + 1 }, t), /chat/);
  assert.throws(() => s.add({ chat: 'A', text: ' ', sendAt: t + 1 }, t), /text/);
  assert.throws(() => s.add({ chat: 'A', text: 'x', sendAt: t - 60_000 }, t), /future/);
});

test('takeDue returns due items once, marks stale ones missed', () => {
  const s = mk();
  const t = 10_000_000;
  const a = s.add({ chat: 'A', text: 'now', sendAt: t + 100 }, t);
  const stale = s.add({ chat: 'S', text: 'old', sendAt: t + 200 }, t);
  assert.deepEqual(s.takeDue(t), []);
  const due = s.takeDue(t + 100);
  assert.deepEqual(due.map((i) => i.id), [a.id]);
  assert.deepEqual(s.takeDue(t + 100), []); // already "sending"
  assert.deepEqual(s.takeDue(t + 200 + GRACE_MS + 1), []);
  assert.equal(s.list().find((i) => i.id === stale.id).status, 'missed');
});

test('finish records outcome, only pending can be cancelled, state survives restart', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yawf-sched-'));
  const s = new ScheduleStore(dir);
  const t = 5_000_000;
  const a = s.add({ chat: 'A', text: 'x', sendAt: t + 1 }, t);
  const b = s.add({ chat: 'B', text: 'y', sendAt: t + 99_999 }, t);
  s.takeDue(t + 1);
  assert.equal(s.cancel(a.id), false); // sending, not pending
  s.finish(a.id, { ok: false, error: 'chat not found' });
  assert.equal(s.cancel(b.id), true);
  const again = new ScheduleStore(dir);
  assert.deepEqual(again.list().map((i) => [i.chat, i.status, i.error]), [['A', 'failed', 'chat not found']]);
});

test('an item left "sending" by a dead process becomes unknown and stays that way', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yawf-sched-'));
  const s = new ScheduleStore(dir);
  const t = 7_000_000;
  s.add({ chat: 'A', text: 'x', sendAt: t + 1 }, t);
  s.takeDue(t + 1);
  const again = new ScheduleStore(dir);
  assert.deepEqual(again.list().map((i) => [i.status, i.error]), [['unknown', 'interrupted; check the chat before sending again']]);
  assert.equal(new ScheduleStore(dir).list()[0].status, 'unknown');
});
