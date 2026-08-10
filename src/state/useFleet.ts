/**
 * React binding for the device registry.
 *
 * Separate from `fleet.ts` so that file stays free of React and can be used
 * from plain modules (the settings store, the health derivation) without
 * dragging a renderer in.
 */
import { useSyncExternalStore } from 'react';
import { getFleet, subscribeFleet, type FleetDevice } from './fleet';

export function useFleet(): FleetDevice[] {
  return useSyncExternalStore(subscribeFleet, getFleet, getFleet);
}
