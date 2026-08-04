/**
 * Modal sheet — bottom sheet on phones, centred dialog from `sm` up.
 *
 * The old dialogs were bare `fixed` divs: no focus trap, no Escape, no scroll
 * lock, no labelling. Keyboard users could tab into the page behind the scrim
 * and screen readers never announced the dialog. All of that is handled here
 * once, so no screen has to remember it.
 */
import { useCallback, useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useMessages } from '../../i18n';
import { pushOverlay } from './overlay';
import { IconButton, Icon } from './primitives';

const FOCUSABLE =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  /** Set while a write is running — the sheet must not vanish mid-pipeline. */
  dismissable = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  dismissable?: boolean;
}) {
  const m = useMessages();
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<Element | null>(null);
  const titleId = useId();
  const descId = useId();

  const requestClose = useCallback(() => {
    if (dismissable) onClose();
  }, [dismissable, onClose]);

  // Focus management + scroll lock + Escape, all torn down together.
  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement;

    const releaseOverlay = pushOverlay();
    const { body } = document;
    const previousOverflow = body.style.overflow;
    body.style.overflow = 'hidden';

    // Move focus into the sheet without stealing it from an explicit autoFocus.
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>('[data-autofocus]') ?? panel;
    first?.focus({ preventScroll: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        requestClose();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null,
      );
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === firstItem || active === panel)) {
        e.preventDefault();
        lastItem.focus();
      } else if (!e.shiftKey && active === lastItem) {
        e.preventDefault();
        firstItem.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      body.style.overflow = previousOverflow;
      releaseOverlay();
      (restoreRef.current as HTMLElement | null)?.focus?.({ preventScroll: true });
    };
  }, [open, requestClose]);

  if (!open) return null;

  /*
   * Rendered into `document.body`, not in place.
   *
   * `position: fixed` is only relative to the viewport while no ancestor
   * establishes a containing block — and the screen-entrance animation does:
   * `.stagger > *` finishes at `transform: none`, which computes to the
   * identity matrix `matrix(1, 0, 0, 1, 0, 0)`, and an identity transform
   * counts. A sheet opened from inside a staggered block was being sized to
   * that block (358 × 100 px) instead of the screen, leaving most of the page
   * un-dimmed and interactive behind it. A portal makes it impossible for any
   * caller to reintroduce that, wherever they mount a dialog from.
   */
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className="absolute inset-0 animate-scrimIn bg-black/45 backdrop-blur-[2px]"
        onClick={requestClose}
        aria-hidden
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className="relative m-3 w-full max-w-md animate-sheetIn rounded-hero bg-panel p-5 shadow-lift outline-none sm:m-0"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-title font-semibold">
              {title}
            </h2>
            {description && (
              <p id={descId} className="mt-1 text-meta leading-snug text-muted">
                {description}
              </p>
            )}
          </div>
          {dismissable && (
            <IconButton label={m.common.close} onClick={onClose} className="-mr-1 -mt-1 h-8 w-8 shadow-none">
              <Icon name="close" size={16} />
            </IconButton>
          )}
        </div>

        {children && <div className="mt-4">{children}</div>}
        {footer && <div className="mt-5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
