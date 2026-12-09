'use strict';

let dict = {};
const t = (key, fallback) => dict[key] || fallback;

function toLocalInputValue(ms) {
  const d = new Date(ms - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

async function refresh() {
  const items = await window.yawf.list();
  const rows = document.getElementById('rows');
  rows.textContent = '';
  if (items.length === 0) {
    const tr = rows.insertRow();
    const td = tr.insertCell();
    td.className = 'empty';
    td.textContent = t('schedule.empty', 'Nothing scheduled');
    return;
  }
  for (const it of items) {
    const tr = rows.insertRow();
    tr.insertCell().textContent = new Date(it.sendAt).toLocaleString();
    const who = tr.insertCell();
    who.textContent = `${it.chat}: ${it.text.length > 60 ? `${it.text.slice(0, 60)}...` : it.text}`;
    const st = tr.insertCell();
    st.className = `status ${it.status}`;
    st.textContent = it.error ? `${it.status} (${it.error})` : it.status;
    const act = tr.insertCell();
    if (it.status === 'pending') {
      const b = document.createElement('button');
      b.className = 'quiet';
      b.textContent = t('schedule.cancel', 'Cancel');
      b.addEventListener('click', async () => {
        await window.yawf.cancel(it.id);
        refresh();
      });
      act.appendChild(b);
    }
  }
}

async function init() {
  dict = await window.__yawfApplyI18n();
  const ctx = await window.yawf.getContext();
  document.getElementById('chat').value = ctx || '';
  document.getElementById('when').value = toLocalInputValue(Date.now() + 60 * 60 * 1000);
  document.getElementById('go').addEventListener('click', async () => {
    const msg = document.getElementById('msg');
    msg.textContent = '';
    try {
      await window.yawf.add({
        chat: document.getElementById('chat').value,
        text: document.getElementById('text').value,
        sendAt: new Date(document.getElementById('when').value).getTime(),
      });
      document.getElementById('text').value = '';
      refresh();
    } catch (err) {
      msg.textContent = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    }
  });
  refresh();
  setInterval(() => !document.hidden && refresh(), 5000);
}

init();
