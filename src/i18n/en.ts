/**
 * English message catalogue — the source of truth for the message shape.
 *
 * Messages are a typed object of strings and functions, not string keys looked
 * up at runtime. That gives compile-time completeness (a missing Russian
 * translation is a type error, not a `??key??` at runtime), no parser, and it
 * puts each language's plural rules in that language's own file, which is where
 * they belong — Russian has three plural forms, English has two.
 */
import type { SettingGroup, SettingId } from '../../core/settings';
import type { Chemistry, ValidationCode } from '../../core/safety';
import type { DeviceKind } from '../state/fleet';

export const en = {
  locale: {
    /** Name of this language, written in this language. */
    name: 'English',
    /** BCP 47 tag for `<html lang>` and Intl. */
    tag: 'en',
    /** Decimal separator used for instrument readouts. */
    decimal: '.',
  },

  app: {
    name: 'VoltHelm',
    tagline: 'Every battery. One app.',
    documentTitle: 'VoltHelm — battery monitor',
  },

  common: {
    cancel: 'Cancel',
    done: 'Done',
    close: 'Close',
    back: 'Back',
    retry: 'Try again',
    save: 'Save',
    loading: 'Loading…',
    on: 'On',
    off: 'Off',
    writing: 'Writing…',
  },

  tabs: {
    helm: 'Helm',
    devices: 'Devices',
    health: 'Health',
    scan: 'Scan',
    /** Accessible name for the Health tab when it carries a badge. */
    healthWithFindings: (n: number) => `Health, ${n} ${n === 1 ? 'finding' : 'findings'}`,
    navLabel: 'Main',
  },

  units: {
    V: 'V',
    A: 'A',
    W: 'W',
    Ah: 'Ah',
    kWh: 'kWh',
    mV: 'mV',
    C: '°C',
    dBm: 'dBm',
    /** Setting specs carry an empty unit for dimensionless codes. */
    none: '',
  },

  helm: {
    title: 'House system',
    live: (n: number) => `Live · ${n} ${n === 1 ? 'device' : 'devices'}`,
    /** Shown instead of the live badge when there is no Bluetooth behind the app. */
    demoBadge: 'Sample data',
    ahLeft: (ah: string) => `${ah} Ah left`,
    runtimeDays: (n: number) => `est. ${n} ${n === 1 ? 'day' : 'days'} left`,
    runtimeHours: (n: number) => `est. ${n} h left`,
    runtimeNoDraw: 'no measurable draw',

    healthTitle: 'Health check',
    healthLoading: 'Reading device settings…',
    healthAllGood: 'Every setting matches its recommended profile',
    healthDanger: (n: number) =>
      `${n} ${n === 1 ? 'setting is' : 'settings are'} outside safe limits for this chemistry`,
    healthDiffer: (n: number) =>
      `${n} ${n === 1 ? 'setting differs' : 'settings differ'} from the recommended profile`,

    emptyTitle: 'No devices yet',
    emptyBody:
      'VoltHelm shows your battery, solar and alternator charging once you add them. Nothing is uploaded — everything stays on this device.',
    emptyCta: 'Find my devices',
    healthNoDevices: 'Nothing to check until a device is added',

    statsLabel: 'System now',
    solarChip: 'Solar · MPPT bulk',
    batteryCharging: 'Battery · charging',
    batteryDischarging: 'Battery · discharging',
    alternatorChip: 'Alternator · DC-DC',
    engineOff: 'Engine off',
    loadsChip: 'Loads · now',

    batteryToday: 'Battery power · today',
    energyIn: 'in',
    energyOut: 'out',

    consumersTitle: 'Top consumers',
    consumersHint: 'Measured at the shunt, last 24 h',
    consumerShare: (pct: number) => `${pct}% of total`,
    consumers: {
      fridge: { name: 'Compressor fridge', detail: 'LL50 · runs 38% of the time' },
      heater: { name: 'Diesel heater', detail: 'glow-plug cycles' },
      lights: { name: 'Lights & USB', detail: 'evening use' },
    },

    solarTitle: 'Solar · today',
    solarPeak: (energy: string) => `${energy} · peak 13:00`,
  },

  busRail: {
    solar: 'Solar',
    charging: 'Charging',
    draw: 'Draw',
    loads: 'Loads',
    summary: (solar: string, charging: boolean, amps: string, loads: string) =>
      `Power flow: solar ${solar} in, battery ${charging ? 'charging' : 'discharging'} at ${amps}, loads drawing ${loads}`,
  },

  devices: {
    eyebrow: 'Fleet',
    title: 'Devices',
    offline: 'Offline',
    tier: (n: number, label: string) => `T${n} · ${label}`,
    tierLabels: {
      1: 'Full control',
      2: 'Settings',
      3: 'Read-only',
    } as Record<1 | 2 | 3, string>,
    emptyTitle: 'No devices paired',
    emptyBody:
      'Add your BMS, shunt or charge controller and VoltHelm will read it, watch it, and check its settings against a recommended profile.',
    emptyCta: 'Find my devices',
    missingTitle: 'Missing a device?',
    missingBody:
      'VoltHelm finds Bluetooth energy devices near you and identifies the protocol automatically. Nothing is uploaded — all data stays on this device.',
    missingCta: 'Scan for devices',
    /**
     * Subtitle for a device the catalogue has no marketing line for — which is
     * every real one. Built from facts the app actually stored at pairing.
     */
    packSummary: (chemistry: string, cells: number) => `${chemistry} · ${cells}S`,
    models: {
      'wattcycle-314': 'LiFePO4 · 4S · 12 V',
      'rover-40': 'Renogy BT · solar charger',
      'smartshunt-500': 'Victron Instant Readout',
      dcc50s: 'Renogy BT · alternator charger',
    } as Record<string, string>,
  },

  device: {
    backLabel: 'Back to devices',
    connected: 'Connected',
    offline: 'Offline',
    staleWarning: 'Out of range or powered down. The values below are the last ones VoltHelm read.',
    remaining: (ah: string, cycles: number) => `${ah} Ah remaining · ${cycles} cycles`,
    charging: 'Charging',
    discharging: 'Discharging',
    socLabel: 'State of charge',
    voltage: 'Voltage',
    current: 'Current',
    power: 'Power',
    solarInput: 'Solar input · MPPT bulk',
    shuntMeasured: 'Measured at the shunt',

    cellsTitle: 'Cells',
    cellsHint: 'Bar length shows how far each cell sits from the lowest',
    cellsNoData: 'No cell data from this device.',
    balancing: 'BAL',
    balancingTitle: 'Balancing this cell',
    spread: (mv: number) => `Δ ${mv} mV`,
    cellSensor: 'Cell sensor',
    chgFet: 'CHG FET',
    dsgFet: 'DSG FET',

    historyTitle: 'Voltage · 24 h',
    historyNow: (v: string) => `now ${v}`,

    configure: 'Configure',
    readOnlyNote: (protocol: string) =>
      `${protocol} broadcasts read-only data, so VoltHelm shows its measurements but cannot change its settings.`,
    findingsLink: (n: number) =>
      `${n} ${n === 1 ? 'setting differs' : 'settings differ'} from the recommended profile`,
    findingsLinkHint: 'Review in Health check',

    notFoundTitle: 'Device not found',
    notFoundBody: 'This device is no longer paired with VoltHelm.',
    notFoundCta: 'Back to devices',

    forget: 'Forget this device',
    forgetTitle: (device: string) => `Forget ${device}?`,
    forgetBody:
      'VoltHelm will stop showing this device and will not reconnect to it. Its settings backups are kept, so pairing it again restores everything.',
    forgetConfirm: 'Forget',
    forgetDone: (device: string) => `${device} has been forgotten`,
  },

  /**
   * Link state. Only shown on a build that has a radio — a simulated device has
   * no connection to describe, and saying "Reconnecting…" about one would be an
   * invention.
   */
  link: {
    connected: 'Connected',
    connecting: 'Connecting…',
    reconnecting: 'Reconnecting…',
    disconnected: 'Not connected',
    failed: 'Cannot be reached',
    retryIn: (seconds: number) => `Next attempt in ${seconds} s`,
    attempt: (n: number) => `Attempt ${n}`,
    failedBody: (device: string) =>
      `VoltHelm has stopped trying to reach ${device}. Check that it is powered up and within range, then try again.`,
    connect: 'Connect',
    disconnect: 'Disconnect',
    retry: 'Try again',
    statusLabel: 'Connection status',
  },

  settings: {
    backLabel: 'Back to device',
    badge: 'Settings',
    subtitle: (protocol: string, chemistry: string, cells: number) =>
      `${protocol} · ${chemistry} · ${cells}S`,

    modeLabel: 'Detail level',
    modeNormal: 'Normal',
    modeExpert: 'Expert — all registers',

    backupTitle: 'Backup before every write',
    backupNone: 'No backup taken yet',
    /** `stamp` already carries the date when the snapshot is not from today. */
    backupLast: (stamp: string) => `Last snapshot — ${stamp}`,
    backupNotDurable: 'This device cannot store backups, so they are lost when the app closes.',
    rollback: 'Roll back',

    passwordBanner:
      'This BMS still uses the factory Bluetooth password (123456). Change it in the vendor app for now — VoltHelm will support password changes once the write registers are verified on real hardware.',

    outputTitle: 'Output control',
    outputHint: 'Switches the BMS MOSFETs immediately (register 0xE1)',
    chargeFet: 'Charge FET',
    dischargeFet: 'Discharge FET',
    fetState: (label: string, on: boolean) => `${label} — currently ${on ? 'on' : 'off'}`,
    fetToast: (label: string, on: boolean) => `${label} turned ${on ? 'on' : 'off'}`,

    groups: {
      charging: { title: 'Charging', hint: 'Setpoints the charger targets' },
      protection: { title: 'Protection', hint: 'Trip points — the BMS cuts power beyond these' },
      capacity: { title: 'Capacity', hint: 'Used to calculate state of charge' },
      balance: { title: 'Balancing', hint: 'How cells are top-balanced' },
      temperature: { title: 'Temperature', hint: 'Thermal protection' },
    } as Record<SettingGroup, { title: string; hint: string }>,

    critical: 'Critical',
    safeRange: (min: string, max: string, unit: string) =>
      `safe ${min}–${max}${unit ? ` ${unit}` : ''}`,
    register: (hex: string) => `reg ${hex}`,
    write: 'Write',
    decrease: (label: string) => `Decrease ${label}`,
    increase: (label: string) => `Increase ${label}`,
    valueLabel: (label: string, value: string, dirty: boolean) =>
      `${label}: ${value}${dirty ? ', not written yet' : ''}`,
    unknownValue: 'unknown',
    notWritten: (was: string) => `Not written yet — currently ${was}`,

    loadingSettings: (device: string) => `Reading settings from ${device}`,
    readErrorTitle: 'Could not read settings',

    writeOk: (label: string, value: string) => `${label} set to ${value} — read back and saved`,
    writeFailed: 'Write failed',
    rollbackOk: (n: number) => `Restored ${n} ${n === 1 ? 'setting' : 'settings'} — read back OK`,
    rollbackFailed: (n: number) => `${n} ${n === 1 ? 'register' : 'registers'} failed read-back`,
    rollbackNone: 'No snapshot to roll back to',

    confirmTitle: 'Confirm critical change',
    confirmBody: (label: string) =>
      `${label} controls battery protection. Check the new value before it is written.`,
    confirmWrite: 'Write to device',

    footer: (chemistry: string) =>
      `Values are hard-limited to ranges that are safe for ${chemistry}. Every write takes an automatic snapshot, validates the change against the whole settings picture, writes it, then reads it back to confirm. Roll back restores the last snapshot.`,

    noSettingsTitle: 'No settings available',
    noSettingsBody: 'This device does not expose writable settings to VoltHelm.',
  },

  health: {
    eyebrow: 'Settings audit',
    title: 'Health check',
    subtitle: "Live device settings compared with VoltHelm's curated profiles",
    allGood: 'All good',
    toFix: (n: number) => `${n} to fix`,
    matches: 'Matches',
    measuredAgainst: (model: string, profile: string) => `${model} · measured against ${profile}`,
    loading: 'Reading settings from your devices',

    severity: {
      danger: 'Outside safe limits for this chemistry',
      warn: 'Differs from recommended',
      info: 'Could not be read',
    },
    recommended: (value: string) => `recommended: ${value}`,

    fix: 'Fix',
    fixOk: (label: string, value: string) => `${label} set to ${value} — read back OK`,
    fixFailed: (label: string, error: string) => `${label}: ${error}`,
    writeFailedShort: 'write failed',

    applyProfile: 'Apply recommended profile',
    wizardTitle: (profile: string) => `Apply “${profile}”?`,
    wizardBody: (n: number, device: string) =>
      `${n} ${n === 1 ? 'setting' : 'settings'} on ${device} will change. A full backup is taken before each write.`,
    wizardConfirm: (n: number) => `Write ${n} ${n === 1 ? 'setting' : 'settings'}`,
    wizardOk: (device: string, profile: string) => `${device} now matches ${profile}`,
    wizardPartial: (n: number) =>
      `${n} ${n === 1 ? 'setting' : 'settings'} could not be written`,

    footer:
      "Every fix runs the full safety pipeline: snapshot the current settings, validate the change, write it, then read it back to confirm. Any change can be rolled back from the device's settings screen.",

    emptyTitle: 'Nothing to check yet',
    emptyBody:
      'Add a BMS or a charge controller and VoltHelm will compare its settings with a recommended profile.',
    emptyCta: 'Scan for devices',
  },

  scanner: {
    scanning: 'Scanning for Bluetooth energy devices nearby…',
    found: (n: number) => `${n} ${n === 1 ? 'device' : 'devices'} found nearby`,
    listening: 'Listening for advertisements…',
    foundListLabel: 'Devices found',
    addAll: (n: number) => `Add ${n} ${n === 1 ? 'device' : 'devices'} to the helm`,
    waiting: 'Waiting for devices…',
    skip: 'Skip for now',
    privacy: 'Data never leaves this device',

    /* ---- real scanning, on a build that has a radio ---- */
    start: 'Start scanning',
    again: 'Scan again',
    stop: 'Stop',
    nothingTitle: 'Nothing found',
    nothingBody:
      'No supported device answered. Make sure it is powered up, within a few metres, and not already connected to another phone or app.',
    unavailableTitle: 'Bluetooth is unavailable',
    unavailableDisabled: 'Bluetooth is switched off. Turn it on and scan again.',
    unavailableDenied:
      'VoltHelm has no permission to use Bluetooth. Grant it in your system settings, then scan again.',
    unavailableWeb:
      'This preview runs in a browser, which cannot reach Bluetooth devices. The list below is the built-in demonstration fleet.',
    demoNotice: 'Demonstration devices — not real hardware',
    alreadyPaired: 'Already added',
    add: 'Add',

    /* ---- pairing sheet ---- */
    pairTitle: (device: string) => `Add ${device}`,
    pairBody:
      'VoltHelm measures settings against a profile for this kind of device, so it has to know what it is before it can judge anything.',
    kindLabel: 'What is this device?',
    kinds: {
      battery: 'Battery / BMS',
      shunt: 'Battery monitor',
      solar: 'Solar charger',
      dcdc: 'DC-DC charger',
    } as Record<DeviceKind, string>,
    chemistryLabel: 'Cell chemistry',
    chemistryHint: 'This sets the voltage limits VoltHelm refuses to write past.',
    chemistries: {
      lifepo4: 'LiFePO₄',
      liion: 'Li-ion (NMC)',
      lto: 'LTO',
    } as Record<Chemistry, string>,
    cellsLabel: 'Cells in series',
    cellsHint: (nominal: string) => `Nominal pack voltage ≈ ${nominal}`,
    pairConfirm: 'Add device',
    paired: (device: string) => `${device} added`,
    pairFailed: 'This build cannot talk to that device.',
  },

  prefs: {
    openLabel: 'Settings',
    eyebrow: 'App',
    title: 'Settings',

    languageTitle: 'Language',
    languageHint: 'Changes every label in the app immediately.',
    languageAuto: 'Match device',
    languageAutoHint: (resolved: string) => `Currently ${resolved}`,

    themeTitle: 'Appearance',
    themeHint: 'Dark is easier on the eyes at night in a van.',
    themeSystem: 'Match device',
    themeLight: 'Light',
    themeDark: 'Dark',

    demoTitle: 'You are seeing sample data',
    demoBody:
      'This build has no Bluetooth access, so every reading is simulated — nothing here comes from a real battery. Install the iOS or Android app to connect to your own devices.',

    aboutTitle: 'About',
    version: (v: string) => `Version ${v}`,
    privacyTitle: 'Your data stays here',
    privacyBody:
      'VoltHelm talks to your devices over Bluetooth only. Nothing is uploaded, no account is needed, and no analytics are collected.',
    safetyTitle: 'Every write is reversible',
    safetyBody:
      'Before any setting is written, VoltHelm snapshots the whole device, validates the change against safe limits for your battery chemistry, writes it, then reads it back to confirm. One tap restores the snapshot.',
  },

  a11y: {
    signalStrong: 'Strong signal',
    signalGood: 'Good signal',
    signalWeak: 'Weak signal',
    signalVeryWeak: 'Very weak signal',
    signalLabel: (strength: string, dbm: number) => `${strength}, ${dbm} dBm`,
    notifications: 'Notifications',
    chartNoData: 'Not enough data yet',
    netChartSummary: (inEnergy: string, outEnergy: string) =>
      `Net battery power over 24 hours. ${inEnergy} in, ${outEnergy} out.`,
    solarChartSummary: (peak: string, total: string) =>
      `Hourly solar yield. Peak ${peak} around midday, ${total} today.`,
    voltageChartSummary: (now: string) => `Pack voltage over 24 hours, now ${now}.`,
    loadingScreen: 'Loading screen',
    themeCycle: (current: string, next: string) =>
      `Appearance: ${current}. Activate to switch to ${next}.`,
  },

  error: {
    eyebrow: 'Screen error',
    title: 'This screen stopped responding',
    body: 'Nothing was written to your devices. Their settings are unchanged.',
    backToHelm: 'Back to helm',
    reload: 'Reload app',
  },

  /** Human labels for every writable setting. */
  settingLabels: {
    design_cap: 'Design capacity',
    cycle_cap: 'Cycle capacity',
    cell_ovp: 'Cell overvoltage',
    cell_ovp_rel: 'Cell OV release',
    cell_uvp: 'Cell undervoltage',
    cell_uvp_rel: 'Cell UV release',
    pack_ovp: 'Pack overvoltage',
    pack_ovp_rel: 'Pack OV release',
    pack_uvp: 'Pack undervoltage',
    pack_uvp_rel: 'Pack UV release',
    chg_oc: 'Charge overcurrent',
    dsg_oc: 'Discharge overcurrent',
    bal_start: 'Balance start voltage',
    bal_window: 'Balance window',
    chg_ot: 'Charge overtemp',
    chg_ot_rel: 'Charge OT release',
    chg_ut: 'Charge undertemp',
    chg_ut_rel: 'Charge UT release',
    dsg_ot: 'Discharge overtemp',
    dsg_ot_rel: 'Discharge OT release',
    dsg_ut: 'Discharge undertemp',
    dsg_ut_rel: 'Discharge UT release',
    chg_boost: 'Boost (absorption) voltage',
    chg_float: 'Float voltage',
    chg_eq: 'Equalize voltage',
    chg_limit: 'Charge voltage limit',
    chg_ov: 'Overvoltage threshold',
    chg_boost_rec: 'Boost return voltage',
    batt_type: 'Battery type (code)',
  } as Record<SettingId, string>,

  /** Plain-language "what happens if this is wrong", per setting. */
  settingRisks: {
    cell_ovp: 'Cells pushed past the LiFePO4 ceiling age fast and can vent — permanent damage.',
    cell_uvp:
      'Deep cell discharge below 2.5 V causes copper dissolution — irreversible capacity loss.',
    pack_ovp:
      'Pack-level backstop for a charger fault; too high and one runaway source cooks the pack.',
    pack_uvp: 'Protects the pack when a single-cell trip is missed.',
    bal_start:
      'Balancing must start near the top of charge (3.4 V); the wrong level lets cells drift apart.',
    bal_window:
      'Too wide a window (>30 mV) leaves imbalance uncorrected — the pack cuts out early when full.',
    chg_ut:
      'Charging below 0 °C plates metallic lithium on the anode — this destroys LiFePO4 cells.',
    batt_type: 'A lead-acid preset applies lead-acid voltages to lithium and locks the setpoints.',
    chg_boost:
      'Boost above 14.4 V overcharges LiFePO4 every day — accelerated ageing for zero gain.',
    chg_eq:
      'Equalization is a lead-acid routine; on lithium it is a slow overcharge. Set it equal to boost to disable it.',
    chg_float: 'Float above 13.6 V holds cells at stress voltage 24/7.',
    chg_limit: 'Hard ceiling for the charge stage — protects against controller faults.',
    chg_ov: 'Last-resort disconnect; too high and a failed controller can cook the bank.',
    chg_boost_rec:
      'Sets when a new absorption cycle starts; too high causes needless daily cycling.',
  } as Partial<Record<SettingId, string>>,

  /** Curated profile names and notes. */
  profiles: {
    'lifepo4-12v-bms': {
      name: 'LiFePO4 12 V — recommended BMS profile',
      notes: '',
    },
    'renogy-mppt-lifepo4': {
      name: 'Renogy MPPT → LiFePO4 12 V',
      notes: 'Setpoints are writable only with battery type = User (5).',
    },
    'renogy-dcdc-advisory': {
      name: 'Renogy DC-DC — wiring check',
      notes:
        'The charge-current limit must not exceed what the alternator wiring gauge can carry — confirm the cable cross-section before raising it.',
    },
  } as Record<string, { name: string; notes: string }>,

  /** Renogy battery-type codes. */
  batteryTypes: {
    1: 'Open (flooded)',
    2: 'Sealed (AGM)',
    3: 'Gel',
    4: 'Lithium preset',
    5: 'User / custom',
  } as Record<number, string>,

  /** Why the safety layer refused a write. */
  validation: {
    not_a_number: () => 'That is not a number',
    out_of_range: (p) => `Outside the safe range ${p.min}–${p.max} for ${p.chemistry}`,
    cell_ov_release: (p) => `OV release must be at least ${p.mv} mV below the OV trip`,
    cell_uv_release: (p) => `UV release must be at least ${p.mv} mV above the UV trip`,
    pack_ov_release: () => 'Pack OV release must be below the trip point',
    pack_uv_release: () => 'Pack UV release must be above the trip point',
    chg_ot_release: (p) => `Overtemp release must be at least ${p.deg} °C below the trip`,
    chg_ut_release: (p) => `Undertemp release must be at least ${p.deg} °C above the trip`,
    balance_below_ovp: (p) => `Balance start must be at least ${p.mv} mV below cell overvoltage`,
    float_below_boost: (p) => `Float must be at least ${p.volts} V below boost`,
    boost_below_limit: (p) => `Boost must be at least ${p.volts} V below the charge limit`,
    limit_below_ov: (p) => `Charge limit must be at least ${p.volts} V below the OV threshold`,
    equalize_below_boost: () =>
      'Equalize below boost is invalid — set it equal to boost to disable it',
    boost_return_below_float: () => 'Boost return must be below float',
    batt_type_integer: () => 'Battery type must be a whole code from 1 to 5',
    cycle_exceeds_design: () => 'Cycle capacity cannot exceed design capacity',
    above_cell_max: (p) => `Above the absolute cell maximum of ${p.max} V`,
    below_cell_min: (p) => `Below the absolute cell minimum of ${p.min} V`,
    charge_below_min_temp: (p) => `Charging below ${p.min} °C is forbidden for ${p.chemistry}`,
  } as Record<ValidationCode, (params: Record<string, number | string>) => string>,
};

/** The shape every locale must implement. */
export type Messages = typeof en;
