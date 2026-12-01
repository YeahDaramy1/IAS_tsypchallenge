"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LoginForm } from "./LoginForm";
import { SignupForm } from "./SignupForm";

export type AuthMode = "login" | "signup";

// Hauteurs de secours (avant la mesure côté client)
const FALLBACK_HEIGHT: Record<AuthMode, number> = { login: 600, signup: 790 };
const SWAP_AT = 650; // ms : moment où l'on change de formulaire (pendant le loader)

export function AuthScreen({ initialMode }: { initialMode: AuthMode }) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [switching, setSwitching] = useState(false);
  const [heights, setHeights] = useState<Partial<Record<AuthMode, number>>>({});
  const loginRef = useRef<HTMLDivElement>(null);
  const signupRef = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);

  // Mesure la hauteur réelle de chaque formulaire pour animer la hauteur de la carte
  useLayoutEffect(() => {
    const measure = () =>
      setHeights({
        login: loginRef.current?.offsetHeight,
        signup: signupRef.current?.offsetHeight,
      });
    measure();
    const ro = new ResizeObserver(measure);
    if (loginRef.current) ro.observe(loginRef.current);
    if (signupRef.current) ro.observe(signupRef.current);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(window.clearTimeout);
  }, []);

  const switchTo = useCallback(
    (next: AuthMode) => {
      if (switching || next === mode) return;
      setSwitching(true);
      timers.current.push(
        window.setTimeout(() => {
          setMode(next);
          window.history.replaceState(null, "", next === "login" ? "/login" : "/signup");
        }, SWAP_AT),
        window.setTimeout(() => setSwitching(false), SWAP_AT + 120),
      );
    },
    [switching, mode],
  );

  const cardHeight = heights[mode] ?? FALLBACK_HEIGHT[mode];

  return (
    <main className="auth-page">
      <div className="auth-bg" aria-hidden>
        <svg className="auth-swoosh" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="sw-cyan" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#2b3bff" stopOpacity="0" />
              <stop offset=".45" stopColor="#7f8cff" stopOpacity=".95" />
              <stop offset="1" stopColor="#2b3bff" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="sw-metal" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#0b0b0d" stopOpacity="0" />
              <stop offset=".5" stopColor="#4a4f6a" stopOpacity=".55" />
              <stop offset="1" stopColor="#0b0b0d" stopOpacity="0" />
            </linearGradient>
            <filter id="sw-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="9" />
            </filter>
            <filter id="sw-soft" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="14" />
            </filter>
          </defs>
          <g className="auth-swooshA" fill="none" strokeLinecap="round">
            <path d="M-200 820C250 640 520 900 900 560S1500 160 1800 240" stroke="url(#sw-metal)" strokeWidth="120" filter="url(#sw-soft)" />
            <path d="M-200 300C200 380 480 120 860 300S1400 620 1800 480" stroke="url(#sw-metal)" strokeWidth="90" filter="url(#sw-soft)" />
          </g>
          <g className="auth-swooshB" fill="none" strokeLinecap="round">
            <path d="M-150 760C260 560 560 820 940 470S1480 90 1760 150" stroke="url(#sw-cyan)" strokeWidth="14" filter="url(#sw-glow)" />
            <path d="M-150 760C260 560 560 820 940 470S1480 90 1760 150" stroke="url(#sw-cyan)" strokeWidth="3" />
            <path d="M-120 150C240 230 520 20 880 190S1380 520 1740 400" stroke="url(#sw-cyan)" strokeWidth="9" opacity=".7" filter="url(#sw-glow)" />
            <path d="M-120 150C240 230 520 20 880 190S1380 520 1740 400" stroke="url(#sw-cyan)" strokeWidth="2" opacity=".8" />
          </g>
        </svg>
        <span className="auth-vignette" />
      </div>

      <section
        className={`auth-card ${switching ? "auth-cardSwitching" : ""}`}
        style={{ height: cardHeight }}
      >
        <svg className="auth-corner auth-cornerTL" viewBox="0 0 80 80" aria-hidden>
          <path d="M2 56V24Q2 2 24 2H56Z" />
        </svg>
        <svg className="auth-corner auth-cornerBR" viewBox="0 0 80 80" aria-hidden>
          <path d="M78 24V56Q78 78 56 78H24Z" />
        </svg>

        <div
          ref={loginRef}
          className={`auth-panel ${mode === "login" && !switching ? "auth-panelOn" : ""}`}
          aria-hidden={mode !== "login"}
          inert={mode !== "login" || switching}
        >
          <LoginForm onSwitch={() => switchTo("signup")} />
        </div>

        <div
          ref={signupRef}
          className={`auth-panel ${mode === "signup" && !switching ? "auth-panelOn" : ""}`}
          aria-hidden={mode !== "signup"}
          inert={mode !== "signup" || switching}
        >
          <SignupForm onSwitch={() => switchTo("login")} />
        </div>

        <div className={`auth-emblemWrap ${switching ? "auth-emblemOn" : ""}`} aria-hidden>
          <svg className="auth-emblem" viewBox="0 0 120 120">
            <defs>
              <linearGradient id="em-edge" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#c9d0ff" stopOpacity=".9" />
                <stop offset="1" stopColor="#4453ff" stopOpacity=".25" />
              </linearGradient>
              <linearGradient id="em-core" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#7f8cff" />
                <stop offset="1" stopColor="#2b3bff" />
              </linearGradient>
            </defs>
            <path
              className="auth-emblemOuter"
              d="M42 6h36l36 36v36l-36 36H42L6 78V42L42 6Z"
              fill="rgba(127, 140, 255, .08)"
              stroke="url(#em-edge)"
              strokeWidth="2"
            />
            <circle cx="60" cy="60" r="30" fill="rgba(11, 11, 13, .55)" stroke="url(#em-core)" strokeWidth="2.5" />
            <g className="auth-emblemInner">
              <rect x="36" y="36" width="48" height="48" rx="12" transform="rotate(45 60 60)" fill="rgba(43, 59, 255, .18)" stroke="url(#em-core)" strokeWidth="2" />
              <path d="M44 76 76 44M52 80l28-28" stroke="url(#em-core)" strokeWidth="5" strokeLinecap="round" />
            </g>
          </svg>
        </div>
      </section>
    </main>
  );
}
