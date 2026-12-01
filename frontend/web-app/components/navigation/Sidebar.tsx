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

// Same system as the landing page: black, hairlines, square, one blue accent.
const rowBase =
  "relative flex w-full items-center gap-3 px-3 py-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#4453ff]";
const rowInactive = "text-white/55 hover:bg-white/[0.04] hover:text-white";
const rowActive =
  "app-nav-active bg-white/[0.06] text-white before:absolute before:inset-y-0 before:left-0 before:w-[2px] before:bg-[#2b3bff]";
const rowGroupOpen = "text-white";
const iconButton =
  "grid size-8 shrink-0 place-items-center text-white/45 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#4453ff]";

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
  index?: number;
  item: NavLinkItem;
  compact: boolean;
  nested: boolean;
  active: boolean;
  readOnly: boolean;
  onNavigate: () => void;
};

function NavLinkRow({
  index,
  item,
  compact,
  nested,
  active,
  readOnly,
  onNavigate,
}: NavLinkRowProps) {
  return (
    <li className={index !== undefined ? "app-rise" : undefined} style={index !== undefined ? { ["--i" as string]: index } : undefined}>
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
            size={17}
            className={cx("shrink-0", active ? "text-white" : "text-white/40")}
          />
          {!compact ? (
            <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
          ) : null}
          {!compact && readOnly ? (
            <span className="ml-auto shrink-0 border border-white/15 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-white/45">
              Lecture
            </span>
          ) : null}
        </Link>
      </Tooltip>
    </li>
  );
}

type NavGroupRowProps = {
  index: number;
  item: NavGroupItem;
  compact: boolean;
  open: boolean;
  domId: string;
  onToggle: () => void;
  children: ReactNode;
};

function NavGroupRow({
  index,
  item,
  compact,
  open,
  domId,
  onToggle,
  children,
}: NavGroupRowProps) {
  return (
    <li className="app-rise" style={{ ["--i" as string]: index }}>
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
          <Icon name={item.icon} size={17} className="shrink-0 text-white/40" />
          {!compact ? (
            <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
          ) : null}
          {!compact ? (
            <Icon
              name="chevronDown"
              size={16}
              className={cx(
                "shrink-0 text-white/35 transition-transform duration-200",
                open && "rotate-180",
              )}
            />
          ) : null}
          {compact && open ? (
            <span className="absolute bottom-1.5 right-1.5 size-1 bg-[#2b3bff]" />
          ) : null}
        </button>
      </Tooltip>
      <ul
        id={domId}
        hidden={!open}
        className={cx(
          "app-enter mt-0.5 space-y-0.5",
          !compact && "ml-[21px] border-l border-white/[0.08]",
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
          className="fixed inset-0 z-40 bg-black/70 md:hidden"
        />
      ) : null}

      <aside
        id="dashboard-sidebar"
        aria-label="Navigation latérale"
        className={cx(
          "fixed inset-y-0 left-0 z-50 flex w-[264px] flex-col border-r border-white/[0.08] bg-[#050506] text-white transition-[width,transform] duration-200",
          collapsed ? "md:w-[68px]" : "md:w-[264px]",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
          "md:translate-x-0",
        )}
      >
        <div
          className={cx(
            "flex h-14 shrink-0 items-center border-b border-white/[0.08]",
            compact ? "justify-center px-2" : "gap-3 px-5",
          )}
        >
          {compact ? (
            <Tooltip label="Déployer la navigation" enabled>
              <button
                type="button"
                onClick={onToggleCollapsed}
                aria-label="Déployer la navigation"
                className={iconButton}
              >
                <Icon name="panelLeftOpen" size={18} />
              </button>
            </Tooltip>
          ) : (
            <>
              <Link href="/" className="min-w-0 flex-1" aria-label="MilkScan — accueil">
                <p className="truncate text-[13px] tracking-[0.32em] text-white">
                  MILKSCAN
                </p>
                <p className="mt-0.5 truncate font-mono text-[9px] uppercase tracking-[0.16em] text-white/40">
                  Traçabilité laitière
                </p>
              </Link>
              <button
                type="button"
                onClick={onToggleCollapsed}
                aria-label="Réduire la navigation"
                className={cx(iconButton, "hidden md:grid")}
              >
                <Icon name="panelLeftClose" size={18} />
              </button>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Fermer le menu"
                className={cx(iconButton, "md:hidden")}
              >
                <Icon name="close" size={18} />
              </button>
            </>
          )}
        </div>

        <nav
          ref={navRef}
          aria-label="Navigation principale"
          className="min-h-0 flex-1 overflow-y-auto px-2 py-4"
        >
          {!compact ? (
            <p className="mb-2 px-3 font-mono text-[9px] uppercase tracking-[0.2em] text-white/30">
              Navigation
            </p>
          ) : null}
          <ul className="space-y-0.5">
            {items.map((item, index) => {
              if (isNavGroup(item)) {
                return (
                  <NavGroupRow
                    key={item.label}
                    index={index}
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
                  index={index}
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
            "shrink-0 border-t border-white/[0.08] p-2",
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
                className={cx(iconButton, "size-10")}
              >
                <Icon name="logout" size={17} />
              </button>
            </Tooltip>
          ) : (
            <div className="flex items-center gap-3 p-2">
              <div className="grid size-8 shrink-0 place-items-center border border-white/15 font-mono text-[10px] tracking-[0.08em] text-white/80">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] text-white">{userName}</p>
                <p className="truncate font-mono text-[9px] uppercase tracking-[0.14em] text-white/40">
                  {roleLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Déconnexion"
                title="Déconnexion"
                className={iconButton}
              >
                <Icon name="logout" size={16} />
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

export default Sidebar;
