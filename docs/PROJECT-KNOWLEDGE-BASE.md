# yawf // project knowledge base and audit

Reviewed 2027-01-02 against commit `9d7ae37` plus existing local changes to `package.json` and `package-lock.json`. This is a source review with local tests. Live WhatsApp behavior, packaged builds, dependency advisories, and desktop performance were not remeasured in this pass. Historical live results below come from `CONTRIBUTING.md` and `docs/automation-api.md`, not new validation.

## product and architecture

YAWF 3.2.0 is an unofficial Electron desktop client for WhatsApp Web on Linux and Windows. Its product code is plain CommonJS and browser JavaScript, with no compilation step. The app owns desktop behavior, local data, automation, and an optional bridge into the web page. WhatsApp owns message transport, login, contacts, and chat data. There is no YAWF backend.

| layer | code | responsibility |
|---|---|---|
| main process | `src/main.js` | lifecycle, windows, permissions, IPC, profiles, tray, API, scheduler, recovery |
| WhatsApp renderer | `src/preload.js` | shortcuts, privacy CSS, snippets, DOM sending, activity and error signals, IPC relay |
| page bridge | `src/bridge/{protocol,normalize,injected,client}.js` | session/QR DOM reads and open-chat incoming message events |
| local windows | `src/windows/*` | preferences, app lock, phone, schedule, dashboard, resource monitor, shortcuts |
| API | `src/api/*` | Express REST server, keys, rate limits, audit log, webhooks |
| persistence | `src/{settings,jsonFile,scheduler}.js`, API stores | JSON files and audit JSONL under Electron userData |
| packaging | `electron-builder.yml`, `.github/workflows/*`, `packaging/*` | Linux/Windows artifacts and release pipeline |
| native verification accelerator | `wasm/*`, embedded data in `preload.js` | Ed25519 verification cache and WASM optimization |

### runtime startup

1. Parse `--profile`; set a separate Electron `userData` directory for named profiles, then acquire the single-instance lock (`src/main.js`, `src/profile.js`).
2. Set Chromium flags and V8 old-space size before Electron becomes ready (`src/main.js:66-85`). The heap cap is based on *total physical RAM*, so it can be much larger than available RAM or a container limit.
3. On ready, load settings, locale, key/webhook/audit/schedule stores, register IPC, create the main sandboxed window, then start lock, periodic jobs, optional API, and tray (`src/main.js:829-897`).
4. The main window loads `https://web.whatsapp.com`, applies a Chrome-looking user agent, grants selected permissions, and installs crash/offline recovery (`src/main.js:367-469`).
5. The sandboxed preload runs beside WhatsApp Web. The page cannot directly require Node or call Electron IPC. The optional page bridge is injected into the page's main world after load and relays through DOM custom events and preload IPC (`src/main.js:224-253`, `src/preload.js:658-670`).

### message send path

`POST /api/v1/messages` or the scheduler calls `sendWhatsAppMessage`, which serializes requests in `sendChain`. `BridgeClient` sends an ID-correlated IPC call to the main renderer preload. The preload searches the visible chat list by exact normalized title, clicks the result with main-process input events, rejects an existing composer draft, inserts text, presses Enter, and treats an empty composer as confirmation (`src/main.js:596-603`, `src/preload.js:419-455`). This is UI automation. It is sensitive to WhatsApp markup, locale, list virtualization, focus, and changes in send behavior. Empty composer is evidence of submission to the page, not server delivery or recipient receipt.

Scheduled messages persist in `scheduled.json`. `takeDue` marks pending items as sending; items more than ten minutes late become missed. Completed records are capped at 50. On restart, records left sending become failed in memory. No delivery reconciliation exists (`src/scheduler.js`).

### optional session and incoming-message bridge

`apiBridgeEnabled` is separate from `apiEnabled`. The injected script identifies QR and login state from DOM signals and watches only the currently open conversation. It normalizes message ID, position, text, media heuristic, and timestamp, then emits `message.received` to the main process for webhook dispatch (`src/bridge/injected.js`, `src/bridge/normalize.js`). It does not capture other chats, reliable sender/group identity, or all media types. It uses a per-injection token for result/event filtering. The token is in the page's main world, so it distinguishes stale bridge instances but is not a secret from page JavaScript. Treat page-produced event data as untrusted.

### state and trust boundaries

