# yawf // performance and regression record

Reviewed 2027-01-02. This record separates measurements from risks. The current worktree has no repeatable packaged-app baseline, and this audit did not run a logged-in WhatsApp session. No new end-to-end performance regression is confirmed.

## known historical regressions and fixes

| area | evidence | current mitigation | recheck |
|---|---|---|---|
| cold-start signature verification | `src/preload.js` records a prior profile at roughly 115 seconds of single-core CPU for ~22,000 ADV-key signature checks; commits `8dc1551`, `18f14ca`, `631322b` added cache and WASM fast paths | pure-function cache, WASM verification, fallback to WhatsApp JS for uncertain results | warm/cold start on the same profile, with and without the fast path, after WhatsApp or Electron updates |
| Wayland AppImage GPU crash | `CONTRIBUTING.md` records a packaged AppImage abort on a Vulkan/Mesa path | `src/main.js` disables Vulkan feature paths while retaining GL acceleration | launch packaged AppImage on affected Wayland/Mesa combinations after Electron upgrades |
| chat navigation with zoom and virtualized rows | `CONTRIBUTING.md` records failed clicks and row drift before `ed6e4cf` and `f1d5af2` | zoom-aware input coordinates, stateless selected-row lookup | long chat list, non-100% zoom, rapid navigation |
| avoidable cold reload | `src/main.js` comments explain that a reload forces a full WhatsApp sync | idle reload requires both elapsed idle time and working set above 1.5 GiB | record reload frequency, startup/ready time, memory before and after |

## current risk register

| priority | mechanism | what would prove a regression | change policy |
|---|---|---|---|
| high | WhatsApp DOM or crypto implementation changes invalidate cached/WASM assumptions | error counts, fallback rate, cold start CPU, signature difftests, user-visible chat failures | keep correctness fallback; compare same profile and build before tuning |
| medium | 50,000-entry signature cache serializes to `localStorage` on a timer in the renderer | cache byte size and save-task duration increasing, visible input delay | cap by measured byte budget or move persistence off the hot path |
| medium | V8 old-space cap is 40% of physical RAM and idle reload uses working set, not JS heap | GC pauses, OOM, high RSS, repeated cold reloads on constrained systems | tune against measured heap/working set by platform |
| medium | bridge body mutation observer debounces whole-document scans | bridge-on idle CPU above bridge-off, delayed session/message events during continuous mutation | schedule bounded scans and profile selectors |
| medium | WhatsApp message sending uses 35 ms sleeps and DOM polling | submission latency or timeout growth after UI changes | verify against a logged-in account and count selector failures |
| low | resource tooltip and polling | idle CPU or wakeups attributable to 5-second metrics polling | sample less often if profiling shows material cost |

## measurement protocol

Use one packaged build, one profile snapshot, and the same machine for A/B comparisons. Record OS, display server, Electron/Chromium versions, RAM, profile age, chat/contact count, bridge state, API state, and whether media/calls are active. Run at least five cold starts and five warm starts; report median and worst case. Capture time to visible QR/chat, first usable input, CPU seconds, per-process RSS, GC pauses if available, idle CPU for ten minutes, chat scroll/navigation latency, and send submission latency. Compare the previous released artifact to the candidate artifact. Do not use the Node test suite duration as an app benchmark.

The 2027-01-02 verification ran 178 unit/integration tests successfully in an isolated sandbox. Those tests verify behavior and WASM equivalence, not app performance. A packaged build was attempted offline but stopped because the Electron 45.7.0 binary was not cached. No performance verdict should be inferred from that failure.
