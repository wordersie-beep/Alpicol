# VoltHelm — Project State

**Version:** 1.0.0 · **Date:** 2026-08-01
Phases 0–4 complete + full audit/rebuild of the app layer. TDT write, JK write
and JBD password change remain blocked pending hardware verification.

## Stack
Capacitor 6 · React 18 · TypeScript (strict) · Tailwind 3.4 · Vite 5 · Vitest + jsdom +
Testing Library · Playwright.
Bundle id `com.worders.volthelm`. Platforms `ios/`, `android/` scaffolded (build on
MacBook: `npx cap open ios`). Web/PWA deploy target: Netlify (`netlify.toml` ready,
CSP + cache headers configured).

## Layout
- `core/` — pure TS, zero UI deps. Unchanged in 1.0 apart from the `detect.ts` fix.
  `model.ts`, `detect.ts`, `protocols/{types,tdt,jbd,jk,victron-adv,renogy}.ts`,
  `crypto/aes.ts`, `settings.ts` (29-setting model incl. `charging` + snapshots +
  BackupStore), `safety.ts` (per-chemistry hard bounds, cross-field rules, charging
  setpoint ladder), `write-session.ts` (backup→validate→write→read-back, rollback),
  `profiles.ts` (curated profiles + audit engine + profileSelfCheck),
  `bench-jbd.ts` / `bench-renogy.ts` (register banks speaking real frames).
- `src/app/` — `router.ts` (typed hash router with params), `TabBar.tsx`,
  `ErrorBoundary.tsx`.
- `src/design/tokens.css` — all colour/elevation/motion tokens, light + dark, as CSS
  custom properties in `R G B` form so Tailwind alpha modifiers work.
- `src/state/` — `fleet.ts` (**the** device registry: one transport + adapter +
  profile per device, created once), `settingsStore.ts` (shared reactive settings
  cache over the write pipeline), `health.ts` (audit derivation + scan progress),
  `telemetry.ts` (single ticking feed), `theme.ts`.
- `src/components/` — `ui/` (Panel, Button, Pill, Segmented, Switch, Sheet, Toast,
  Skeleton, EmptyState, Icon set), `charts/` (NetChart, HourBars, Sparkline,
  CellBars, BusRail).
- `src/screens/` — Helm, Devices, Device, DeviceSettings, Health, Scanner.
- `core/__tests__/` 113 tests · `src/__tests__/` 52 tests — **165 total**.
- `tools/` — `shots.mjs` (screens + states, both themes, reduced-motion assertion),
  `verify.mjs` (48 functional checks), `render-icons.mjs`.

## Key decisions
- One file per protocol behind `ProtocolDriver`; settings write behind
  `SettingsAdapter` — BLE transport drops in without touching UI.
- **`src/state/fleet.ts` is the single source of truth for the fleet.** Screens never
  construct a transport. In 0.9 the same four devices were described in three places,
  which is how the Device screen ended up claiming "TDT" while Configure opened the
  JBD pipeline.
- **One shared settings cache.** Every surface that reads or writes device settings
  goes through `settingsStore`, so the Health screen, the device settings screen and
  the home badge cannot disagree. Backups are shared too — a snapshot taken by a fix
  on the Health screen is roll-back-able from the device settings screen.
- Safety layer non-negotiable: hard-clamped ranges per chemistry, cross-field
  validation, auto-backup BEFORE any write, read-back after, one-tap rollback,
  double-confirm for critical params.
- Renogy verified against TWO independent sources: cyrils/renogy-bt (transport, CRC,
  charging-info offsets, GATT ffd0/ffd1 + fff0/fff1, name prefixes) and
  wildmountainfarms/solarthing (E-register map). Voltage setpoints raw = 0.1 V;
  setpoints editable only with battery type = User (5) — audit flags presets. Renogy
  read-back is a genuine re-read; the Modbus 0x06 echo is ignored.
- Profiles are curated, NOT AI (v1). Every profile value must pass `validateWrite`
  against the profile itself (`profileSelfCheck`, unit-tested). Audit severities:
  danger (outside chemistry walls) / warn (deviates) / info (unreadable).
- JBD: `dsgoc` stored NEGATIVE (S16, 10 mA); some firmwares use 100 mA units —
  read-back verify catches it on real hardware. JBD password change deferred
  (registers not verifiable in public sources) — factory-default warning banner
  shipped instead.
- TDT write NOT shipped: no public register documentation. `HiLink` unlock (char
  0xFFFA) in `gatt.unlock`. Capture plan: iPhone BT logging profile + macOS
  PacketLogger while the vendor app writes.
- Victron: read-only tier, no write promises.
- Design language is instrumentation, not dashboard decoration: silkscreen legends,
  monospace for every measured value, one signature element (the energy bus rail).
  The 0.5→0.6 decision to keep the hero data-only stands — no vehicle illustration.

## Protocol status
| Protocol | Detect | Read | Write | Tests |
|---|---|---|---|---|
| TDT (WattCycle) | mfr 54976 / HS02* | ✅ 0x8C+0x8D (+HiLink unlock) | ⛔ pending capture | 12 ✅ |
| JBD/Xiaoxiang | names+OUI+ff00 | ✅ 0x03+0x04 | ✅ full | 31 ✅ |
| Victron adv | 0x02E1 + 0x10 | ✅ shunt+MPPT | — (Tier 3) | 13 ✅ |
| Renogy BT-1/BT-2 | name prefixes | ✅ charging info 0x0100×34w | ✅ E-registers | 11 ✅ |
| JK/Jikong | mfr 0x0B65/0x4B4A + JK-* | ✅ 0x96 cell + 0x97 dev-info | ⛔ deferred: verify on hw | 33 ✅ |
| *registry* | `detectProtocol` reaches all five | — | — | 7 ✅ |

## Verified this release
`npm run verify` — typecheck clean, 165/165 tests, production build.
`npm run e2e` — 48/48 functional checks against the real build in Chromium.
`npm run shots` — 28 screenshots, no console errors, reduced-motion assertion passes.
Entry chunk 55 kB (18.8 kB gz), React vendor chunk 141 kB (45 kB gz), CSS 60 kB (21 kB gz).

## Open tasks (next: Phase 5 — automations + kiosk)
0. JK write support: verify 0x99 register writes read-back on real JK hardware, then
   flip `capabilities.write`.
1. Wire real BLE (`@capacitor-community/bluetooth-le`): scanner → `detect.ts`,
   Transport over notify/write chars (incl. TDT `unlock`, Renogy ffd1/fff1). Only
   `src/state/fleet.ts` changes — screens are already transport-agnostic.
2. **WattCycle bench** — verify TDT read constants via nRF Connect, capture vendor-app
   writes (PacketLogger) → fill TDT write registers → flip `capabilities.write`. Also
   verify JBD password registers → enable password change (banner already in UI).
3. Renogy DC-DC (DCC): confirm the same E-register map on hardware before enabling
   writes for the `dcdc` kind; add a current-limit setting after the wiring-gauge prompt.
4. Phase 5: automations engine (`core/automations.ts`), card constructor, 3 templates,
   Android foreground service, kiosk mode with grid editor.
5. Register domain volthelm.app.
6. Later: SQLite history ring buffer + SQLite BackupStore, RevenueCat.

## Commands
```
npm run verify                          # typecheck + tests + build
npx vite preview --port 4173 &
npm run e2e                             # functional checks
npm run shots                           # screenshots (shots/)
npm run icons                           # re-render icons from SVG
npx cap sync                            # push build into ios/ and android/
```
Deploy: push to Netlify (`netlify.toml` handles redirects, CSP and caching).
