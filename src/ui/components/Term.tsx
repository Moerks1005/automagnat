import React, { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { GLOSSARY, type GlossaryKey } from '../lib/glossary';

export interface TermProps {
  id: GlossaryKey;
  /** Shown text, defaults to the glossary term */
  children?: React.ReactNode;
}

/** Underlined term: a tap explains it in one or two sentences */
export const Term: React.FC<TermProps> = ({ id, children }) => {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const entry = GLOSSARY[id];

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    // Registered after the opening tap has finished bubbling
    const timer = window.setTimeout(() => {
      window.addEventListener('click', close);
      window.addEventListener('keydown', onKey);
    });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (e: React.SyntheticEvent) => {
    // Terms also sit inside clickable cards
    e.stopPropagation();
    e.preventDefault();
    setOpen((v) => !v);
  };

  return (
    <>
      <span
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') toggle(e);
        }}
        className="relative cursor-help underline decoration-dotted decoration-1 underline-offset-2 after:absolute after:-inset-x-1 after:-inset-y-3 after:content-['']"
      >
        {children ?? entry.term}
      </span>
      {open &&
        createPortal(
          <div
            id={panelId}
            role="note"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--accent-primary)',
              color: 'var(--text-primary)',
              boxShadow: 'var(--shadow-elevated)',
              bottom: 'calc(8.5rem + env(safe-area-inset-bottom))',
            }}
            className="pointer-events-none fixed inset-x-3 z-[80] mx-auto max-w-md rounded-[var(--radius-card)] border-2 px-3.5 py-3 text-left normal-case tracking-normal"
          >
            <div className="font-display text-sm font-bold">{entry.term}</div>
            <p className="font-ui mt-0.5 text-[13px] font-normal leading-snug text-[var(--text-secondary)]">
              {entry.text}
            </p>
          </div>,
          document.body
        )}
    </>
  );
};
