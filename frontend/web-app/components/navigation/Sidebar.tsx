"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  findActiveGroup,
  isActivePath,
  isNavGroup,
  isReadOnly,
  visibleNavItems,
  type NavGroupItem,
  type NavLinkItem,
} from "@/components/navigation/navConfig";
import { useCurrentRole } from "@/hooks/useCurrentRole";
import { Icon } from "@/components/ui/Icon";
import { Tooltip } from "@/components/ui/Tooltip";
import { cx } from "@/lib/cx";

const rowBase =
  "relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950";
const rowInactive =
  "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100";
const rowActive = "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300";
const rowGroupOpen =
  "bg-slate-100/80 text-slate-900 dark:bg-slate-800/70 dark:text-slate-100";

function groupDomId(label: string): string {
  const slug = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `sidebar-group-${slug}`;
}

type NavLinkRowProps = {
  item: NavLinkItem;
  compact: boolean;
  nested: boolean;
  active: boolean;
  readOnly: boolean;
  onNavigate: () => void;
};

function NavLinkRow({
  item,
  compact,
  nested,
  active,
  readOnly,
  onNavigate,
}: NavLinkRowProps) {
  return (
    <li>
      <Tooltip
        label={item.label}
        description={readOnly ? "Accès en lecture seule" : undefined}
        enabled={compact}
      >
        <Link
          href={item.path}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          aria-label={
            compact
              ? `${item.label}${readOnly ? " — lecture seule" : ""}`
              : undefined
          }
          className={cx(
            rowBase,
            active ? rowActive : rowInactive,
            compact && "justify-center px-0",
            nested && !compact && "pl-9",
          )}
        >
          <Icon
            name={item.icon}
            size={19}
            className={cx("shrink-0", active && "text-sky-600 dark:text-sky-400")}
          />
          {!compact ? (
            <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
          ) : null}
          {!compact && readOnly ? (
            <span className="ml-auto shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              Lecture seule
            </span>
          ) : null}
        </Link>
      </Tooltip>
    </li>
  );
}

type NavGroupRowProps = {
  item: NavGroupItem;
  compact: boolean;
  open: boolean;
  domId: string;
  onToggle: () => void;
  children: ReactNode;
};

function NavGroupRow({
  item,
  compact,
  open,
  domId,
  onToggle,
  children,
}: NavGroupRowProps) {
  return (
    <li>
      <Tooltip
        label={item.label}
        description={open ? "Replier le groupe" : "Déplier le groupe"}
        enabled={compact}
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={domId}
          aria-label={compact ? item.label : undefined}
          className={cx(
            rowBase,
            open ? rowGroupOpen : rowInactive,
            compact && "justify-center px-0",
          )}
        >
          <Icon name={item.icon} size={19} className="shrink-0" />
          {!compact ? (
            <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
          ) : null}
          {!compact ? (
            <Icon
              name="chevronDown"
              size={16}
              className={cx(
                "shrink-0 text-slate-400 transition-transform duration-200",
                open && "rotate-180",
              )}
            />
          ) : null}
          {compact && open ? (
            <span className="absolute bottom-1.5 right-1.5 size-1.5 rounded-full bg-sky-500" />
          ) : null}
        </button>
      </Tooltip>
      <ul
        id={domId}
        hidden={!open}
        className={cx(
          "mt-1 space-y-1",
          !compact && "ml-3 border-l border-slate-200 pl-2 dark:border-slate-800",
        )}
      >
        {children}
      </ul>
    </li>
  );
}

type SidebarProps = {
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapsed: () => void;
  onCloseMobile: () => void;
  onLogout: () => void;
};

