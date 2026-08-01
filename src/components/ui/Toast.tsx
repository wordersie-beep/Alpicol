/**
 * Toast host — one per app, announced to assistive tech.
 *
 * Toasts report the outcome of a write to the battery, so they are status
 * messages, not decoration: the region is `aria-live` and errors use
 * `role="alert"` so they interrupt. Timers are owned here and cleared on
 * unmount (the old per-screen `setTimeout` refs leaked).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMessages } from '../../i18n';
import { useOverlayOpen } from './overlay';
import { Icon, cx } from './primitives';

export type ToastKind = 'ok' | 'error' | 'info';

interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
}

interface ToastApi {
  show: (text: string, kind?: ToastKind) => void;
}

const Ctx = createContext<ToastApi | null>(null);

const DURATION: Record<ToastKind, number> = { ok: 3200, info: 3200, error: 5200 };

const STYLE: Record<ToastKind, string> = {
  ok: 'bg-charge text-white',
  error: 'bg-alert text-white',
  info: 'bg-ink text-canvas',
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const nextId = useRef(1);
  // A bottom sheet occupies the bottom of the screen; a write confirmation
  // must not land on top of the dialog that produced it.
  const overlayOpen = useOverlayOpen();
  const m = useMessages();

  useEffect(
    () => () => {
      for (const t of timers.current) clearTimeout(t);
      timers.current.clear();
    },
    [],
  );

  const show = useCallback((text: string, kind: ToastKind = 'info') => {
    const id = nextId.current++;
    setItems((list) => [...list.slice(-2), { id, kind, text }]);
    const timer = setTimeout(() => {
      setItems((list) => list.filter((t) => t.id !== id));
      timers.current.delete(timer);
    }, DURATION[kind]);
    timers.current.add(timer);
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div
        className={cx(
          'pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4 transition-[top,bottom] duration-fast',
          overlayOpen
            ? 'top-[calc(env(safe-area-inset-top,0px)+0.75rem)]'
            : 'bottom-[calc(env(safe-area-inset-bottom,0px)+5.25rem)]',
        )}
        role="region"
        aria-label={m.a11y.notifications}
      >
        {items.map((t) => (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            aria-live={t.kind === 'error' ? 'assertive' : 'polite'}
            className={cx(
              'pointer-events-auto flex w-full max-w-md animate-sheetIn items-start gap-2.5 rounded-control px-4 py-3 text-meta font-medium shadow-lift',
              STYLE[t.kind],
            )}
          >
            <Icon
              name={t.kind === 'ok' ? 'check' : t.kind === 'error' ? 'warning' : 'bolt'}
              size={15}
              className="mt-px shrink-0"
            />
            <span className="leading-snug">{t.text}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
