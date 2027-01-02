'use strict';

const MAX_BODY = 16_384;
const short = (value, max) => value === null || (typeof value === 'string' && value.length <= max);

function validateBridgeEvent(type, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (type === 'session.status') {
    return ['CONNECTED', 'PAIRING', 'LOADING'].includes(data.state) ? { state: data.state } : null;
  }
  if (type !== 'message.received') return null;
  if (!short(data.id, 256) || !short(data.body, MAX_BODY) || typeof data.fromMe !== 'boolean' || typeof data.hasMedia !== 'boolean') return null;
  if (!short(data.time, 32) || !short(data.sender, 256) || !short(data.recipient, 256)) return null;
  if (data.isGroup !== null && typeof data.isGroup !== 'boolean') return null;
  if (!Array.isArray(data.mentions) || data.mentions.length > 50 || !data.mentions.every((item) => typeof item === 'string' && item.length <= 256)) return null;
  return {
    id: data.id, body: data.body, fromMe: data.fromMe, hasMedia: data.hasMedia,
    time: data.time, sender: data.sender, recipient: data.recipient,
    isGroup: data.isGroup, mentions: [...data.mentions],
  };
}

module.exports = { validateBridgeEvent };
