"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

/** Rises into view the first time it scrolls on screen (dashboard sections). */
export function AppReveal({ children, className = "", delay = 0, style }: { children: ReactNode; className?: string; delay?: number; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const show = () => {
      el.dataset.shown = "true";
    };
    // Already on screen at mount, or observers not running (hidden tab): never leave content invisible.
    if (el.getBoundingClientRect().top < window.innerHeight) {
      show();
      return;
    }
    const safety = window.setTimeout(show, 2500);
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          show();
          window.clearTimeout(safety);
          io.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -40px 0px" },
    );
    io.observe(el);
    return () => {
      window.clearTimeout(safety);
      io.disconnect();
    };
  }, []);
  return (
    <div ref={ref} className={`app-reveal ${className}`} style={{ transitionDelay: `${delay}ms`, ...style }}>
      {children}
    </div>
  );
}
