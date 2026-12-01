"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { me, type SessionUser } from "@/lib/auth-api";

const SessionContext = createContext<SessionUser | null>(null);

/** Signed-in user (null while checking, or when the API is unreachable). */
export const useSessionUser = () => useContext(SessionContext);

/**
 * Lets signed-in users through; sends signed-out visitors to /login?next=<page>.
 * If the API can't be reached the page still opens (demo without backend), with no user.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<"checking" | "ok">("checking");
  const [user, setUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    let cancelled = false;
    me().then((u) => {
      if (cancelled) return;
      if (u === null) {
        router.replace(`/login?next=${encodeURIComponent(pathname)}`);
        return;
      }
      setUser(u === "offline" ? null : u);
      setState("ok");
    });
    return () => {
      cancelled = true;
    };
  }, [router, pathname]);

  // The page is always rendered (Next.js needs the segment for instant navigation);
  // while the session is checked it stays hidden and inert under a small loader.
  const checking = state === "checking";
  return (
    <SessionContext.Provider value={user}>
      <div inert={checking} aria-busy={checking} className={checking ? "invisible" : undefined}>
        {children}
      </div>
      {checking && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-black" role="status">
          <span className="sr-only">Vérification de la session…</span>
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/40">Session…</span>
        </div>
      )}
    </SessionContext.Provider>
  );
}