| boundary | existing control | practical limit |
|---|---|---|
| remote page to Node | `sandbox: true`, `contextIsolation: true`, no exposed context bridge in main window | preload still observes and acts on DOM; page navigation origin must be exact |
| renderer to privileged IPC | trusted `webContents.id` set | protects against other windows, but every trusted renderer has broad access to handlers unless each handler narrows sender |
| page bridge to main | sender ID, token, event allowlist, JSON round trip | page can inspect its token; payload schema/size is not constrained |
| API client to local account | hashed API keys, roles, optional IPv4 allowlists, rate limits | keys grant send/read actions; remote bind uses plain HTTP; same-origin browser controls need separate validation |
| webhooks to external service | configured URL, HMAC of body, retries | custom URL can target local/private networks; retries are volatile and unbounded concurrency is possible |
| app lock | `WebContentsView` overlay and passphrase throttle | hides UI; does not encrypt userData or pause API and scheduled sends |

### local data

Electron stores WhatsApp cookies, IndexedDB, cache, and site state inside each profile's userData. YAWF adds `settings.json`, `scheduled.json`, `api-keys.json`, `webhooks.json`, `api-audit.jsonl` with rotated backups, and electron-log files. `writeJsonAtomic` uses a same-directory temp file and rename with mode 0600 for new files. `user.css` uses a shared path under appData (`yawf/user.css`) across profiles. Backups and prior files can retain older permissions; that needs inspection on actual installations. See `PRIVACY.md` for user-facing retention details.

### technologies and dependency map

- Electron supplies Chromium, Node, sandboxed preloads, `BrowserWindow`, `WebContentsView`, permissions, notifications, tray, desktop capture, and session persistence. Its Chromium version follows the installed Electron package. A dependency bump can change DOM rendering, permission API behavior, preload restrictions, media capture, and process memory.
- Express 5 provides the local JSON HTTP API. Middleware order is Host guard, JSON parser, health route, general limiter/audit, then authenticated routers (`src/api/server.js`).
- Node `crypto` implements API keys, scrypt app-lock hashes, random IDs, and webhook HMACs. `fs` persists JSON/JSONL synchronously in main process.
- `electron-builder` packages source, icons, installer formats, and fuses. The configured fuses disable run-as-node, Node options, and inspect in packaged builds and require app code from asar (`electron-builder.yml`).
- `electron-log` persists main-process diagnostics. `tweetnacl` is a development dependency used for the Ed25519 differential tests; the packaged optimization is embedded in the preload with the checked-in WASM source/binary.
- CI uses Node 22/24 on Linux and Windows for build checks. Release uses Node 22 and publishes GitHub assets when `release` receives a push. The release workflow has write permission and creates a release, so it is an external publication path.

### compatibility and regression history

The project records several real failures in `CONTRIBUTING.md`: Vulkan on some Wayland/Mesa combinations crashed the packaged AppImage; icons were absent from packaged builds; reading `webContents.id` after close crashed the main process; zoom changed click coordinates; virtualized chat rows invalidated stored row/index navigation state; region screenshot selection could be cancelled; some locale spellchecker codes were unavailable. Existing mitigations are the Vulkan feature disable, icon inclusion, captured ID before close, zoom-aware input coordinates, stateless row lookup, cancellation handling, and supported-locale lookup.

Future regressions should be checked at these seams: Electron upgrades against Wayland and Windows media permissions; WhatsApp DOM selectors and `execCommand` against a real account; page zoom and virtualized chat navigation; locale-dependent aria labels; packaged asar preload and WASM loading; tray/DBus host availability; and release artifact contents. The source has no benchmark baseline. Performance claims below are mechanisms to measure, not measured regressions.

### performance model

Major costs are WhatsApp Web's own sync and rendering, full reload, DOM scans in preload/bridge, main-process synchronous JSON writes, and process metrics polling. The app polls resource totals every five seconds, scheduled items every ten seconds, app-lock idle every fifteen seconds, and memory/idle state every minute (`src/main.js:303-327, 848-854`). Preload checks for an in-page error every five seconds and the bridge debounces full-document selector scans by 300 ms after body mutations. Sustained mutation activity can postpone a debounced scan indefinitely; bursts can still cause expensive document scans. The Ed25519 cache/WASM optimization alters WhatsApp's main-world verification path and needs correctness and cache/memory measurements after Electron/WhatsApp changes.

