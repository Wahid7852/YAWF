'use strict';

const { app, BrowserWindow, ipcMain, shell, clipboard, nativeImage, Menu, desktopCapturer, screen, WebContentsView, Notification, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const crypto = require('node:crypto');

const { parseProfileArg, applyProfileUserDataPath } = require('./profile');
const { Settings } = require('./settings');
const { hashPassphrase, verifyPassphrase, AttemptThrottle } = require('./appLock');
const { windowBackground } = require('./windows/theme');
const { createTray } = require('./tray');
const { attachContextMenu } = require('./contextMenu');
const { createPreferencesWindow } = require('./windows/preferencesWindow');
const { createPhoneDialog } = require('./windows/phoneDialog');
const { createShortcutsWindow } = require('./windows/shortcutsWindow');
const { createResourceMonitor } = require('./windows/resourceMonitor');
const { createApiDashboard } = require('./windows/apiDashboardWindow');
const { createScheduleDialog } = require('./windows/scheduleWindow');
const { ScheduleStore } = require('./scheduler');
const { parseSnippets } = require('./snippets');
const { captureScreenshot } = require('./screenshot');
const { createI18n } = require('./i18n');
const { ApiKeyStore } = require('./api/apiKeyStore');
const { AuditLog } = require('./api/auditLog');
const { WebhookStore } = require('./api/webhooks/webhookStore');
const { WebhookDispatcher } = require('./api/webhooks/dispatcher');
const { BridgeClient } = require('./bridge/client');
const { whatsappDestination, isWhatsAppWebUrl, WEB_ORIGIN } = require('./whatsappLinks');
const { registerAsDefault, openInPreviousBrowser } = require('./defaultBrowser');
const { IPC_CALL, IPC_RESULT, IPC_EVENT, ALLOWED_PUSH_EVENTS } = require('./bridge/protocol');
const { validateBridgeEvent } = require('./bridge/validateEvent');

const WHATSAPP_URL = WEB_ORIGIN;
const ICON_DIR = path.join(__dirname, '..', 'build', 'icons');
// appData is ~/.config on Linux, %APPDATA% on Windows, ~/Library/Application Support on macOS.
const USER_CSS_PATH = path.join(app.getPath('appData'), 'yawf', 'user.css');
const REMOTE_FLAGS = ['--show', '--hide', '--refresh', '--quit'];

let PROFILE_NAME = 'default';
try {
  PROFILE_NAME = parseProfileArg(process.argv);
  applyProfileUserDataPath(app, PROFILE_NAME);
} catch (err) {
  console.error(err.message);
  app.quit();
  process.exit(1);
}

// Persistent log (<userData>/logs/main.log, rotated) + uncaught-error capture. An
// installed app has no terminal, so without this a user's crash leaves nothing to read.
const log = require('electron-log/main');
log.initialize();
log.errorHandler.startCatching({ showDialog: false });
Object.assign(console, log.functions);

// Windows: without this, notifications and the taskbar show "electron.app.YAWF" instead of YAWF.
if (process.platform === 'win32') app.setAppUserModelId('io.github.wahid7852.YAWF');

const gotLock = app.requestSingleInstanceLock({ profile: PROFILE_NAME });
if (!gotLock) {
  app.quit();
  process.exit(0);
}

// Mirrors the C++ app's RAM-relative WebKit memory-pressure tuning: cap the
// renderer's V8 old-space at 40% of physical RAM instead of leaving it
// unbounded, so a heavy group-chat session degrades into GC pressure rather
// than slowly eating the whole machine. Must be set before app is ready.
const maxOldSpaceMb = Math.max(512, Math.floor((os.totalmem() / (1024 * 1024)) * 0.4));
app.commandLine.appendSwitch('js-flags', `--max-old-space-size=${maxOldSpaceMb}`);

// Vulkan-via-Wayland GPU-process crash: on some Mesa/compositor combos Chromium
// repeatedly fails to launch the GPU process over Vulkan and eventually hard-aborts
// the whole browser process ("GPU process isn't usable. Goodbye."). GL acceleration
// stays on - only the Vulkan path is cut, which is what Chromium's own warning
// suggests when it logs the incompatibility.
app.commandLine.appendSwitch('disable-features', 'Vulkan,VulkanFromANGLE,DefaultANGLEVulkan');

// Trim background Chromium services this single-site wrapper never uses - fewer
// background threads/network requests at idle, smaller resident set.
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-sync');
app.commandLine.appendSwitch('disable-default-apps');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disable-breakpad');

// Every ipcMain handler below is reachable only from windows we created
// (see registerIpc/trustWindow). That includes mainWindow: its preload (isolated
// world) legitimately calls these channels, while the WhatsApp Web page itself
// (main world) has no contextBridge exposure and no nodeIntegration, so it has
// no way to call ipcRenderer at all. This set is belt-and-suspenders: it means a future
// mistake (e.g. someone adding a contextBridge to the main window, or a
// dialog window navigating somewhere unexpected) fails closed instead of
// silently granting IPC access to untrusted content.
const trustedWebContentsIds = new Set();
function trustWindow(win) {
  // Capture the id before it's used in the 'closed' handler - by the time that
  // event fires, win.webContents is already destroyed, so reading .id from it
  // then throws "Object has been destroyed" (this crashed every window close
  // with an uncaught-exception dialog until caught by an actual close test).
  const id = win.webContents.id;
  trustedWebContentsIds.add(id);
  win.on('closed', () => trustedWebContentsIds.delete(id));
  return win;
}
function handleTrusted(channel, fn) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!trustedWebContentsIds.has(event.sender.id)) {
      console.error(`[YAWF] rejected untrusted IPC: ${channel}`);
      throw new Error('untrusted sender');
    }
    return fn(event, ...args);
  });
}
function onTrusted(channel, fn) {
  ipcMain.on(channel, (event, ...args) => {
    if (!trustedWebContentsIds.has(event.sender.id)) {
      console.error(`[YAWF] rejected untrusted IPC: ${channel}`);
      return;
    }
    fn(event, ...args);
  });
}

