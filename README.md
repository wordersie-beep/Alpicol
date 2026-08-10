# VoltHelm

Every battery. One app. A cross-platform (iOS / Android / web) Bluetooth monitor
and settings manager for vanlife, RV and marine 12 V systems.

VoltHelm reads your BMS, shunt and charge controllers over BLE, shows what your
power system is doing right now, and — the part no vendor app does — checks your
device settings against curated profiles and tells you, in plain language, what
is set wrong and what happens if you leave it that way.

Fully bilingual: **Русский** and **English**, detected from the device and
switchable at any time from Settings.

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
          i18n/       typed message catalogues (ru/en) + locale-aware formatting
          state/      fleet registry, shared settings cache, telemetry, theme
          components/ UI kit + charts
          screens/    Helm, Devices, Device, DeviceSettings, Health, Scanner,
                      Preferences

tools/    Playwright rigs: screenshots, functional verification, icon rendering
```

The rule that shapes everything: `core/` never imports from `src/`, and screens
never talk to a transport directly — they go through `src/state`. Dropping in a
real BLE transport means changing one field in the fleet registry.

## Commands

```
npm run dev         # vite dev server
npm run verify      # typecheck + 184 unit tests + production build
npm run test        # unit tests only
npm run build       # production build

npx vite preview --port 4173 &
npm run e2e         # 175 functional checks in both languages, real build
npm run shots       # every screen and state, both languages, both themes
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

## Localisation

Message catalogues are plain typed objects in `src/i18n/`, not string keys looked
up at runtime. `ru.ts` is typed as `Messages` (derived from `en.ts`), so a missing
or renamed translation fails `tsc` rather than reaching a user as `??key??`.
Plural rules live in the catalogue of the language that has them — Russian has
three forms, English has two — and number formatting follows the locale (13.31 V
vs 13,31 В) while *precision* stays a domain decision.

Adding a language: create `src/i18n/<code>.ts` typed as `Messages`, add the code
to `LOCALES` and `detectLocale()`. The type checker then lists every string that
still needs translating.

Layout is built for the longer language: `npm run e2e` fails on clipped text or
horizontal overflow at 320/390/768/1280 px, in both languages.

See `CHANGELOG.md` for history and `PROJECT_STATE.md` for current status.