Measure cold start, first QR/chat ready, idle CPU and RSS by process, chat scroll latency, message send latency, bridge-on versus bridge-off idle CPU, reload count, and scheduler lateness. Compare installed builds, not only `npm start`. Log Electron/Chromium version, OS, display server, profile age, chat size, and whether calls/media are active. A process working set is not V8 heap, so `rendererMemoryMb` cannot by itself prove JS heap growth (`src/main.js:296-300`).

See `docs/PERFORMANCE.md` for the historical regression record and repeatable comparison protocol. No new packaged-app performance regression is confirmed by this source audit.

## audit // actionable findings

This audit is source-first. Severity describes observed code paths; deployment-dependent effects are marked for validation. The status below reflects the current worktree, including follow-up fixes.

### high priority

- `src/main.js:400-425`: **resolved in this worktree, pending desktop validation**. A prefix check accepted lookalike hostnames for navigation. Link routing now uses exact URL origins, and permission checks compare exact origins. Test hostile redirects and lookalike hosts in a packaged desktop build.
- `src/main.js`, display media handler: **fixed in source, desktop validation pending**. Requests now require the WhatsApp origin, top frame, and user gesture, then a source choice or system picker. Test actual calls and cancellation on Wayland and Windows. Electron 45 routes screen capture through the separate `display-capture` permission.
- `src/main.js`, API transition: **fixed in source**. API restarts are serialized, settings IPC waits for them, and the dashboard displays listen failures. A real rapid-toggle desktop test remains useful.
- `src/preload.js`, send path: **partly fixed**. Visible duplicate chat titles are rejected; the target is checked again before submission; API and scheduler say `submitted`, not delivered. WhatsApp still exposes no stable chat identity in this DOM path, so duplicates outside the rendered list and a cleared composer remain uncertain. A logged-in integration test is required before claiming delivery correctness.
- `src/scheduler.js`: **fixed in source**. Interrupted `sending` items persist as `unknown` and are never automatically retried. Timeout/reload results are also marked unknown. Test a real renderer crash during submission before relying on this for important messages.

### medium priority

- `src/preload.js` and `src/bridge/validateEvent.js`: **fixed in source**. Page events are projected to expected fields in preload and validated again in main with bounded strings and known states.
- `src/api/webhooks/*`: **partly fixed**. HTTPS is required except for loopback HTTP; custom reserved headers and redirects are rejected; in-flight deliveries are capped at 20. Private IP literals, DNS rebinding, and per-destination policy remain open if admin keys are shared or remote API binding is enabled.
- `src/api/auditLog.js` and `src/api/server.js`: **partly fixed**. HTTP auditing uses a bounded asynchronous queue and errors are caught. Rotation still uses synchronous filesystem calls and a sudden process exit can lose queued entries.
- `src/api/server.js`: **fixed in source**. Host and browser Origin guards run before routes. Isolated HTTP tests cover foreign origins.
- `src/settings.js`: **fixed for active numeric settings**. Port, rate limits, zoom, idle values, snippets, and bind address now validate on write and load. More complex `windowState` objects still rely on restore-time checks.
- `src/api/webhooks/webhookStore.js`: **fixed in source**. Invalid and reserved header names are rejected case-insensitively.
- `src/api/rateLimit.js`: **bounded** at 5,000 buckets. Timestamp arrays still have linear per-key filtering, but per-key rate limits cap their size.
- `src/jsonFile.js`: **partly fixed**. Temp names are unique. Rename remains visibility-atomic but is not power-loss durable without file and directory sync.
- `src/main.js:66-71, 291-315`: **performance**. The 40% total-RAM V8 cap and 1.5 GB working-set reload threshold are static heuristics. On low-memory or constrained systems they can cause GC pressure or fail to reload when heap pressure is real; a reload itself is expensive. Measure heap and memory pressure by platform, then tune with a bounded, configurable policy.
- `src/preload.js:43-146`: **performance / correctness**. The signature cache can retain 50,000 entries and serializes the full set into `localStorage` on save. This can stall the renderer and consume storage quota as it fills. Measure hit rate, serialized size, save latency, and WhatsApp updates; cap by bytes and consider incremental persistence or a smaller limit.

### lower priority and maintenance debt

