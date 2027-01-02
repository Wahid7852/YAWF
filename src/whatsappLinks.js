'use strict';

const WEB_ORIGIN = 'https://web.whatsapp.com';

function isWhatsAppWebUrl(raw) {
  try { return new URL(raw).origin === WEB_ORIGIN; } catch { return false; }
}

function whatsappDestination(raw) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.username || url.password) return null;
  if (url.protocol === 'http:' && ['web.whatsapp.com', 'chat.whatsapp.com', 'wa.me', 'api.whatsapp.com'].includes(url.hostname)) {
    url.protocol = 'https:';
  }
  if (isWhatsAppWebUrl(url.href)) return url.href;

  if (url.protocol === 'https:' && url.hostname === 'chat.whatsapp.com') {
    const code = url.pathname.match(/^\/([A-Za-z0-9_-]+)\/?$/)?.[1];
    return code ? `${WEB_ORIGIN}/accept?code=${encodeURIComponent(code)}` : null;
  }

  if (url.protocol === 'https:' && (url.hostname === 'wa.me' || url.hostname === 'api.whatsapp.com')) {
    const phone = url.hostname === 'wa.me' ? url.pathname.match(/^\/(\d+)\/?$/)?.[1] : url.searchParams.get('phone');
    if (!phone || !/^\+?\d+$/.test(phone)) return null;
    const target = new URL('/send', WEB_ORIGIN);
    target.searchParams.set('phone', phone);
    const text = url.searchParams.get('text');
    if (text) target.searchParams.set('text', text);
    return target.href;
  }

  if (url.protocol === 'whatsapp:') {
    const phone = url.searchParams.get('phone') || (url.hostname + url.pathname).replace(/^\/\//, '');
    if (!/^\+?\d+$/.test(phone)) return null;
    return `${WEB_ORIGIN}/send?phone=${encodeURIComponent(phone)}`;
  }
  return null;
}

module.exports = { whatsappDestination, isWhatsAppWebUrl, WEB_ORIGIN };
