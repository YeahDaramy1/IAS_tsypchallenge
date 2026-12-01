"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";

const THEME_STORAGE_KEY = "ias.theme";
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readTheme(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("dark");
}

function getServerSnapshot(): boolean {
  return false;
}

export function toggleTheme(): void {
  const next = !readTheme();
  document.documentElement.classList.toggle("dark", next);
  window.localStorage.setItem(THEME_STORAGE_KEY, next ? "dark" : "light");
  emit();
}

export function useTheme() {
  const isDark = useSyncExternalStore(subscribe, readTheme, getServerSnapshot);
  return { isDark, toggleTheme };
}

/**
 * Applies the saved theme (or the system preference) to <html> before the first paint
 * of the app pages. Replaces the inline <script> React 19 warns about in the root layout.
 */
export function useApplyStoredTheme(): void {
  useLayoutEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
      /* storage blocked: fall back to the system preference */
    }
    const dark =
      stored === "dark" ||
      (!stored && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    emit();
    // Pages outside the app (landing, sign-in, 3D twin) have their own fixed colours.
    return () => document.documentElement.classList.remove("dark");
  }, []);
}
