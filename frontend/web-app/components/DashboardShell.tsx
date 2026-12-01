"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Sidebar } from "@/components/navigation/Sidebar";
import { getNavMeta } from "@/components/navigation/navConfig";
import { useSessionUser } from "@/components/auth/AuthGate";
import { logout } from "@/lib/auth-api";
import { clearMockRole, useCurrentRole } from "@/hooks/useCurrentRole";
import { Icon } from "@/components/ui/Icon";
import { cx } from "@/lib/cx";

type DashboardShellProps = {
  children: ReactNode;
};

/** App frame in the landing-page system: black, hairline borders, Geist + Geist Mono, one blue accent. */
export function DashboardShell({ children }: DashboardShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const hamburgerRef = useRef<HTMLButtonElement | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const user = useSessionUser();
  const { role, roleLabel } = useCurrentRole();
  const section = getNavMeta(pathname, role);

  const closeMobile = useCallback(() => {
    if (!mobileOpen) return;
    setMobileOpen(false);
    window.requestAnimationFrame(() => hamburgerRef.current?.focus());
  }, [mobileOpen]);

  const handleLogout = async () => {
    clearMockRole();
    closeMobile();
    await logout();
    router.push("/login");
  };

  return (
    <div className="min-h-screen bg-black font-sans text-white antialiased">
      <a
        href="#contenu-principal"
        className="sr-only bg-[#2b3bff] px-3 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70]"
      >
        Aller au contenu principal
      </a>

      <Sidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onToggleCollapsed={() => setCollapsed((value) => !value)}
        onCloseMobile={closeMobile}
        onLogout={handleLogout}
      />

      <div
        className={cx(
          "transition-[padding] duration-200",
          collapsed ? "md:pl-[68px]" : "md:pl-[264px]",
        )}
      >
        <header className="sticky top-0 z-30 flex h-14 items-center gap-4 border-b border-white/[0.08] bg-black px-4 sm:px-6">
          <button
            ref={hamburgerRef}
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Ouvrir le menu de navigation"
            aria-controls="dashboard-sidebar"
            aria-expanded={mobileOpen}
            className="grid size-8 shrink-0 place-items-center text-white/60 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#4453ff] md:hidden"
          >
            <Icon name="menu" size={18} />
          </button>

          <nav aria-label="Fil d'Ariane" className="min-w-0 font-mono text-[10px] uppercase tracking-[0.16em]">
            <span className="text-white/35">Plateforme</span>
            <span className="mx-2 text-white/20">/</span>
            <span key={section.label} className="app-enter inline-block text-white/80">
              {section.label}
            </span>
          </nav>

          <div className="ml-auto flex min-w-0 items-center gap-3">
            {user ? (
              <div className="hidden min-w-0 text-right leading-tight sm:block" title={user.email}>
                <p className="truncate text-[13px] text-white">{user.fullName}</p>
                <p className="truncate font-mono text-[9px] uppercase tracking-[0.14em] text-white/40">
                  {roleLabel}
                </p>
              </div>
            ) : (
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/40">
                Hors ligne · {roleLabel}
              </span>
            )}
          </div>
        </header>

        <main id="contenu-principal" className="mx-auto w-full max-w-[1400px] px-4 py-8 sm:px-6 lg:px-10">
          {/* keyed on the route: every section change replays the entrance animation */}
          <div key={pathname} className="app-enter">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

export default DashboardShell;
