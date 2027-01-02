'use strict';

const BOOL_FIELDS = ['ctrlEnterToSend', 'closeToTray', 'startMinimized', 'autostart', 'apiEnabled', 'apiBridgeEnabled', 'privacyBlur', 'privacyBlurOnFocusLoss', 'lockOnHide'];
const NUMBER_FIELDS = ['idleReloadHours', 'apiPort', 'appLockIdleMinutes'];

async function init() {
  const dict = await window.__yawfApplyI18n();
  const settings = await window.yawf.getSettings();

  for (const key of BOOL_FIELDS) {
    const el = document.getElementById(key);
    el.checked = !!settings[key];
    el.addEventListener('change', () => window.yawf.setSetting(key, el.checked));
  }

  for (const key of NUMBER_FIELDS) {
    const el = document.getElementById(key);
    el.value = settings[key];
    el.addEventListener('change', () => {
      // clamp to the input's own min/max: empty or out-of-range text must not reach settings
      const n = Math.min(Number(el.max), Math.max(Number(el.min), Math.round(Number(el.value)) || 0));
      el.value = n;
      window.yawf.setSetting(key, n);
    });
  }

  const snippets = document.getElementById('snippets');
  document.getElementById('makeDefault').addEventListener('click', async () => {
    const status = document.getElementById('defaultBrowserStatus');
    try {
      const result = await window.yawf.makeDefault();
      status.textContent = result.needsManualSelection
        ? dict['prefs.links.manual']
        : dict['prefs.links.enabled'].replace('{browser}', result.browser);
    } catch (err) {
      status.textContent = String(err.message || err);
    }
  });
  snippets.value = settings.snippets || '';
  snippets.addEventListener('change', () => window.yawf.setSetting('snippets', snippets.value));

  const cur = document.getElementById('lockCurrent');
  const next = document.getElementById('lockNext');
  const msg = document.getElementById('lockMsg');
  const say = (key, fallback) => {
    msg.textContent = dict[key] || fallback;
  };
  const explain = (res, okKey, okText) => {
    if (res.ok) say(okKey, okText);
    else if (res.error === 'wrong') say('prefs.lockWrong', 'current passphrase is wrong');
    else say('prefs.lockShort', 'too short');
    if (res.ok) cur.value = next.value = '';
  };
  document.getElementById('lockSet').addEventListener('click', async () => {
    explain(await window.yawf.setLock(cur.value, next.value), 'prefs.lockSaved', 'saved');
  });
  document.getElementById('lockRemove').addEventListener('click', async () => {
    explain(await window.yawf.removeLock(cur.value), 'prefs.lockRemoved', 'lock removed');
  });
}

init();
