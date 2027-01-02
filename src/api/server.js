'use strict';

const express = require('express');

const { bearerToken, normalizeIp } = require('./auth');
const { RateLimiter } = require('./rateLimit');
const { healthRouter } = require('./routes/health');
const { keysRouter } = require('./routes/keys');
const { auditRouter } = require('./routes/audit');
const { webhooksRouter } = require('./routes/webhooks');
const { sessionRouter } = require('./routes/session');
const { messagesRouter } = require('./routes/messages');

const LOOPBACK = ['127.0.0.1', 'localhost', '::1'];

/** Rate-limit bucket: the key's id if the presented key is valid, else the client IP.
 * Never the presented key itself - bucketing on unverified input lets a caller
 * mint a fresh bucket (and a fresh allowance) per guess. */
function bucketKeyFor(req, apiKeyStore) {
  const rawKey = req.get('x-api-key') || bearerToken(req.get('authorization'));
  const id = apiKeyStore.idOf(rawKey);
  return id ? `key:${id}` : `ip:${normalizeIp(req.ip) || 'unknown'}`;
}

/** General rate limit + audit logging for everything under /api/v1 except /health.
 * Runs before each route's own requireAuth, so req.apiKey isn't set yet here -
 * the audit entry is written on the response 'finish' event, by which point
 * downstream middleware has populated it (if auth succeeded). */
function auditAndRateLimit(apiKeyStore, auditLog, limiter, { logBodies }) {
  return (req, res, next) => {
    const start = Date.now();
    const { allowed, retryAfterMs } = limiter.check(bucketKeyFor(req, apiKeyStore));

    res.on('finish', () => {
      auditLog.appendAsync({
        keyId: req.apiKey?.id || null,
        keyPrefix: req.apiKey?.keyPrefix || null,
        role: req.apiKey?.role || null,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        ip: normalizeIp(req.ip),
        durationMs: Date.now() - start,
        ...(logBodies && req.body && Object.keys(req.body).length ? { body: req.body } : {}),
      }).catch((err) => console.error('[YAWF] audit log write failed:', err.message));
    });

    if (!allowed) {
      res.set('Retry-After', String(Math.ceil(retryAfterMs / 1000)));
      return res.status(429).json({ error: 'rate limit exceeded' });
    }
    next();
  };
}

/**
 * Creates the Express app + start/stop lifecycle for the automation API.
 * `settings` is a Settings instance; `apiKeyStore`/`auditLog`/`webhookStore`
 * are their respective store instances; `dispatcher` is a WebhookDispatcher -
 * constructed by the caller (main.js) rather than here, since webhook delivery
 * (and later, dispatch() on real WhatsApp events) is independent of whether
 * the HTTP API happens to be running right now: a "test webhook" delivery or
 * an incoming message should still work while the API server is toggled off.
 * `getBridgeClient` is a `() => BridgeClient | null` accessor (not a snapshot -
 * see routes/session.js for why that distinction matters: the bridge attaches
 * later than server startup). Defaults to a function that always returns null,
 * i.e. bridge routes report 503 unless a real accessor is supplied. Further
 * bridge-dependent routers (messages/chats/contacts/groups) are added by
 * later phases.
 */
function createApiServer({ settings, apiKeyStore, auditLog, webhookStore, dispatcher, getBridgeClient = () => null, getSender = () => null }) {
  const app = express();
  // DNS-rebinding guard: when bound to loopback, only answer requests addressed to a
  // loopback name, so a web page can't reach the API through a hostname it controls.
  if (LOOPBACK.includes(settings.get('apiBindAddress'))) {
    app.use((req, res, next) => {
      const host = (req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
      if (!LOOPBACK.includes(host)) return res.status(421).json({ error: 'unexpected Host header' });
      next();
    });
  }
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (!origin) return next();
    const expected = `http://${settings.get('apiBindAddress')}:${settings.get('apiPort')}`;
    if (origin !== expected) return res.status(403).json({ error: 'unexpected Origin header' });
    next();
  });
  app.use(express.json({ limit: '100kb' }));

  const generalLimiter = new RateLimiter({ limit: settings.get('apiRateLimitPerMin'), windowMs: 60_000 });
  const messageLimiter = new RateLimiter({ limit: settings.get('apiMessageRateLimitPerMin'), windowMs: 60_000 });

  app.use('/api/v1/health', healthRouter());
  app.use('/api/v1', auditAndRateLimit(apiKeyStore, auditLog, generalLimiter, { logBodies: settings.get('apiAuditLogBodies') }));
  app.use('/api/v1/keys', keysRouter(apiKeyStore));
  app.use('/api/v1/audit', auditRouter(apiKeyStore, auditLog));
  app.use('/api/v1/webhooks', webhooksRouter(apiKeyStore, webhookStore, dispatcher));
  app.use('/api/v1/session', sessionRouter(apiKeyStore, getBridgeClient));
  app.use('/api/v1/messages', messagesRouter(apiKeyStore, messageLimiter, getSender));

  app.use((err, _req, res, _next) => {
    // body-parser errors (bad JSON, too large) carry a 4xx status: pass it through.
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.type === 'entity.parse.failed' ? 'invalid JSON body' : err.message });
    console.error('[YAWF] API server error:', err.message);
    res.status(500).json({ error: 'internal error' });
  });

  let httpServer = null;

  function start() {
    return new Promise((resolve, reject) => {
      const port = settings.get('apiPort');
      const bindAddress = settings.get('apiBindAddress');
      httpServer = app.listen(port, bindAddress);
      httpServer.once('listening', () => resolve(httpServer));
      httpServer.once('error', (err) => {
        httpServer = null;
        reject(err);
      });
    });
  }

  function stop() {
    return new Promise((resolve) => {
      if (!httpServer) return resolve();
      httpServer.close(() => {
        httpServer = null;
        resolve();
      });
    });
  }

  return { app, start, stop, messageLimiter, dispatcher };
}

module.exports = { createApiServer };
