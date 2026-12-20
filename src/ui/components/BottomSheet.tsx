import React from 'react';
import { X } from 'lucide-react';
import { Drawer } from 'vaul';

export interface BottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  dismissible?: boolean;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onOpenChange,
  title,
  subtitle,
  children,
  footer,
  dismissible = true,
}) => {
  return (
    <Drawer.Root
      open={open}
      onOpenChange={onOpenChange}
      dismissible={dismissible}
      repositionInputs={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay
          style={{ backgroundColor: 'var(--overlay-scrim)' }}
          className="fixed inset-0 z-40 backdrop-blur-[2px]"
        />
        <Drawer.Content
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-primary)',
            color: 'var(--text-primary)',
            boxShadow: 'var(--shadow-elevated)',
          }}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] w-full max-w-xl flex-col rounded-t-2xl border-t-2 outline-none"
        >
          <div className="flex flex-col items-center pt-2.5 pb-1">
            <Drawer.Handle
              style={{ backgroundColor: 'var(--border-primary)' }}
              className="h-1.5 w-12 rounded-full opacity-75"
            />
          </div>

          <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 pb-3 pt-1">
            <div className="min-w-0 flex-1">
              <Drawer.Title className="font-display text-lg font-bold leading-snug text-[var(--text-primary)]">
                {title}
              </Drawer.Title>
              {subtitle ? (
                <Drawer.Description className="font-ui mt-0.5 text-xs text-[var(--text-muted)]">
                  {subtitle}
                </Drawer.Description>
              ) : (
                <Drawer.Description className="sr-only">{title}</Drawer.Description>
              )}
            </div>

            {dismissible && (
              <button
                type="button"
                aria-label="Schließen"
                onClick={() => onOpenChange(false)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] active:scale-95"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>

          <div
            data-vaul-no-drag=""
            style={{ overflowAnchor: 'none' }}
            className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 py-3.5"
          >
            {children}
          </div>

          {footer && (
            <div className="safe-bottom-pad border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 pt-3">
              {footer}
            </div>
          )}
          {!footer && <div className="safe-bottom-pad" />}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
};
