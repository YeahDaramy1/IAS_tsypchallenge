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
import { LanguageSwitcher } from "@/components/i18n/LanguageSwitcher";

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
    <div className="min-h-screen bg-milk font-sans text-ink antialiased">
      <a
        href="#contenu-principal"
        className="sr-only bg-[#0369a1] px-3 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-white focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[70]"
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
          collapsed ? "md:ps-[68px]" : "md:ps-[264px]",
        )}
      >
        <header className="sticky top-0 z-30 flex h-14 items-center gap-4 border-b border-ink/[0.11] bg-milk px-4 sm:px-6">
          <button
            ref={hamburgerRef}
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Ouvrir le menu de navigation"
            aria-controls="dashboard-sidebar"
            aria-expanded={mobileOpen}
            className="grid size-8 shrink-0 place-items-center text-ink/68 transition-colors hover:bg-ink/[0.048] hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#075985] md:hidden"
          >
            <Icon name="menu" size={18} />
          </button>

          <nav aria-label="Fil d'Ariane" className="min-w-0 font-mono text-[11px] uppercase tracking-[0.08em]">
            <span className="text-ink/55">Plateforme</span>
            <span className="mx-2 text-ink/55">/</span>
            <span key={section.label} className="app-enter inline-block text-ink/80">
              {section.label}
            </span>
          </nav>

          <div className="ms-auto flex min-w-0 items-center gap-3">
            <LanguageSwitcher />
            {user ? (
              <div className="hidden min-w-0 text-end leading-tight sm:block" title={user.email}>
                <p className="truncate text-[13px] text-ink">{user.fullName}</p>
                <p className="truncate font-mono text-[11px] uppercase tracking-[0.14em] text-ink/55">
                  {roleLabel}
                </p>
              </div>
            ) : (
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink/55">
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
