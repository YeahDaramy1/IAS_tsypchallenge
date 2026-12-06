"use client";

import { useSyncExternalStore } from "react";
import { getLang, getServerLang, subscribeLang, type Lang } from "./core";

/** Langue courante ; « fr » au rendu serveur et à l'hydratation, puis la langue choisie. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribeLang, getLang, getServerLang);
}
