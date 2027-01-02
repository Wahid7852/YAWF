'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { whatsappDestination, isWhatsAppWebUrl } = require('./whatsappLinks');

test('routes WhatsApp web, group, phone, and custom scheme links into the app', () => {
  assert.equal(whatsappDestination('https://web.whatsapp.com/accept?code=abc'), 'https://web.whatsapp.com/accept?code=abc');
  assert.equal(whatsappDestination('https://chat.whatsapp.com/AbC123'), 'https://web.whatsapp.com/accept?code=AbC123');
  assert.equal(whatsappDestination('http://chat.whatsapp.com/AbC123'), 'https://web.whatsapp.com/accept?code=AbC123');
  assert.equal(whatsappDestination('https://wa.me/1234567890?text=hello'), 'https://web.whatsapp.com/send?phone=1234567890&text=hello');
  assert.equal(whatsappDestination('https://api.whatsapp.com/send?phone=1234567890'), 'https://web.whatsapp.com/send?phone=1234567890');
  assert.equal(whatsappDestination('whatsapp://send?phone=1234567890'), 'https://web.whatsapp.com/send?phone=1234567890');
});

test('rejects lookalike origins and unsupported links', () => {
  for (const url of ['https://web.whatsapp.com.evil.test/', 'https://chat.whatsapp.com.evil.test/abc', 'https://chat.whatsapp.com/abc/extra', 'https://wa.me/not-a-phone', 'https://example.org/']) {
    assert.equal(whatsappDestination(url), null, url);
  }
});

test('checks the exact WhatsApp Web origin for navigation and permissions', () => {
  assert.equal(isWhatsAppWebUrl('https://web.whatsapp.com/send?phone=123'), true);
  assert.equal(isWhatsAppWebUrl('https://web.whatsapp.com.evil.test/'), false);
  assert.equal(isWhatsAppWebUrl('http://web.whatsapp.com/'), false);
  assert.equal(isWhatsAppWebUrl('not a URL'), false);
});
