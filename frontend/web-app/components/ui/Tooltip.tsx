"use client";

import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type TooltipProps = {
  label: string;
  description?: string;
  enabled: boolean;
  children: ReactNode;
};

type TooltipPosition = {
  top: number;
  left: number;
};

export function Tooltip({ label, description, enabled, children }: TooltipProps) {
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const [position, setPosition] = useState<TooltipPosition | null>(null);

  if (!enabled) return <>{children}</>;

  const show = () => {
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition({ top: rect.top + rect.height / 2, left: rect.right + 12 });
  };

  const hide = () => setPosition(null);

  return (
    <span
      ref={anchorRef}
      className="block"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {position
        ? createPortal(
            <span
              role="tooltip"
              aria-hidden="true"
              style={{ top: position.top, left: position.left }}
              className="pointer-events-none fixed z-[80] -translate-y-1/2 whitespace-nowrap border border-white/10 bg-[#0b0b0d] px-2.5 py-1.5 text-xs text-white"
            >
              {label}
              {description ? (
                <span className="mt-0.5 block font-mono text-[9px] uppercase tracking-[0.12em] text-white/45">
                  {description}
                </span>
              ) : null}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}
