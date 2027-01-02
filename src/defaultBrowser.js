'use strict';

const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs');
const path = require('node:path');

const execFileAsync = promisify(execFile);
const DESKTOP_IDS = ['yawf.desktop', 'io.github.wahid7852.YAWF.desktop'];

function installedDesktopId() {
  const dirs = [path.join(process.env.XDG_DATA_HOME || path.join(process.env.HOME || '', '.local/share'), 'applications'), '/usr/local/share/applications', '/usr/share/applications'];
  for (const id of DESKTOP_IDS) {
    for (const dir of dirs) {
      try {
        const source = fs.readFileSync(path.join(dir, id), 'utf8');
        const mimeTypes = source.match(/^MimeType=(.*)$/m)?.[1].split(';') || [];
        if (mimeTypes.includes('x-scheme-handler/http') && mimeTypes.includes('x-scheme-handler/https')) return id;
      } catch { /* try another installed entry */ }
    }
  }
  throw new Error('install an updated YAWF package before making it the web link handler');
}

function validDesktopId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9._-]+\.desktop$/.test(id) && !DESKTOP_IDS.includes(id);
}

async function currentHandler(scheme, exec = execFileAsync) {
  const { stdout } = await exec('xdg-mime', ['query', 'default', `x-scheme-handler/${scheme}`]);
  return stdout.trim();
}

async function registerAsDefault(settings, app, exec = execFileAsync, desktopId = null) {
  if (process.platform === 'win32') {
    const previous = await app.getApplicationInfoForProtocol('https://example.org');
    if (previous.path && previous.path !== process.execPath) settings.set('externalBrowserPath', previous.path);
    if (!settings.get('externalBrowserPath')) throw new Error('set another browser as default before choosing YAWF');
    app.setAsDefaultProtocolClient('http');
    app.setAsDefaultProtocolClient('https');
    return { browser: previous.name, needsManualSelection: !app.isDefaultProtocolClient('https') || !app.isDefaultProtocolClient('http') };
  }
  if (process.platform !== 'linux') throw new Error('system link registration is unavailable on this platform');
  desktopId ||= installedDesktopId();
  const previous = await currentHandler('https', exec);
  const saved = validDesktopId(previous) ? previous : settings.get('externalBrowserDesktopId');
  if (!validDesktopId(saved)) throw new Error('set a browser as the https handler before choosing YAWF');
  settings.set('externalBrowserDesktopId', saved);
  await exec('xdg-mime', ['default', desktopId, 'x-scheme-handler/http', 'x-scheme-handler/https']);
  if (await currentHandler('https', exec) !== desktopId || await currentHandler('http', exec) !== desktopId) {
    throw new Error('desktop did not select YAWF for both web link schemes');
  }
  return { browser: saved };
}

function openInPreviousBrowser(url, settings, spawnImpl = spawn) {
  if (process.platform === 'win32') {
    const browserPath = settings.get('externalBrowserPath');
    if (!browserPath || !path.isAbsolute(browserPath) || !browserPath.toLowerCase().endsWith('.exe')) throw new Error('previous browser is not configured');
    const child = spawnImpl(browserPath, [url], { detached: true, stdio: 'ignore' });
    child.on('error', (err) => console.error('[YAWF] browser launch failed:', err.message));
    child.unref();
    return;
  }
  const browser = settings.get('externalBrowserDesktopId');
  if (!validDesktopId(browser)) throw new Error('previous browser is not configured');
  const child = spawnImpl('gtk-launch', [browser, url], { detached: true, stdio: 'ignore' });
  child.on('error', (err) => console.error('[YAWF] browser launch failed:', err.message));
  child.unref();
}

module.exports = { registerAsDefault, openInPreviousBrowser, validDesktopId, installedDesktopId };