export function Sidebar({
  collapsed,
  mobileOpen,
  onToggleCollapsed,
  onCloseMobile,
  onLogout,
}: SidebarProps) {
  const pathname = usePathname();
  const { role, roleLabel, userName } = useCurrentRole();
  const items = useMemo(() => visibleNavItems(role), [role]);
  const activeGroup = useMemo(
    () => findActiveGroup(items, pathname),
    [items, pathname],
  );
  const [groupState, setGroupState] = useState<{
    activeKey: string | null;
    open: string[];
  }>({ activeKey: activeGroup, open: activeGroup ? [activeGroup] : [] });
  const navRef = useRef<HTMLElement | null>(null);
  const compact = collapsed && !mobileOpen;

  let openGroups: string[] = [];
  if (groupState.activeKey === activeGroup) {
    openGroups = groupState.open;
  } else if (activeGroup) {
    openGroups = [activeGroup];
  }

  useEffect(() => {
    if (!mobileOpen) return;
    navRef.current?.querySelector<HTMLElement>("a, button")?.focus();
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseMobile();
    };
    const previousOverflow = document.body.style.overflow;

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen, onCloseMobile]);

  const toggleGroup = (label: string) => {
    setGroupState({
      activeKey: activeGroup,
      open: openGroups.includes(label)
        ? openGroups.filter((group) => group !== label)
        : [...openGroups, label],
    });
  };

  const initials = userName
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Fermer le menu de navigation"
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-sm md:hidden"
        />
      ) : null}

      <aside
        id="dashboard-sidebar"
        aria-label="Navigation latérale"
        className={cx(
          "fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col border-r border-slate-200 bg-white text-slate-700 shadow-xl transition-[width,transform] duration-200 md:shadow-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200",
          collapsed ? "md:w-[76px]" : "md:w-[280px]",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
          "md:translate-x-0",
        )}
      >
        <div
          className={cx(
            "flex h-16 shrink-0 items-center border-b border-slate-200 dark:border-slate-800",
            compact ? "justify-center px-2" : "gap-3 px-4",
          )}
        >
          {compact ? (
            <Tooltip label="Déployer la navigation" enabled>
              <button
                type="button"
                onClick={onToggleCollapsed}
                aria-label="Déployer la navigation"
                className="grid size-10 place-items-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <Icon name="panelLeftOpen" size={20} />
              </button>
            </Tooltip>
          ) : (
            <>
              <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-sky-600 text-white shadow-sm shadow-sky-600/30">
                <Icon name="logo" size={21} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                  Traçabilité Laitière
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  Plateforme intelligente
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleCollapsed}
                aria-label="Réduire la navigation"
                className="hidden size-8 shrink-0 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 md:grid dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <Icon name="panelLeftClose" size={18} />
              </button>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Fermer le menu"
                className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 md:hidden dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <Icon name="close" size={18} />
              </button>
            </>
          )}
        </div>

        <nav
          ref={navRef}
          aria-label="Navigation principale"
          className="min-h-0 flex-1 overflow-y-auto px-3 py-4"
        >
          <ul className="space-y-1">
            {items.map((item) => {
              if (isNavGroup(item)) {
                return (
                  <NavGroupRow
                    key={item.label}
                    item={item}
                    compact={compact}
                    open={openGroups.includes(item.label)}
                    domId={groupDomId(item.label)}
                    onToggle={() => toggleGroup(item.label)}
                  >
                    {item.children.map((child) => (
                      <NavLinkRow
                        key={child.path}
                        item={child}
                        compact={compact}
                        nested
                        active={isActivePath(pathname, child.path)}
                        readOnly={
                          isReadOnly(item, role) || isReadOnly(child, role)
                        }
                        onNavigate={onCloseMobile}
                      />
                    ))}
                  </NavGroupRow>
                );
              }

              return (
                <NavLinkRow
                  key={item.path}
                  item={item}
                  compact={compact}
                  nested={false}
                  active={isActivePath(pathname, item.path)}
                  readOnly={isReadOnly(item, role)}
                  onNavigate={onCloseMobile}
                />
              );
            })}
          </ul>
        </nav>

        <div
          className={cx(
            "shrink-0 border-t border-slate-200 p-3 dark:border-slate-800",
            compact && "flex justify-center",
          )}
        >
          {compact ? (
            <Tooltip
              label={`${userName} — ${roleLabel}. Déconnexion`}
              enabled
            >
              <button
                type="button"
                onClick={onLogout}
                aria-label="Déconnexion"
                className="grid size-10 place-items-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <Icon name="logout" size={19} />
              </button>
            </Tooltip>
          ) : (
            <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-900/80">
              <div className="grid size-9 shrink-0 place-items-center rounded-full bg-sky-100 text-xs font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{userName}</p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {roleLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Déconnexion"
                title="Déconnexion"
                className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-white hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <Icon name="logout" size={17} />
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

export default Sidebar;
