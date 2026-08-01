/**
 * Tracks whether a modal sheet is on screen.
 *
 * Toasts live at the bottom of the viewport, which is exactly where a bottom
 * sheet sits — a write confirmation would land on top of the dialog that
 * triggered it. The toast host subscribes here and moves out of the way while a
 * sheet is open, instead of every screen having to coordinate it.
 */
import { useSyncExternalStore } from 'react';

let depth = 0;
const listeners = new Set<() => void>();

const emit = () => {
  for (const l of listeners) l();
};

export function pushOverlay(): () => void {
  depth++;
  emit();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    depth = Math.max(0, depth - 1);
    emit();
  };
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

const snapshot = () => depth > 0;

export function useOverlayOpen(): boolean {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
