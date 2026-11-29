"use client";

import { useSyncExternalStore } from "react";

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