// A DELIBERATELY separate, narrower trust check from trustedWebContentsIds above -
// the bridge relay channels below carry data that originated in the WhatsApp Web
// page's main world (relayed by preload), so they get their own token-gated tier
// instead of the full IPC surface. This
// name is intentionally different from handleTrusted/onTrusted so a reviewer never
// mistakes this for the same, stronger trust tier those grant to YAWF's own windows.
function onFromMainWindow(channel, fn) {
  ipcMain.on(channel, (event, ...args) => {
    if (!mainWindow || event.sender.id !== mainWindow.webContents.id) return;
    fn(event, ...args);
  });
}

let mainWindow = null;
let tray = null;
let settings = null;
let i18n = null;
let quitting = false;
let reloadTimer = null;
let reloadBackoffMs = 2000;
let idleCheckInterval = null;
let lastActivity = Date.now();
let pendingDeepLinkUrl = null;
let lockView = null; // WebContentsView overlay while the app is locked
const lockThrottle = new AttemptThrottle();

let apiKeyStore = null;
let auditLog = null;
let webhookStore = null;
let webhookDispatcher = null;
let apiServer = null;
let apiTransition = Promise.resolve();
let apiServerError = null;

let scheduleStore = null;
let sendClient = null;
let sendChain = Promise.resolve(); // sends run strictly one at a time
let scheduleContextChat = '';

let bridgeToken = null;
let bridgeClient = null;
let bridgeSessionState = null;

