"use client";

import { useSyncExternalStore } from "react";
import { useSessionUser } from "@/components/auth/AuthGate";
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

/**
 * Role of the signed-in user (chosen at sign-up, stored by the API). Without a session
 * (API unreachable, demo offline) it falls back to the mock role kept in localStorage.
 */
export function useCurrentRole() {
  const mockRole = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const user = useSessionUser();
  const role: Role = user ? (ROLES.find((r) => r === user.role) ?? "technicien") : mockRole;

  return {
    role,
    roleLabel: ROLE_LABELS[role],
    userName: user?.fullName ?? MOCK_USER_NAME,
    isSessionRole: Boolean(user),
    setRole: setMockRole,
  };
}