- `src/main.js:215-220`: user CSS is read asynchronously on every load and inserted without removing prior insertion keys; check repeated same-document loads for duplicate rules and handle destroyed webContents before insertion.
- `src/main.js`: bridge state now clears on reinjection and disable; add a timestamp if the dashboard needs freshness.
- `src/screenshot.js`: uses a private temp directory and a 20 MiB file cap; PNG dimensions are checked before Electron decodes the capture.
- `src/api/routes/messages.js`: immediate text now shares the scheduler's 4,000-character cap; a shared schema and stable error codes remain desirable.
- `src/api/routes/session.js`: QR timeouts now return 502; no-QR remains 404.
- `src/api/webhooks/dispatcher.js`: concurrency is capped, but there is no durable queue or shutdown drain. Capacity overflow is recorded as failed.
- `src/main.js:623-804`: one IPC registration function owns settings, lock, sending, automation, screenshots, navigation, and metrics. Split by domain after the trust checks are centralized; narrow each handler to the window that needs it.
- `src/preload.js`: bridge protocol strings remain duplicated because sandboxed preloads cannot require project modules; `src/bridge/protocol.test.js` now checks consistency.
- `packaging/aur/PKGBUILD:3`: AUR recipe remains at 3.1.0 while package metadata says 3.2.0. Update version and checksum when publishing; keep package release metadata in sync.
- `RELEASING.md`: the pre-release checklist now includes lint and tests. Artifact verification still requires actual CI/package output.

## audit coverage and next validation

Reviewed source paths: startup, navigation, permissions, IPC, settings, persistence, scheduler, send bridge, injected message observer, API auth/routing/rate limit, webhook validation/delivery, audit log, packaging, CI/release, README/privacy/contributor notes. The local Node suite passed 178/178 and ESLint passed in a network-disabled sandbox. An unpacked package build reached packaging but was blocked because Electron 45.7.0 was not cached and the sandbox could not fetch it. The audit did not exercise a logged-in WhatsApp account, OS screen-picker, real packaging, Windows, Wayland, remote API binding, or dependency advisory lookup. No claim here exhausts those surfaces.

Recommended verification order: (1) exact-origin navigation and display-capture controls with isolated fixtures; (2) API restart races and UI status; (3) send identity and submission semantics against a disposable account; (4) scheduler crash states; (5) webhook destination and concurrency policy; (6) performance baseline on packaged builds. Use dummy data for API/security checks and no live messaging during automated tests.

### link handling added in this worktree

`src/whatsappLinks.js` maps `web.whatsapp.com` URLs, `chat.whatsapp.com/<invite>` group links, `wa.me/<phone>`, `api.whatsapp.com/send?phone=...`, and `whatsapp:` phone links to WhatsApp Web routes in the current window. New-window clicks, ordinary navigation, context-menu Open link, and URL command-line arguments use this router. Newly built Linux packages advertise HTTP and HTTPS and Preferences can register YAWF as their default handler while saving the previous browser. Unsupported web URLs launch that browser directly. The older AUR 3.1.0 recipe deliberately remains unchanged until a new release artifact and checksum exist. Windows packages register the schemes, but the OS may require the user to select YAWF in Default apps. No current-machine association was changed inside this workspace sandbox. The group mapping uses WhatsApp Web's observed `/accept?code=` route and needs a logged-in desktop validation.

The link audit also caught an Electron 45 API mismatch: `will-navigate` now carries its URL on the event details object. The handler now reads `details.url` and intercepts off-origin server redirects with `will-redirect`. This is source-verified against Electron's current API docs and still needs a packaged navigation test.

## developer map

- `npm start` launches Electron; `npm test` runs Node's test runner; `npm run lint` runs ESLint; `npm run pack` produces an unpacked build. Existing `node_modules` is local; do not assume a clean install was verified.
- Add pure tests near their modules (`*.test.js`). Existing suites cover settings, profile, lock, scheduling, snippets, bridge normalization/client, API/auth/key stores/rate limits/webhooks, screenshots, and Ed25519 cache behavior. They do not replace end-to-end WhatsApp or packaged desktop tests.
- For a DOM selector change, record the WhatsApp Web state, locale, version/date, actual markup, and the user-visible before/after. Avoid relying on virtualized row positions or synthetic JS clicks.
- For a new IPC handler, identify the exact sender window, privilege, input schema, and lower-trust path. A trusted webContents ID alone is broad authorization.
- For any new persistent field, define validation, migration, privacy impact, corruption recovery, and atomic-write behavior.
- For release changes, inspect the actual artifact contents, fuses, icons, preload loading, and protocol registration. The release workflow publishes directly from the `release` branch.
