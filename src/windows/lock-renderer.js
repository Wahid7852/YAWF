'use strict';

let dict = {};
let timer = null;

function say(text) {
  document.getElementById('msg').textContent = text;
}

function countdown(ms) {
  clearInterval(timer);
  let left = Math.ceil(ms / 1000);
  const tick = () => {
    if (left <= 0) {
      clearInterval(timer);
      say('');
      return;
    }
    say((dict['lock.wait'] || 'try again in {s}s').replace('{s}', left));
    left -= 1;
  };
  tick();
  timer = setInterval(tick, 1000);
}

async function init() {
  dict = await window.__yawfApplyI18n();
  const pass = document.getElementById('pass');
  document.getElementById('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await window.yawf.unlock(pass.value);
    pass.value = '';
    if (res.ok) return;
    if (res.waitMs) countdown(res.waitMs);
    else say(dict['lock.wrong'] || 'wrong passphrase');
    pass.focus();
  });
}

init();
