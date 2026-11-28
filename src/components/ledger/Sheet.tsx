'use client';

import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const noopSubscribe = () => () => {};
/** False on the server and during hydration, true afterwards. */
function useMounted() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

export const INPUT =
  'w-full bg-input border border-border/40 rounded-[0.875rem] px-4 py-3 text-[14px] text-foreground placeholder:text-muted-foreground outline-none focus:ring-2 focus:ring-primary/30 transition-all disabled:cursor-not-allowed disabled:opacity-60';

export const PRIMARY_BUTTON =
  'w-full bg-gradient-hero text-white py-3 rounded-[0.875rem] font-bold text-sm mt-2 hover:opacity-90 disabled:opacity-60 transition-all';

/** The one Edit link used on every card and row: "✎ Edit", next to the bin icon. */
export const EDIT_LINK = 'inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline';

export const ADD_BUTTON =
  'flex items-center gap-1.5 bg-gradient-hero text-white rounded-full px-4 py-2 sm:px-5 sm:py-2.5 text-sm font-semibold shadow-soft hover:shadow-glow transition-all';

/** Smoothly opens/closes a form section; hidden fields are inert so they can't be focused. */
export function Reveal({ show, children }: { show: boolean; children: React.ReactNode }) {
  return (
    <div
      inert={!show}
      className={`!mb-0 grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
        show ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
      }`}
    >
      <div className="overflow-hidden">
        <div className="pb-4">{children}</div>
      </div>
    </div>
  );
}

/** Bottom sheet on phones, centred dialog on larger screens. */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const mounted = useMounted();
  // Portal to <body>: an ancestor with backdrop-filter (.glass-card) would otherwise
  // become the containing block of this fixed overlay and clip/misplace it.
  if (!mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-foreground/20 backdrop-blur-sm">
      <div
        role="dialog"
        aria-label={title}
        className="glass-card w-full sm:max-w-md max-h-[92dvh] overflow-y-auto rounded-t-[2rem] sm:rounded-[2rem] p-6 sm:p-8 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-elegant animate-sheet-up"
      >
        <div className="flex items-center justify-between mb-6">
          <h2 className="font-display text-xl font-bold text-foreground">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
