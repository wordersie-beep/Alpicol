/**
 * Building a `FleetDevice` from a paired BLE device.
 *
 * The registry shape is the same whether a device is simulated or real, so this
 * is the only place that knows the difference: which settings adapter speaks to
 * which protocol, which curated profile the health check should measure it
 * against, and how to get a `Transport` for it.
 *
 * The transport factory is injected rather than imported, which keeps this file
 * free of `@capacitor/*` and makes the mapping testable without a radio.
 */
import { driverById } from '../../core/detect';
import { LIFEPO4_12V_BMS, RENOGY_DCDC_ADVISORY, RENOGY_MPPT_LIFEPO4 } from '../../core/profiles';
import type { Profile } from '../../core/profiles';
import { jbdSettingsAdapter } from '../../core/protocols/jbd';
import { makeRenogySettingsAdapter } from '../../core/protocols/renogy';
import type { ProtocolDriver } from '../../core/protocols/types';
import type { SettingsAdapter, Transport } from '../../core/write-session';
import type { DeviceKind, FleetDevice, Tier } from './fleet';
import type { PairedDevice } from './pairing';

/** Human label for a protocol, for the chip under a device name. */
export const PROTOCOL_LABEL: Record<string, string> = {
  jbd: 'JBD',
  tdt: 'TDT',
  jk: 'JK',
  renogy: 'Renogy',
  'victron-adv': 'Victron',
};

/**
 * Settings codecs, per protocol.
 *
 * Renogy's adapter tracks the register a read-back belongs to, so each device
 * needs its own instance — sharing one would let two controllers confuse each
 * other's read-backs. JBD's is stateless and can be shared.
 */
function settingsAdapterFor(protocol: string): SettingsAdapter | undefined {
  switch (protocol) {
    case 'jbd':
      return jbdSettingsAdapter;
    case 'renogy':
      return makeRenogySettingsAdapter();
    default:
      // TDT and JK are read-only until their write registers are verified on
      // hardware; Victron broadcasts and accepts nothing.
      return undefined;
  }
}

/** The curated profile this device should be measured against, if any. */
function profileFor(kind: DeviceKind, protocol: string): Profile | undefined {
  if (kind === 'battery') return LIFEPO4_12V_BMS;
  if (kind === 'solar' && protocol === 'renogy') return RENOGY_MPPT_LIFEPO4;
  if (kind === 'dcdc' && protocol === 'renogy') return RENOGY_DCDC_ADVISORY;
  return undefined;
}

export interface LiveFleetOptions {
  /**
   * Builds the transport for a paired device. Injected so tests need no radio,
   * and optional because a build with no BLE stack has nothing to build one
   * from — such a device is listed read-only rather than crashing the registry.
   */
  createTransport?: (paired: PairedDevice, driver: ProtocolDriver) => Transport;
  /** Signal strength last seen while scanning, keyed by platform handle. */
  rssi?: Record<string, number>;
  /** Which devices are currently connected. */
  connected?: (deviceId: string) => boolean;
}

/**
 * Paired device → registry entry. Returns `null` when the stored protocol is
 * one this build no longer ships, rather than producing a device that cannot
 * speak to anything.
 */
export function toFleetDevice(
  paired: PairedDevice,
  options: LiveFleetOptions,
): FleetDevice | null {
  const driver = driverById(paired.protocol);
  if (!driver) return null;

  const adapter = settingsAdapterFor(paired.protocol);
  // Only offer settings when the driver's write support is actually verified —
  // and when there is a transport to carry them.
  const writable =
    adapter !== undefined && driver.capabilities.write && options.createTransport !== undefined;

  return {
    id: paired.deviceId,
    name: paired.name,
    kind: paired.kind,
    protocol: driver.id,
    protocolLabel: PROTOCOL_LABEL[driver.id] ?? driver.name,
    tier: driver.tier as Tier,
    chemistry: paired.chemistry,
    cells: paired.cells,
    rssi: options.rssi?.[paired.deviceId] ?? -127,
    connected: options.connected?.(paired.deviceId) ?? false,
    settings: writable
      ? {
          transport: options.createTransport!(paired, driver),
          adapter: adapter!,
          // Register addresses are only meaningful where the UI has a map for
          // them, which today means JBD.
          showRegisters: driver.id === 'jbd',
        }
      : undefined,
    profile: profileFor(paired.kind, driver.id),
    hasAdvisory: paired.kind === 'dcdc' && driver.id === 'renogy',
  };
}

/** Whole paired list → registry, skipping anything unrecognisable. */
export function toFleet(paired: PairedDevice[], options: LiveFleetOptions): FleetDevice[] {
  return paired
    .map((device) => toFleetDevice(device, options))
    .filter((device): device is FleetDevice => device !== null);
}
