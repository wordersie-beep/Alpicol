/** Protocol driver contract. One file per protocol; new protocol never touches UI. */
import type { BatterySample } from '../model';

export interface BleAdvertisement {
  localName?: string;
  manufacturerData?: Map<number, Uint8Array>; // company id -> payload
  serviceUuids?: string[];
  address?: string; // MAC where available (Android)
}

export interface ProtocolCapabilities {
  read: boolean;
  write: boolean;
  cells: boolean;
  mosfetControl: boolean;
}

export interface GattProfile {
  service: string;
  notifyChar: string;
  writeChar: string;
  /** some BMS require an unlock write to a config characteristic before responding */
  unlock?: { char: string; payload: Uint8Array };
}

export interface ProtocolDriver {
  id: string;
  name: string;
  tier: 1 | 2 | 3;
  capabilities: ProtocolCapabilities;
  detect(adv: BleAdvertisement): boolean;
  gatt?: GattProfile;
  pollCommands?(): Uint8Array[];
  /** feed raw notify chunks; returns a full valid frame when assembled, else null */
  feed?(chunk: Uint8Array): Uint8Array | null;
  parseFrames?(frames: Map<number, Uint8Array>): BatterySample;
}
