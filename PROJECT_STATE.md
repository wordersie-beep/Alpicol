# VoltHelm — Project State

**Version:** 1.5.0 · **Date:** 2026-08-04
Phases 0–4 complete + audit/rebuild of the app layer (1.0.0) + full RU/EN
localisation (1.1.0) + durable backups and the GATT transport layer (1.2.0) +
dynamic registry and honest empty states (1.3.0) + the live device path
(1.4.0): scan, pair, connection lifecycle, forget + WCAG AA accessibility
(1.5.0): contrast, tap targets, names, headings, focus.

**Where the honest line is:** every path to a real device is now written and
unit-tested — discovery, pairing, the connection state machine with backoff,
per-device link state in the UI, and forgetting — but **no live device has ever
been connected**. Nothing above the plugin boundary has met hardware. The app
says so rather than implying otherwise: in a browser the scanner states that
Bluetooth is unavailable and labels its list as a demonstration, the hero badge
reads "Sample data", and no link state is claimed at all where there is no
radio. Confirming the pairing sheet, the GATT exchange and the retry schedule
against real hardware is the next step.

TDT write, JK write and JBD password change remain blocked pending hardware.

## Stack
Capacitor 6 · React 18 · TypeScript (strict) · Tailwind 3.4 · Vite 5 · Vitest + jsdom +
Testing Library · Playwright.
Bundle id `com.worders.volthelm`. Platforms `ios/`, `android/` scaffolded (build on
MacBook: `npx cap open ios`). Web/PWA deploy target: Netlify (`netlify.toml` ready,
CSP + cache headers configured).

## Layout
- `core/ble/` — `uuid.ts` (short → 128-bit normalisation), `connection.ts`
  (per-device lifecycle: states, jittered capped backoff, attempt limit,
  deliberate disconnect is final; injected clock and `Connector`),
  `gatt-transport.ts`
  (`Transport` over GATT: queued exchanges, per-exchange deadline, per-connection
  frame assembler, protocol unlock). Written against a four-method
  `GattPeripheral`, so it is testable without a radio.
- `src/ble/` — the half that touches the plugin: `peripheral.ts`,
  `availability.ts` (live vs demo), `scan.ts` (scan result → `detectProtocol`,
  abortable), `connector.ts` (`Connector` over the plugin), `live.ts` (the one
  place both radio seams are installed), `useBleMode.ts`.
- `core/` — pure TS, zero UI deps. Unchanged in 1.0 apart from the `detect.ts` fix.
  `model.ts`, `detect.ts`, `protocols/{types,tdt,jbd,jk,victron-adv,renogy}.ts`,
  `crypto/aes.ts`, `settings.ts` (29-setting model incl. `charging` + snapshots +
  BackupStore), `safety.ts` (per-chemistry hard bounds, cross-field rules, charging
  setpoint ladder), `write-session.ts` (backup→validate→write→read-back, rollback),
  `profiles.ts` (curated profiles + audit engine + profileSelfCheck),
  `bench-jbd.ts` / `bench-renogy.ts` (register banks speaking real frames).
- `src/app/` — `router.ts` (typed hash router with params), `TabBar.tsx`,
  `ErrorBoundary.tsx`.
- `src/i18n/` — `en.ts` (source of truth for the message shape), `ru.ts`,
  `index.ts` (locale store, detection, persistence), `format.ts` (locale-bound
  instrument formatting). Messages are a typed object of strings and functions;
  `ru` is typed as `Messages`, so a missing translation is a compile error.
- `src/design/tokens.css` — all colour/elevation/motion tokens, light + dark, as CSS
  custom properties in `R G B` form so Tailwind alpha modifiers work. Each
  semantic colour exists twice: the plain token is a **fill** (bus rail,
  progress bar, chip tint, icon), the `-text` token is the same hue taken to
  ≥ 4.5:1 as **text**, including over its own 10% tint. One value cannot do
  both jobs without either unreadable numbers or a muddy panel.
- `src/state/` — `fleet.ts` (**the** device registry, observable), `useFleet.ts`
  (React binding, kept separate so `fleet.ts` stays React-free), `pairing.ts`
  (paired devices that survive a restart, validated on read), `liveFleet.ts`
  (paired device → registry entry: adapter, profile, transport),
  `pairedFleet.ts` (storage ⇄ registry: pair, forget, restore at launch),
  `connections.ts` (link state for the whole app; silent without a radio),
  `settingsStore.ts` (shared reactive settings cache over the write pipeline),
  `health.ts` (audit derivation + scan progress), `telemetry.ts`, `theme.ts`.
- `src/components/` — `ui/` (Panel, Button, Pill, Segmented, Switch, Sheet, Toast,
  Skeleton, EmptyState, Icon set), `charts/` (NetChart, HourBars, Sparkline,
  CellBars, BusRail).
- `src/screens/` — Helm, Devices, Device, DeviceSettings, Health, Scanner
  (live scan + demo body behind one shell), Preferences (language + appearance
  + about); `parts/` — `LinkStatus.tsx` (link pill + panel), `PairSheet.tsx`
  (what pairing must ask and what it must not guess), `SettingsButton.tsx`.