function chromeUserAgent() {
  const os_ = {
    win32: 'Windows NT 10.0; Win64; x64',
    darwin: 'Macintosh; Intel Mac OS X 10_15_7',
  }[process.platform] ?? 'X11; Linux x86_64';
  return `Mozilla/5.0 (${os_}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
}

function openPhoneChat(win, phone) {
  win.loadURL(`${WHATSAPP_URL}/send?phone=${encodeURIComponent(phone)}`);
}

// CLI remote control against an already-running instance: `yawf --show|--hide|--refresh|--quit`
// (elecwhat does this via D-Bus; argv-over-single-instance-lock covers the same scripting use
// case - a shell alias or status-bar button - without adding a D-Bus surface to audit).
function handleRemoteCommand(argv) {
  const flag = argv.find((a) => REMOTE_FLAGS.includes(a));
  if (!flag || !mainWindow) return false;
  switch (flag) {
    case '--show':
      mainWindow.show();
      mainWindow.focus();
      break;
    case '--hide':
      mainWindow.hide();
      break;
    case '--refresh':
      mainWindow.loadURL(WHATSAPP_URL);
      break;
    case '--quit':
      quitting = true;
      app.quit();
      break;
  }
  return true;
}

function injectUserCss(win) {
  fs.readFile(USER_CSS_PATH, 'utf8', (err, css) => {
    if (err || !css.trim()) return;
    if (win.isDestroyed() || win.webContents.isDestroyed()) return;
    win.webContents.insertCSS(css).catch(() => {});
  });
}

// Builds the source string run in the WhatsApp Web page's own main world via
// executeJavaScript (NOT preload's isolated world - see the trust-boundary
// comment on onFromMainWindow above). protocol.js and normalize.js are plain
// CommonJS modules main.js/preload.js also require() normally; here their
// source text is concatenated ahead of injected.js and the whole thing wrapped
// in an IIFE that takes the per-launch token as its only parameter, since
// injected.js is never require()'d and has no other way to receive it.
function buildBridgeSource(token) {
  const dir = path.join(__dirname, 'bridge');
  const parts = [
    fs.readFileSync(path.join(dir, 'protocol.js'), 'utf8'),
    fs.readFileSync(path.join(dir, 'normalize.js'), 'utf8'),
    fs.readFileSync(path.join(dir, 'injected.js'), 'utf8'),
  ];
  return `(function (YAWF_BRIDGE_TOKEN) {\n${parts.join('\n;\n')}\n})(${JSON.stringify(token)});`;
}

// Injects the Store bridge into the WhatsApp Web page. Gated behind
// apiBridgeEnabled (default off) - see docs/automation-api.md for the current,
// deliberately narrow scope (session status/QR via DOM signals, not WhatsApp's
// internal webpack Store) and its unverified-against-a-live-account caveat.
function injectBridge(win) {
  if (!settings.get('apiBridgeEnabled')) return;
  bridgeClient?.rejectAll('page reloaded, bridge re-injecting');
  bridgeSessionState = null;
  bridgeToken = crypto.randomBytes(16).toString('hex');
  bridgeClient = new BridgeClient({
    send: (payload) => win.webContents.send(IPC_CALL, { ...payload, token: bridgeToken }),
  });
  win.webContents.executeJavaScript(buildBridgeSource(bridgeToken)).catch((err) => {
    console.error('[YAWF] bridge injection failed:', err.message);
  });
}

function handleArgvForDeepLink(argv) {
  const destination = argv.map(whatsappDestination).find(Boolean);
  if (!destination) return;
  if (mainWindow) {
    mainWindow.loadURL(destination);
    mainWindow.show();
    mainWindow.focus();
  } else {
    pendingDeepLinkUrl = destination;
  }
}

function handleExternalWebLink(argv) {
  const link = argv.find((arg) => /^https?:\/\//i.test(arg));
  if (!link || whatsappDestination(link)) return false;
  try {
    openInPreviousBrowser(link, settings);
  } catch (err) {
    console.error('[YAWF] external link handoff failed:', err.message);
    dialog.showErrorBox('browser handoff failed', `${err.message}\n\n${link}`);
  }
  return true;
}

function scheduleReload(reason) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  clearTimeout(reloadTimer);
  console.warn(`[YAWF] recovering (${reason}); retry in ${reloadBackoffMs}ms`);
  reloadTimer = setTimeout(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.loadURL(WHATSAPP_URL);
  }, reloadBackoffMs);
  reloadBackoffMs = Math.min(reloadBackoffMs * 2, 60000);
}

let lastBadgeCount = -1;
function updateBadgeFromTitle(title) {
  const match = title.match(/^\((\d+)\)/);
  const count = match ? parseInt(match[1], 10) : 0;
  if (count === lastBadgeCount) return; // title changes constantly; only act on a real change
  lastBadgeCount = count;
  if (tray) tray.setUnreadCount(count);
  if (process.platform === 'linux') app.setBadgeCount(count);
}

// A reload forces WhatsApp Web through a full cold boot + re-sync, the single
// most CPU-expensive thing the app does. Only pay that when the heap has
// actually grown, not on every idle stretch.
// ponytail: fixed threshold, make it a setting if 1.5GB is wrong for someone.
const IDLE_RELOAD_MIN_MB = 1536;
function rendererMemoryMb() {
  if (!mainWindow || mainWindow.isDestroyed()) return 0;
  const pid = mainWindow.webContents.getOSProcessId();
  const m = app.getAppMetrics().find((p) => p.pid === pid);
  return m ? m.memory.workingSetSize / 1024 : 0;
}

function startIdleWatch() {
  clearInterval(idleCheckInterval);
  idleCheckInterval = setInterval(() => {
    const hours = settings.get('idleReloadHours');
    if (!hours || hours <= 0) return;
    const idleMs = Date.now() - lastActivity;
    // audible = call or voice note playing; a reload would drop it.
    if (mainWindow?.webContents.isCurrentlyAudible()) return;
    if (idleMs >= hours * 3600 * 1000 && rendererMemoryMb() >= IDLE_RELOAD_MIN_MB) {
      lastActivity = Date.now();
      scheduleReload(`idle for ${hours}h, resetting JS heap`);
    }
  }, 60 * 1000);
}

let resourceTooltipInterval = null;
function startResourceTooltip() {
  clearInterval(resourceTooltipInterval);
  resourceTooltipInterval = setInterval(() => {
    if (!tray) return;
    const metrics = app.getAppMetrics();
    const totalMb = Math.round(metrics.reduce((sum, m) => sum + m.memory.workingSetSize, 0) / 1024);
    const totalCpu = metrics.reduce((sum, m) => sum + m.cpu.percentCPUUsage, 0);
    tray.setResourceSummary(`${totalMb}MB, ${totalCpu.toFixed(0)}% CPU`);
  }, 5000);
}

// Chromium's spellchecker only ships dictionaries for a fixed set of BCP-47
// codes, and passing one it doesn't recognize to setSpellCheckerLanguages
// throws rather than degrading gracefully - a real bug seen in a competing
// Electron WhatsApp client, which crash-loops on region variants like en-IN
// that aren't in that list. Check availableSpellCheckerLanguages first and
// only ask for what's actually there, falling back to the bare language
// (en-IN -> en) and then en-US, instead of trusting the OS locale blindly.
function applySpellCheckerLanguage(win) {
  const session = win.webContents.session;
  const available = session.availableSpellCheckerLanguages || [];
  const osLocale = app.getLocale();
  if (available.includes(osLocale)) {
    session.setSpellCheckerLanguages([osLocale]);
    return;
  }
  const bareLang = osLocale.split('-')[0];
  const match = available.find((l) => l === bareLang || l.startsWith(`${bareLang}-`));
  session.setSpellCheckerLanguages([match || 'en-US']);
}

// Restores the last window bounds, but only if they still land on a connected
// display (a saved position on an unplugged monitor would open off-screen).
function restoredBounds() {
  const st = settings.get('windowState');
  if (!st || ![st.x, st.y, st.width, st.height].every(Number.isFinite)) return { width: 1200, height: 800 };
  const onScreen = screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return st.x < a.x + a.width - 50 && st.x + st.width > a.x + 50 && st.y < a.y + a.height - 50 && st.y > a.y - 50;
  });
  return onScreen ? { x: st.x, y: st.y, width: st.width, height: st.height } : { width: st.width, height: st.height };
}

function saveWindowState(win) {
  if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
  settings.set('windowState', { ...win.getNormalBounds(), maximized: win.isMaximized() });
}

function createMainWindow() {
  const win = new BrowserWindow({
    ...restoredBounds(),
    show: !settings.get('startMinimized'),
    icon: path.join(ICON_DIR, '256x256.png'),
    title: 'YAWF',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      spellcheck: true,
      // Let Chromium throttle timers/rAF when hidden in the tray - real-time
      // message delivery still comes over the WebSocket, unaffected by this.
      backgroundThrottling: true,
    },
  });

  if (settings.get('windowState')?.maximized) win.maximize();
  let stateTimer = null;
  const saveSoon = () => {
    clearTimeout(stateTimer);
    stateTimer = setTimeout(() => saveWindowState(win), 800);
  };
  for (const ev of ['resize', 'move', 'maximize', 'unmaximize']) win.on(ev, saveSoon);
  win.on('close', () => {
    clearTimeout(stateTimer);
    saveWindowState(win);
  });

  const openLink = (url) => {
    const destination = whatsappDestination(url);
    if (destination) {
      win.loadURL(destination);
      win.show();
      win.focus();
    } else if (/^https?:\/\//.test(url)) {
      if (settings.get(process.platform === 'win32' ? 'externalBrowserPath' : 'externalBrowserDesktopId')) openInPreviousBrowser(url, settings);
      else if (!app.isDefaultProtocolClient(new URL(url).protocol.slice(0, -1))) shell.openExternal(url);
      else dialog.showErrorBox('browser handoff failed', `set a previous browser in yawf preferences before opening external links\n\n${url}`);
    } else if (/^(mailto|tel):/i.test(url)) {
      shell.openExternal(url);
    }
  };
  attachContextMenu(win, i18n.t, { Menu, clipboard, openLink });
  win.webContents.setUserAgent(chromeUserAgent());
  win.webContents.setZoomFactor(settings.get('zoomFactor'));
  applySpellCheckerLanguage(win);
  win.loadURL(WHATSAPP_URL);

  // Route supported WhatsApp links back into this window; other web links use the system browser.
  win.webContents.on('will-navigate', (details) => {
    const url = details.url;
    if (isWhatsAppWebUrl(url)) return;
    details.preventDefault();
    openLink(url);
  });
  win.webContents.on('will-redirect', (details) => {
    if (!details.isMainFrame || isWhatsAppWebUrl(details.url)) return;
    details.preventDefault();
    openLink(details.url);
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    openLink(url);
    return { action: 'deny' };
  });

  // Grant only to WhatsApp Web itself: a cross-origin iframe inside the page must not
  // inherit the microphone/notification grants.
  const ALLOWED_PERMISSIONS = ['notifications', 'media', 'display-capture', 'clipboard-sanitized-write'];
  const fromWhatsApp = isWhatsAppWebUrl;
  win.webContents.session.setPermissionRequestHandler((_wc, permission, callback, details) => {
    callback(ALLOWED_PERMISSIONS.includes(permission) && fromWhatsApp(details?.requestingUrl));
  });
  win.webContents.session.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
    return ALLOWED_PERMISSIONS.includes(permission) && fromWhatsApp(`${requestingOrigin}/`);
  });

  // Screen share in calls: Electron rejects getDisplayMedia without a handler.
  // On Wayland desktopCapturer goes through the PipeWire portal (system picker).
  win.webContents.session.setDisplayMediaRequestHandler((req, callback) => {
    if (!fromWhatsApp(req.securityOrigin) || !req.frame || req.frame !== req.frame.top || !req.userGesture) {
      callback(null);
      return;
    }
    desktopCapturer
      .getSources({ types: ['screen', 'window'] })
      .then(async (sources) => {
        if (!sources.length) return callback(null);
        const { response } = await dialog.showMessageBox(win, {
          type: 'question',
          title: 'Share screen or window',
          message: 'Choose what to share with WhatsApp',
          buttons: [...sources.map((source) => source.name), 'Cancel'],
          defaultId: sources.length,
          cancelId: sources.length,
          noLink: true,
        });
        callback(response < sources.length && req.frame && !req.frame.isDestroyed() ? { video: sources[response] } : null);
      })
      .catch(() => callback(null));
  }, { useSystemPicker: true });

  win.on('close', (e) => {
    if (!quitting && settings.get('closeToTray')) {
      e.preventDefault();
      win.hide();
    }
  });
  for (const ev of ['resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) win.on(ev, fitLockView);
  for (const ev of ['hide', 'minimize']) win.on(ev, () => settings.get('lockOnHide') && lockApp());
  // Keep the tray's Show/Hide label honest however the window got shown or hidden.
  for (const ev of ['show', 'hide']) win.on(ev, () => tray?.rebuildMenu());

  win.webContents.on('did-finish-load', () => {
    // The offline page also fires this; resetting then would defeat the backoff.
    if (fromWhatsApp(win.webContents.getURL())) reloadBackoffMs = 2000;
    injectUserCss(win);
    injectBridge(win);
  });
  // Electron has no beforeunload dialog: if WhatsApp Web's handler objects, the
  // unload is silently cancelled and app.quit() just doesn't happen. Seen once
  // with --quit. Never let the page veto a quit the user asked for.
  win.webContents.on('will-prevent-unload', (e) => {
    if (quitting) e.preventDefault();
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    scheduleReload(`renderer gone: ${details.reason}`);
  });
  win.webContents.on('did-fail-load', (_e, code, _desc, _url, isMainFrame) => {
    // -3 = aborted (superseded navigation). Subframe failures (an ad/embed iframe) must
    // not reload the whole app.
    if (code === -3 || !isMainFrame) return;
    // A blank window with no network is useless (and fails catalog checks).
    win.loadFile(path.join(__dirname, 'offline.html'));
    scheduleReload(`load failed (${code})`);
  });
  win.webContents.on('page-title-updated', (_e, title) => updateBadgeFromTitle(title));

  return win;
}

function toggleWindow() {
  if (!mainWindow) return;
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    mainWindow.show();
    mainWindow.focus();
  }
  tray?.rebuildMenu();
}

// What renderers may see: never the passphrase hash.
function publicSettings() {
  const { appLock, ...rest } = settings.getAll();
  return { ...rest, appLockSet: !!appLock, snippetMap: parseSnippets(rest.snippets) };
}

function broadcastSettings() {
  mainWindow?.webContents.send('settings:changed', publicSettings());
}

// --- app lock: an overlay view the page cannot reach or remove ---
function fitLockView() {
  if (!lockView || !mainWindow || mainWindow.isDestroyed()) return;
  const { width, height } = mainWindow.getContentBounds();
  lockView.setBounds({ x: 0, y: 0, width, height });
}

function lockApp() {
  if (lockView || !settings.get('appLock') || !mainWindow || mainWindow.isDestroyed()) return;
  lockView = new WebContentsView({
    webPreferences: { preload: path.join(__dirname, 'windows', 'lockPreload.js'), contextIsolation: true, sandbox: true },
  });
  lockView.setBackgroundColor(windowBackground());
  trustedWebContentsIds.add(lockView.webContents.id);
  mainWindow.contentView.addChildView(lockView);
  fitLockView();
  lockView.webContents.loadFile(path.join(__dirname, 'windows', 'lock.html'));
  lockView.webContents.focus();
  // Dialogs (prefs, API dashboard...) must not stay reachable behind the overlay.
  for (const w of BrowserWindow.getAllWindows()) if (w !== mainWindow) w.close();
  tray?.rebuildMenu();
}

function unlockApp() {
  if (!lockView) return;
  const view = lockView;
  lockView = null;
  trustedWebContentsIds.delete(view.webContents.id);
  mainWindow?.contentView.removeChildView(view);
  view.webContents.close();
  mainWindow?.webContents.focus();
  tray?.rebuildMenu();
}

function openPreferencesWindow() {
  if (lockView) return null;
  return trustWindow(createPreferencesWindow(mainWindow, i18n));
}
function openPhoneDialog() {
  if (lockView) return null;
  return trustWindow(createPhoneDialog(mainWindow, i18n));
}
function openShortcutsWindow() {
  if (lockView) return null;
  return trustWindow(createShortcutsWindow(mainWindow, i18n));
}
function openResourceMonitor() {
  if (lockView) return null;
  return trustWindow(createResourceMonitor(mainWindow, i18n));
}
function openScheduleDialog() {
  if (lockView) return null;
  return trustWindow(createScheduleDialog(mainWindow, i18n));
}
function openApiDashboard() {
  if (lockView) return null;
  return trustWindow(createApiDashboard(mainWindow, i18n));
}

// Stops any running API server instance. Safe to call whether or not one is running.
async function stopApiServer() {
  if (!apiServer) return;
  await apiServer.stop();
  apiServer = null;
}

// (Re)starts the API server to match current settings - called on startup and
// whenever apiEnabled/apiPort/apiBindAddress change. A failed listen() (e.g.
// EADDRINUSE from a second --profile sharing the default port) must not take
// the rest of the app down with it, same spirit as the tray-creation try/catch.
async function applyApiServerSettings() {
  await stopApiServer();
  apiServerError = null;
  if (!settings.get('apiEnabled')) return;
  if (!['127.0.0.1', 'localhost', '::1'].includes(settings.get('apiBindAddress'))) {
    console.warn('[YAWF] API bound to a non-loopback address over plain HTTP: keys travel unencrypted');
  }
  // Lazy: keeps express + its dep tree off the startup path when the API is off (the default).
  const { createApiServer } = require('./api/server');
  const server = createApiServer({
    settings,
    apiKeyStore,
    auditLog,
    webhookStore,
    dispatcher: webhookDispatcher,
    // Accessor, not a snapshot: bridgeClient is only set later, from
    // did-finish-load, well after this server is constructed - see
    // routes/session.js's comment for why capturing the value here directly
    // would permanently see today's (pre-bridge) null.
    getBridgeClient: () => bridgeClient,
    getSender: () => (mainWindow && !mainWindow.isDestroyed() ? { send: sendWhatsAppMessage, scheduleStore } : null),
  });
  try {
    await server.start();
    apiServer = server;
  } catch (err) {
    apiServerError = err.message;
    console.error('[YAWF] API server failed to start:', err.message);
  }
}

function startApiServerIfEnabled() {
  apiTransition = apiTransition.then(applyApiServerSettings, applyApiServerSettings);
  return apiTransition;
}

// Drives the open WhatsApp page to send a message (see preload's sendMessage). Serialized:
// two overlapping sends would fight over the same search box and composer.
function sendWhatsAppMessage(msg) {
  const run = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return Promise.reject(new Error('main window is not available'));
    return sendClient.call('send', msg);
  };
  const result = sendChain.then(run, run);
  sendChain = result.catch(() => {});
  return result;
}

function notify(body) {
  if (Notification.isSupported()) new Notification({ title: 'YAWF', body }).show();
}

async function runDueScheduled() {
  for (const item of scheduleStore.takeDue()) {
    try {
      await sendWhatsAppMessage({ chat: item.chat, text: item.text });
      scheduleStore.finish(item.id, { ok: true });
      notify(i18n.t('schedule.submitted', { chat: item.chat }));
    } catch (err) {
      const unknown = /timed out|page reloaded|send not confirmed|renderer/i.test(err.message);
      scheduleStore.finish(item.id, { ok: false, unknown, error: err.message });
      notify(i18n.t(unknown ? 'schedule.unknown' : 'schedule.failed', { chat: item.chat, error: err.message }));
    }
  }
}

function registerIpc() {
  handleTrusted('i18n:get-dict', () => i18n.dict);
  handleTrusted('settings:get-all', () => publicSettings());
  handleTrusted('links:make-default', async () => {
    const result = await registerAsDefault(settings, app);
    if (result.needsManualSelection && process.platform === 'win32') shell.openExternal('ms-settings:defaultapps');
    return result;
  });
  handleTrusted('settings:set', async (_e, key, value) => {
    // The passphrase hash only changes through lock:set / lock:remove, which check the old passphrase.
    if (key === 'appLock') throw new Error('appLock is not settable here');
    settings.set(key, value);
    if (key === 'autostart') app.setLoginItemSettings({ openAtLogin: !!value });
    if (['apiEnabled', 'apiPort', 'apiBindAddress'].includes(key)) await startApiServerIfEnabled();
    if (key === 'apiBridgeEnabled') {
      // injectBridge() only runs from did-finish-load, so flip it on/off immediately
      // by reloading rather than leaving the change to take effect on the next
      // otherwise-triggered reload (crash recovery, idle reset, manual refresh).
      bridgeClient?.rejectAll('bridge disabled');
      if (!value) bridgeClient = null;
      bridgeSessionState = null;
      mainWindow?.loadURL(WHATSAPP_URL);
    }
    broadcastSettings();
    return publicSettings();
  });

  handleTrusted('lock:unlock', (e, passphrase) => {
    if (!lockView || e.sender.id !== lockView.webContents.id) return { ok: false };
    const waitMs = lockThrottle.waitMs();
    if (waitMs > 0) return { ok: false, waitMs };
    if (verifyPassphrase(passphrase, settings.get('appLock'))) {
      lockThrottle.succeed();
      unlockApp();
      return { ok: true };
    }
    lockThrottle.fail();
    return { ok: false, waitMs: lockThrottle.waitMs() };
  });
  handleTrusted('lock:set', (_e, { current, next } = {}) => {
    const existing = settings.get('appLock');
    if (existing && !verifyPassphrase(current, existing)) return { ok: false, error: 'wrong' };
    if (typeof next !== 'string' || next.length < 4) return { ok: false, error: 'short' };
    settings.set('appLock', hashPassphrase(next));
    broadcastSettings();
    tray?.rebuildMenu();
    return { ok: true };
  });
  handleTrusted('lock:remove', (_e, { current } = {}) => {
    const existing = settings.get('appLock');
    if (existing && !verifyPassphrase(current, existing)) return { ok: false, error: 'wrong' };
    settings.set('appLock', '');
    broadcastSettings();
    tray?.rebuildMenu();
    return { ok: true };
  });
  onTrusted('lock-now', lockApp);

  // Send engine: results come back from the page's preload (main window only, id-correlated).
  onFromMainWindow('send:result', (_e, msg) => sendClient?.handleResult(msg));
  // Real keys for the composer (Enter, Shift+Enter, Backspace): its editor ignores execCommand for
  // newlines and deletes, and only trusted input events get through.
  onTrusted('simulate-key', (_e, { key, ctrl, shift } = {}) => {
    const keyCode = { Enter: 'Return', Backspace: 'Backspace' }[key];
    if (!keyCode || !mainWindow) return;
    const modifiers = [ctrl && 'control', shift && 'shift'].filter(Boolean);
    const wc = mainWindow.webContents;
    wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
    if (key === 'Enter') wc.sendInputEvent({ type: 'char', keyCode: '\r', modifiers });
    wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
  });
  onTrusted('open-schedule', (_e, chatTitle) => {
    scheduleContextChat = typeof chatTitle === 'string' ? chatTitle.slice(0, 200) : '';
    openScheduleDialog();
  });
  handleTrusted('schedule:context', () => scheduleContextChat);
  handleTrusted('schedule:list', () => scheduleStore.list());
  handleTrusted('schedule:add', (_e, item) => scheduleStore.add(item || {}));
  handleTrusted('schedule:cancel', (_e, id) => scheduleStore.cancel(id));

  handleTrusted('api:get-status', () => ({
    enabled: settings.get('apiEnabled'),
    bridgeEnabled: settings.get('apiBridgeEnabled'),
    port: settings.get('apiPort'),
    bindAddress: settings.get('apiBindAddress'),
    running: !!apiServer,
    error: apiServerError,
    sessionState: bridgeSessionState,
  }));
  handleTrusted('api:list-keys', () => apiKeyStore.list());
  handleTrusted('api:create-key', (_e, fields) => apiKeyStore.create(fields || {}));
  handleTrusted('api:revoke-key', (_e, id) => apiKeyStore.revoke(id));
  handleTrusted('api:remove-key', (_e, id) => apiKeyStore.remove(id));
  handleTrusted('api:list-webhooks', () => webhookStore.list());
  handleTrusted('api:create-webhook', (_e, fields) => webhookStore.create(fields || {}));
  handleTrusted('api:update-webhook', (_e, id, patch) => webhookStore.update(id, patch || {}));
  handleTrusted('api:remove-webhook', (_e, id) => webhookStore.remove(id));
  handleTrusted('api:test-webhook', (_e, id) =>
    webhookDispatcher.deliverTest(id, 'message.received', {
      sender: 'test',
      body: 'this is a test delivery from YAWF',
      isGroup: false,
      fromMe: false,
    })
  );
  handleTrusted('api:get-audit', (_e, opts) => ({ entries: auditLog.read(opts || {}) }));

  // Bridge relay - see onFromMainWindow's comment above for why this is a
  // separate, narrower trust tier than handleTrusted/onTrusted. Everything
  // arriving here is treated as data, never as a command: the token gate
  // rejects anything not echoed from OUR OWN injected script instance, and a
  // JSON round-trip on push-event data defeats prototype-pollution-shaped
  // payloads by discarding any live object graph in favor of plain data.
  onFromMainWindow(IPC_RESULT, (_e, msg) => {
    if (!msg || msg.token !== bridgeToken) return;
    bridgeClient?.handleResult(msg);
  });
  onFromMainWindow(IPC_EVENT, (_e, msg) => {
    if (!msg || msg.token !== bridgeToken) return;
    if (!ALLOWED_PUSH_EVENTS.includes(msg.type)) return;
    const data = validateBridgeEvent(msg.type, msg.data);
    if (!data) return;
    if (msg.type === 'session.status') {
      bridgeSessionState = data.state;
    } else {
      try {
        webhookDispatcher.dispatch(msg.type, data);
      } catch (err) {
        // One bad webhook record must never become an uncaught main-process exception.
        console.error('[YAWF] webhook dispatch failed:', err.message);
      }
    }
  });
  handleTrusted('clipboard:read-image', () => {
    const img = clipboard.readImage();
    return img.isEmpty() ? null : img.toDataURL();
  });
  handleTrusted('screenshot:capture', async () => {
    const buf = await captureScreenshot({ clipboard }).catch(() => null);
    if (!buf) return null;
    return nativeImage.createFromBuffer(buf).toDataURL();
  });
  onTrusted('activity', () => {
    lastActivity = Date.now();
  });
  onTrusted('whatsapp-error-detected', () => scheduleReload('in-page error screen detected'));

  handleTrusted('zoom:set', (_e, factor) => {
    if (!Number.isFinite(factor)) return settings.get('zoomFactor');
    const clamped = Math.min(3, Math.max(0.5, factor));
    settings.set('zoomFactor', clamped);
    mainWindow?.webContents.setZoomFactor(clamped);
    return clamped;
  });
  onTrusted('window:toggle-fullscreen', () => {
    if (mainWindow) mainWindow.setFullScreen(!mainWindow.isFullScreen());
  });
  // WhatsApp Web's React click handlers ignore synthetic clicks dispatched
  // from page/preload JS (element.click(), dispatchEvent(new MouseEvent(...)))
  // - confirmed by hand while building chat navigation/search shortcuts. Real
  // input events (the same path physical hardware takes) do work, so preload
  // computes the target element's coordinates and asks main to inject a real
  // click via sendInputEvent, rather than trying to click from page JS.
  onTrusted('simulate-click', (_e, { x, y } = {}) => {
    if (!mainWindow || !Number.isFinite(x) || !Number.isFinite(y)) return;
    // x/y are CSS px from getBoundingClientRect; sendInputEvent wants DIP, which differ by the page zoom.
    const zoom = mainWindow.webContents.getZoomFactor();
    const point = { x: Math.round(x * zoom), y: Math.round(y * zoom) };
    mainWindow.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...point });
    mainWindow.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...point });
  });
  onTrusted('open-phone-dialog', openPhoneDialog);
  onTrusted('open-shortcuts', openShortcutsWindow);
  onTrusted('open-resource-monitor', openResourceMonitor);
  onTrusted('open-api-dashboard', openApiDashboard);
  onTrusted('open-preferences', openPreferencesWindow);
  handleTrusted('metrics:get', () => app.getAppMetrics());
  handleTrusted('phone-dialog:submit', (_e, rawPhone) => {
    const phone = String(rawPhone ?? '').replace(/[^\d+]/g, '');
    if (!mainWindow || !phone) return;
    openPhoneChat(mainWindow, phone);
    mainWindow.show();
    mainWindow.focus();
  });
}

// Belt and braces for every web contents we ever create: no <webview>, and only the main
// window may navigate (our dialogs are fixed local pages, they never need to).
app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (e) => e.preventDefault());
  contents.on('will-navigate', (e) => {
    if (!mainWindow || contents.id !== mainWindow.webContents.id) e.preventDefault();
  });
});

app.on('second-instance', (_e, argv) => {
  if (handleRemoteCommand(argv)) return;
  if (handleExternalWebLink(argv)) return;
  if (mainWindow) {
    mainWindow.show();
    mainWindow.focus();
  }
  handleArgvForDeepLink(argv);
});

app.on('open-url', (e, url) => {
  e.preventDefault();
  handleArgvForDeepLink([url]);
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  settings = new Settings(app.getPath('userData'));
  if (handleExternalWebLink(process.argv)) {
    app.quit();
    return;
  }
  i18n = createI18n(app.getLocale());
  app.setAsDefaultProtocolClient('whatsapp');

  const userDataDir = app.getPath('userData');
  apiKeyStore = new ApiKeyStore(userDataDir);
  auditLog = new AuditLog(userDataDir);
  webhookStore = new WebhookStore(userDataDir);
  webhookDispatcher = new WebhookDispatcher({ webhookStore });
  scheduleStore = new ScheduleStore(userDataDir);
  sendClient = new BridgeClient({ send: (p) => mainWindow?.webContents.send('send:call', p), timeoutMs: 45_000 });

  registerIpc();

  mainWindow = trustWindow(createMainWindow());
  lastActivity = Date.now();
  startIdleWatch();
  setInterval(() => {
    const minutes = settings.get('appLockIdleMinutes');
    if (!minutes || lockView || !settings.get('appLock')) return;
    if (mainWindow?.webContents.isCurrentlyAudible()) return; // a call or voice note is playing
    if (Date.now() - lastActivity >= minutes * 60_000) lockApp();
  }, 15_000);
  setInterval(() => runDueScheduled().catch((err) => console.error('[YAWF] schedule run failed:', err.message)), 10_000);
  lockApp(); // launch lock, no-op unless a passphrase is set
  startApiServerIfEnabled();

  // Tray creation touches icon files and a DBus-backed StatusNotifierItem, both of
  // which can fail for reasons outside our control (missing bundled asset, no SNI
  // host on the session bus). That must never take the rest of startup down with it.
  try {
    tray = createTray({
      iconDir: ICON_DIR,
      t: i18n.t,
      onToggleWindow: toggleWindow,
      onRefresh: () => mainWindow?.loadURL(WHATSAPP_URL),
      onPreferences: openPreferencesWindow,
      onOpenPhoneDialog: openPhoneDialog,
      onShortcuts: openShortcutsWindow,
      onResourceMonitor: openResourceMonitor,
      onApiDashboard: openApiDashboard,
      isApiEnabled: () => !!settings.get('apiEnabled'),
      onToggleApi: () => {
        settings.set('apiEnabled', !settings.get('apiEnabled'));
        startApiServerIfEnabled();
        tray?.rebuildMenu();
      },
      onSchedule: openScheduleDialog,
      onLock: lockApp,
      isLockAvailable: () => !!settings.get('appLock') && !lockView,
      onQuit: () => {
        quitting = true;
        app.quit();
      },
      isWindowVisible: () => !!mainWindow?.isVisible(),
    });
    startResourceTooltip();
  } catch (err) {
    console.error('[YAWF] tray unavailable:', err.message);
  }

  if (pendingDeepLinkUrl) {
    mainWindow.loadURL(pendingDeepLinkUrl);
    pendingDeepLinkUrl = null;
  } else {
    if (!handleExternalWebLink(process.argv)) handleArgvForDeepLink(process.argv);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) mainWindow = trustWindow(createMainWindow());
    else toggleWindow();
  });
});

app.on('before-quit', () => {
  quitting = true;
});

app.on('window-all-closed', () => {
  // Tray keeps the app alive by design (closeToTray); only fully quit via tray/menu Quit.
  if (process.platform !== 'darwin' && quitting) app.quit();
});
