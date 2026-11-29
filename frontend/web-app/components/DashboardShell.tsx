"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { Sidebar } from "@/components/navigation/Sidebar";
import { clearMockRole } from "@/hooks/useCurrentRole";
import { toggleTheme, useTheme } from "@/hooks/useTheme";
import { Icon } from "@/components/ui/Icon";
import { cx } from "@/lib/cx";

type DashboardShellProps = {
  children: ReactNode;
};

export function DashboardShell({ children }: DashboardShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { isDark } = useTheme();
  const hamburgerRef = useRef<HTMLButtonElement | null>(null);

  const closeMobile = useCallback(() => {
    if (!mobileOpen) return;
    setMobileOpen(false);
    window.requestAnimationFrame(() => hamburgerRef.current?.focus());
  }, [mobileOpen]);

  const handleLogout = () => {
    clearMockRole();
    closeMobile();
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <a
        href="#contenu-principal"
        className="sr-only rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70]"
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
          collapsed ? "md:pl-[76px]" : "md:pl-[280px]",
        )}
      >
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
          <button
            ref={hamburgerRef}
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Ouvrir le menu de navigation"
            aria-controls="dashboard-sidebar"
            aria-expanded={mobileOpen}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 md:hidden dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Icon name="menu" size={20} />
          </button>

          <p className="truncate text-sm font-semibold md:hidden">
            Plateforme intelligente
          </p>
          <p className="hidden truncate text-sm font-medium text-slate-600 md:block dark:text-slate-300">
            Plateforme intelligente de traçabilité et d’investigation des
            événements de production dans l’industrie laitière
          </p>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              isDark ? "Activer le mode clair" : "Activer le mode sombre"
            }
            className="ml-auto grid size-9 shrink-0 place-items-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Icon name={isDark ? "sun" : "moon"} size={19} />
          </button>
        </header>

        <main
          id="contenu-principal"
          className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}

export default DashboardShell;