- `core/__tests__/` 164 tests · `src/__tests__/` 136 tests — **300 total**.
- `tools/` — `shots.mjs` (71 screenshots: every screen and state, both languages,
  both themes, reduced-motion assertion), `verify.mjs` (208 functional checks
  across both languages), `a11y.mjs` (202 accessibility checks: tap targets by
  hit-testing, WCAG AA contrast against composited backgrounds, accessible
  names, heading order, keyboard focus visibility), `render-icons.mjs`.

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
- **Accessibility is measured, not asserted.** Tap targets are checked by
  probing `elementFromPoint` at the corners of a 44 × 44 box after scrolling the
  control into view — a `.tap` class is not evidence that its overlay works, and
  hit-testing also catches two extended targets overlapping. Contrast is
  computed against the *composited* background, because a token at 10% alpha
  over a panel is a real pattern here. Disabled controls are exempt.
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
- **Localisation without a library.** Catalogues are typed objects, not key
  lookups: completeness is enforced by `tsc`, plural rules live in the file of the
  language that has them (Russian has three forms), and there is no runtime
  resolution cost. Both catalogues ship in the entry chunk so switching is instant.
- **Layout is built for the longer language.** Russian runs 30–60% longer than
  English, so lists, chips and setting rows wrap rather than truncate, and
  `verify.mjs` fails the build on clipped text or horizontal overflow at
  320/390/768/1280 px in both languages.
- Number formatting is locale-aware (comma in Russian) but *precision* is not —
  how many decimals a volt deserves is a domain decision, identical everywhere.
- **Backups are durable and their failure is never fatal.** A storage problem
  must not block a write to the battery; the store degrades to memory and
  reports `durable: false` so the UI stops promising a rollback it cannot do.
- **One BLE exchange at a time.** Most BMS firmwares answer the *last* command
  they received, so overlapping requests return each other's data.
- **Frame assemblers are per connection, never per driver.** A shared one meant
  two packs of the same protocol in one van corrupted each other's frames.
- **The app never presents simulated data as real.** Without Bluetooth the badge
  says so, and `detectBle()` is not called at launch because it raises the iOS
  permission prompt — asking before the user wants to find anything is a common
  App Review rejection.
- **"Everything matches" and "there is nothing to match" are different answers.**
  An empty registry gets its own screen on the helm, the device list and the
  health check, because the alternative is telling a user with no devices that
  his imaginary battery is at 78% and correctly configured.
- **Anything read back from storage is untrusted.** Chemistry and cell count feed
  `settingRange()` directly, so a hand-edited pairing entry would widen the
  voltage walls the UI clamps to; invalid entries are dropped, not defaulted.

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
`npm run verify` — typecheck clean, 300/300 tests, production build.
`npm run e2e` — 208/208 functional checks against the real build in Chromium,
covering both languages: navigation, drill-in, read-only and offline devices,
write + confirm + rollback, single fix, apply-profile wizard, keyboard focus
trapping, language auto-detection, runtime language switching, theme persistence,
a full write → app restart → rollback cycle, the paired-device path (a real
device replaces the demo fleet, no link state is claimed without a radio, forget
asks first, can be cancelled, and survives a reload), the scanner's honesty
banner, dialog-covers-the-viewport geometry, and clipped-text/overflow checks at
four viewport widths.
`npm run a11y` — 202/202 accessibility checks: every tap target reachable at
44 × 44, WCAG AA contrast in both themes, an accessible name on every control,
one h1 per screen with no skipped levels, and a visible focus ring at every
keyboard stop. The first run of this harness found 80 violations.
`npm run shots` — 71 screenshots (both languages × both themes × every screen and
interactive state, including the paired device and the forget confirmation), no
console errors, reduced-motion assertion passes.
Entry chunk 120 kB (45 kB gz — both message catalogues plus the driver registry,
which the launch-time fleet restore needs; the restore itself costs 12 kB / 4.8 kB
gz and buys a correct first paint for a returning user), React vendor chunk 141 kB
(45 kB gz), CSS 62 kB (22 kB gz).

## Open tasks (next: Phase 5 — automations + kiosk)
0. JK write support: verify 0x99 register writes read-back on real JK hardware, then
   flip `capabilities.write`.
1. **Confirm the live path on hardware.** Everything is written and unit-tested:
   real scan, pairing sheet, connection lifecycle with backoff, per-device link
   state, forget. None of it has met a radio. What needs a device: that a scan
   returns and identifies real advertisements; that `BleClient.connect` +
   notifications produce a working `exchange()` per protocol; that the retry
   schedule behaves on a BMS that sleeps; that the iOS permission prompt appears
   where intended (scanner, not launch); and how the pairing sheet's Russian
   layout holds on a real 320 px phone — the one screen the browser harness
   cannot reach.
2. **WattCycle bench** — verify TDT read constants via nRF Connect, capture vendor-app
   writes (PacketLogger) → fill TDT write registers → flip `capabilities.write`. Also
   verify JBD password registers → enable password change (banner already in UI).
3. Renogy DC-DC (DCC): confirm the same E-register map on hardware before enabling
   writes for the `dcdc` kind; add a current-limit setting after the wiring-gauge prompt.
4. Phase 5: automations engine (`core/automations.ts`), card constructor, 3 templates,
   Android foreground service, kiosk mode with grid editor.
5. Register domain volthelm.app.
5a. Third language: add `src/i18n/<code>.ts` typed as `Messages`, add the code to
   `LOCALES` and to `detectLocale()`. Nothing else changes — the type checker
   lists every string that still needs translating.
6. Later: SQLite history ring buffer + SQLite BackupStore, RevenueCat.

## Commands
```
npm run verify                          # typecheck + tests + build
npx vite preview --port 4173 &
npm run e2e                             # functional checks
npm run a11y                            # accessibility checks
npm run shots                           # screenshots (shots/)
npm run icons                           # re-render icons from SVG
npx cap sync                            # push build into ios/ and android/
```
Deploy: push to Netlify (`netlify.toml` handles redirects, CSP and caching).
