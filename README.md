# VoltHelm

Every battery. One app. A cross-platform (iOS / Android / web) Bluetooth monitor
and settings manager for vanlife, RV and marine 12 V systems.

VoltHelm reads your BMS, shunt and charge controllers over BLE, shows what your
power system is doing right now, and — the part no vendor app does — checks your
device settings against curated profiles and tells you, in plain language, what
is set wrong and what happens if you leave it that way.

## Layout

```
core/     pure TypeScript, zero UI dependencies
          protocols/  one file per protocol (TDT, JBD, JK, Victron, Renogy)
          safety.ts   hard per-chemistry bounds + cross-field validation
          settings.ts unified 29-setting model, snapshots, backup store
          write-session.ts  backup → validate → write → read-back, rollback
          profiles.ts curated profiles + the audit engine
          bench-*.ts  in-memory register banks that speak real frames

src/      React UI
          app/        hash router, tab bar, error boundary
          design/     design tokens (light + dark)
          state/      fleet registry, shared settings cache, telemetry, theme
          components/ UI kit + charts
          screens/    Helm, Devices, Device, DeviceSettings, Health, Scanner

tools/    Playwright rigs: screenshots, functional verification, icon rendering
```

The rule that shapes everything: `core/` never imports from `src/`, and screens
never talk to a transport directly — they go through `src/state`. Dropping in a
real BLE transport means changing one field in the fleet registry.

## Commands

```
npm run dev         # vite dev server
npm run verify      # typecheck + 165 unit tests + production build
npm run test        # unit tests only
npm run build       # production build

npx vite preview --port 4173 &
npm run e2e         # 48 functional checks against the real build in Chromium
npm run shots       # screenshots of every screen and state, both themes
npm run icons       # re-render app icons from public/icons/*.svg

npx cap sync        # push the build into ios/ and android/
```

## Safety model

This app writes to battery protection registers, so the pipeline is not
optional:

1. **Auto-backup** — read every register and snapshot it before touching anything.
2. **Validate** — hard per-chemistry bounds plus cross-field rules (release vs
   trip hysteresis, the charging setpoint ladder, capacity ordering).
3. **Write** — through the protocol's own encoder.
4. **Read back** — re-read the register from the device and compare. A Modbus
   write echo is not accepted as confirmation.
5. **Roll back** — replay the snapshot, with read-back verification per register.

Values outside a safe range cannot be entered: the steppers take their limits
from the safety layer. Critical parameters need an explicit confirmation showing
the was → will change.

Write support is only enabled for protocols whose register map has been verified
against independent sources. TDT and JK stay read-only until their writes are
confirmed on real hardware — see `PROJECT_STATE.md`.

See `CHANGELOG.md` for history and `PROJECT_STATE.md` for current status.
