/**
 * Fleet registry — the single source of truth for "which devices exist".
 *
 * Before this existed the same four devices were described in three places
 * (`sim.ts` DEVICES, `Audit.tsx` TARGETS, hardcoded strings in Device/Settings),
 * which is why the Device screen said "TDT" while its Configure button opened
 * the JBD write pipeline. Everything now derives from `FLEET`.
 *
 * Each entry carries its own transport + settings adapter, created ONCE at
 * module load, so a fix applied on the Health screen is visible on the Device
 * settings screen and in the home-screen badge. When real BLE lands, only
 * `createTransport` changes — screens keep working untouched.
 */
import { BENCH_LIFEPO4_314, makeBenchJbd } from '../../core/bench-jbd';
import { BENCH_ROVER_SEALED_PRESET, makeBenchRenogy } from '../../core/bench-renogy';
import {
  LIFEPO4_12V_BMS,
  RENOGY_DCDC_ADVISORY,
  RENOGY_MPPT_LIFEPO4,
  type Profile,
} from '../../core/profiles';
import { jbdSettingsAdapter } from '../../core/protocols/jbd';
import { makeRenogySettingsAdapter } from '../../core/protocols/renogy';
import type { Chemistry } from '../../core/safety';
import { memoryBackupStore, type BackupStore } from '../../core/settings';
import type { SettingsAdapter, Transport } from '../../core/write-session';

export type DeviceKind = 'battery' | 'shunt' | 'solar' | 'dcdc';

/** How much of the device VoltHelm can actually drive. */
export type Tier = 1 | 2 | 3;

export const TIER_LABEL: Record<Tier, string> = {
  1: 'Full control',
  2: 'Settings',
  3: 'Read-only',
};

export interface FleetDevice {
  id: string;
  name: string;
  /** Short model line shown under the name. */
  model: string;
  kind: DeviceKind;
  /** Protocol driver id — must match the driver that actually talks to it. */
  protocol: string;
  protocolLabel: string;
  tier: Tier;
  chemistry: Chemistry;
  cells: number;
  rssi: number;
  connected: boolean;
  /** Present when the device exposes writable settings. */
  settings?: {
    transport: Transport;
    adapter: SettingsAdapter;
    /** Register addresses are only meaningful for protocols that expose them. */
    showRegisters: boolean;
  };
  /** Curated profile the health check measures this device against. */
  profile?: Profile;
  /** Shown as a standing note on the device card (e.g. wiring advisories). */
  advisory?: string;
}

/**
 * One WattCycle pack, one Victron shunt, one Rover MPPT, one DC-DC — the
 * reference van build the app was designed around.
 *
 * The WattCycle pack advertises over TDT for telemetry but its settings are
 * driven through the JBD register map, which is the pipeline that is actually
 * verified for writes. Both facts are now stated in one place instead of
 * contradicting each other across screens.
 */
export const FLEET: FleetDevice[] = [
  {
    id: 'wattcycle-314',
    name: 'WattCycle 314Ah',
    model: 'LiFePO4 · 4S · 12 V',
    kind: 'battery',
    protocol: 'jbd',
    protocolLabel: 'JBD',
    tier: 1,
    chemistry: 'lifepo4',
    cells: 4,
    rssi: -58,
    connected: true,
    settings: {
      transport: makeBenchJbd(BENCH_LIFEPO4_314),
      adapter: jbdSettingsAdapter,
      showRegisters: true,
    },
    profile: LIFEPO4_12V_BMS,
  },
  {
    id: 'rover-40',
    name: 'Rover 40A MPPT',
    model: 'Renogy BT · solar charger',
    kind: 'solar',
    protocol: 'renogy',
    protocolLabel: 'Renogy',
    tier: 2,
    chemistry: 'lifepo4',
    cells: 4,
    rssi: -71,
    connected: true,
    settings: {
      transport: makeBenchRenogy(BENCH_ROVER_SEALED_PRESET),
      adapter: makeRenogySettingsAdapter(),
      showRegisters: false,
    },
    profile: RENOGY_MPPT_LIFEPO4,
  },
  {
    id: 'smartshunt-500',
    name: 'SmartShunt 500A',
    model: 'Victron Instant Readout',
    kind: 'shunt',
    protocol: 'victron-adv',
    protocolLabel: 'Victron',
    tier: 3,
    chemistry: 'lifepo4',
    cells: 4,
    rssi: -64,
    connected: true,
  },
  {
    id: 'dcc50s',
    name: 'DCC50S DC-DC',
    model: 'Renogy BT · alternator charger',
    kind: 'dcdc',
    protocol: 'renogy',
    protocolLabel: 'Renogy',
    tier: 2,
    chemistry: 'lifepo4',
    cells: 4,
    rssi: -76,
    connected: false,
    profile: RENOGY_DCDC_ADVISORY,
    advisory: RENOGY_DCDC_ADVISORY.notes,
  },
];

export const deviceById = (id: string): FleetDevice | undefined => FLEET.find((d) => d.id === id);

/** Devices whose settings VoltHelm can read — the ones the health check covers. */
export const auditableDevices = (): FleetDevice[] =>
  FLEET.filter((d) => d.settings !== undefined && d.profile !== undefined);

/**
 * Backups are shared across the whole app: a snapshot taken by an automatic
 * pre-write backup on the Health screen must be roll-back-able from the device
 * settings screen. One store, keyed by device id.
 */
export const backupStore: BackupStore = memoryBackupStore();
