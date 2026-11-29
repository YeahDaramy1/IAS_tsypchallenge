"use client";

import { useSyncExternalStore } from "react";
import {
  ROLES,
  ROLE_LABELS,
  type Role,
} from "@/components/navigation/navConfig";

export const ROLE_STORAGE_KEY = "ias.currentRole";
export const DEFAULT_ROLE: Role = "admin";

const MOCK_USER_NAME = "Camille Martin";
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

function readRole(): Role {
  if (typeof window === "undefined") return DEFAULT_ROLE;
  const stored = window.localStorage.getItem(ROLE_STORAGE_KEY);
  return ROLES.find((role) => role === stored) ?? DEFAULT_ROLE;
}

function getSnapshot(): Role {
  return readRole();
}

function getServerSnapshot(): Role {
  return DEFAULT_ROLE;
}

export function setMockRole(role: Role): void {
  window.localStorage.setItem(ROLE_STORAGE_KEY, role);
  emit();
}

export function clearMockRole(): void {
  window.localStorage.removeItem(ROLE_STORAGE_KEY);
  emit();
}

export function useCurrentRole() {
  const role = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return {
    role,
    roleLabel: ROLE_LABELS[role],
    userName: MOCK_USER_NAME,
    setRole: setMockRole,
  };
}
