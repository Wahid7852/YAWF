'use strict';

const express = require('express');
const { requireAuth } = require('../auth');
const { rateLimitMiddleware } = require('../rateLimit');
const { MAX_TEXT } = require('../../scheduler');

/**
 * POST /messages { chat, text, sendAt? }: send now, or schedule when sendAt (ms epoch or ISO string)
 * is given. GET/DELETE /messages/scheduled manage the queue. `getSender` is a
 * `() => ({ send, scheduleStore }) | null` accessor (503 while WhatsApp is not ready, like the
 * session routes). Sends go through the same DOM-driven path as the Send-later dialog, one at a time.
 */
function messagesRouter(apiKeyStore, messageLimiter, getSender) {
  const router = express.Router();
  const keyed = (req) => req.apiKey?.id || req.ip;

  router.post('/', requireAuth(apiKeyStore, 'operator'), rateLimitMiddleware(messageLimiter, keyed), async (req, res) => {
    const sender = getSender();
    if (!sender) return res.status(503).json({ error: 'messaging is not available' });
    const { chat, text, sendAt } = req.body || {};
    try {
      if (sendAt !== undefined) {
        const when = typeof sendAt === 'string' ? Date.parse(sendAt) : sendAt;
        const item = sender.scheduleStore.add({ chat, text, sendAt: when });
        return res.status(202).json({ scheduled: item });
      }
      if (typeof chat !== 'string' || !chat.trim() || chat.length > 200 || typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) {
        return res.status(400).json({ error: 'chat and text are required' });
      }
      await sender.send({ chat: chat.trim(), text });
      res.json({ submitted: true });
    } catch (err) {
      const bad = /must be|required/.test(err.message);
      res.status(bad ? 400 : 502).json({ error: err.message });
    }
  });

  router.get('/scheduled', requireAuth(apiKeyStore, 'viewer'), (_req, res) => {
    const sender = getSender();
    if (!sender) return res.status(503).json({ error: 'messaging is not available' });
    res.json({ scheduled: sender.scheduleStore.list() });
  });

  router.delete('/scheduled/:id', requireAuth(apiKeyStore, 'operator'), (req, res) => {
    const sender = getSender();
    if (!sender) return res.status(503).json({ error: 'messaging is not available' });
    if (!sender.scheduleStore.cancel(req.params.id)) return res.status(404).json({ error: 'no pending item with that id' });
    res.status(204).end();
  });

  return router;
}

module.exports = { messagesRouter };
