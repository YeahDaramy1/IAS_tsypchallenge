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
        <span className="auth-vignette" />
      </div>

      <section
        className={`auth-card ${switching ? "auth-cardSwitching" : ""}`}
        style={{ height: cardHeight }}
      >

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
                <stop offset="0" stopColor="#9db6e2" stopOpacity=".9" />
                <stop offset="1" stopColor="#075985" stopOpacity=".25" />
              </linearGradient>
              <linearGradient id="em-core" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#0369a1" />
                <stop offset="1" stopColor="#0369a1" />
              </linearGradient>
            </defs>
            <path
              className="auth-emblemOuter"
              d="M42 6h36l36 36v36l-36 36H42L6 78V42L42 6Z"
              fill="rgba(47, 95, 179, .06)"
              stroke="url(#em-edge)"
              strokeWidth="2"
            />
            <circle cx="60" cy="60" r="30" fill="#ffffff" stroke="url(#em-core)" strokeWidth="2.5" />
            <g className="auth-emblemInner">
              <rect x="36" y="36" width="48" height="48" rx="12" transform="rotate(45 60 60)" fill="rgba(47, 95, 179, .12)" stroke="url(#em-core)" strokeWidth="2" />
              <path d="M44 76 76 44M52 80l28-28" stroke="url(#em-core)" strokeWidth="5" strokeLinecap="round" />
            </g>
          </svg>
        </div>
      </section>
    </main>
  );
}
