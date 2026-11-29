import type { IconName } from "@/components/ui/Icon";

export const ROLES = ["admin", "technicien", "operateur", "responsable"] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Administrateur",
  technicien: "Technicien",
  operateur: "Opérateur",
  responsable: "Responsable",
};

export const ALL_ROLES: readonly Role[] = ROLES;
const ADMIN_ONLY: readonly Role[] = ["admin"];
const PRODUCTION_ROLES: readonly Role[] = ["admin", "technicien", "operateur", "responsable"];
const TECHNICAL_ROLES: readonly Role[] = ["admin", "technicien", "responsable"];

type NavBase = {
  label: string;
  icon: IconName;
  allowedRoles: readonly Role[];
  readOnlyRoles?: readonly Role[];
  hint?: string;
};

export type NavLinkItem = NavBase & {
  path: string;
  children?: never;
};

export type NavGroupItem = NavBase & {
  children: readonly NavLinkItem[];
  path?: never;
};

export type NavItem = NavLinkItem | NavGroupItem;

const config = [
  {
    label: "Tableau de bord",
    icon: "dashboard",
    path: "/dashboard",
    allowedRoles: ALL_ROLES,
    hint: "Vue d’ensemble de la plateforme.",
  },
  {
    label: "Production & Traçabilité",
    icon: "cuves",
    allowedRoles: PRODUCTION_ROLES,
    readOnlyRoles: ["technicien", "operateur"],
    children: [
      {
        label: "Réception matières premières",
        icon: "reception",
        path: "/production/reception",
        allowedRoles: ALL_ROLES,
      },
      {
        label: "Cuves et transferts",
        icon: "cuves",
        path: "/production/cuves",
        allowedRoles: ALL_ROLES,
      },
      {
        label: "Lots de production",
        icon: "lots",
        path: "/production/lots",
        allowedRoles: ALL_ROLES,
      },
      {
        label: "Lots de produits finis",
        icon: "produitsFinis",
        path: "/production/produits-finis",
        allowedRoles: ALL_ROLES,
      },
    ],
  },
  {
    label: "Événements",
    icon: "evenements",
    path: "/evenements",
    allowedRoles: ALL_ROLES,
    hint: "Liste, filtres et création manuelle d’événements.",
  },
  {
    label: "Consommables & Interventions",
    icon: "consommables",
    allowedRoles: TECHNICAL_ROLES,
    readOnlyRoles: ["responsable"],
    children: [
      {
        label: "Consommables",
        icon: "consommables",
        path: "/consommables",
        allowedRoles: TECHNICAL_ROLES,
      },
      {
        label: "Remplacements",
        icon: "remplacements",
        path: "/consommables/remplacements",
        allowedRoles: TECHNICAL_ROLES,
      },
      {
        label: "Interventions",
        icon: "interventions",
        path: "/consommables/interventions",
        allowedRoles: TECHNICAL_ROLES,
      },
      {
        label: "Rappels",
        icon: "rappels",
        path: "/consommables/rappels",
        allowedRoles: TECHNICAL_ROLES,
      },
    ],
  },
  {
    label: "Opérations",
    icon: "operations",
    allowedRoles: PRODUCTION_ROLES,
    readOnlyRoles: ["operateur"],
    children: [
      {
        label: "Production",
        icon: "operations",
        path: "/operations/production",
        allowedRoles: PRODUCTION_ROLES,
      },
      {
        label: "Cycles CIP",
        icon: "cip",
        path: "/operations/cip",
        allowedRoles: PRODUCTION_ROLES,
      },
      {
        label: "Stérilisation",
        icon: "sterilisation",
        path: "/operations/sterilisation",
        allowedRoles: PRODUCTION_ROLES,
      },
    ],
  },
  {
    label: "Analyse du lait",
    icon: "analyseLait",
    path: "/analyse-lait",
    allowedRoles: ["admin", "responsable"],
    hint: "Mesures IoT.",
  },
  {
    label: "Investigation",
    icon: "incidents",
    allowedRoles: TECHNICAL_ROLES,
    children: [
      {
        label: "Incidents",
        icon: "incidents",
        path: "/investigation/incidents",
        allowedRoles: TECHNICAL_ROLES,
      },
      {
        label: "Chronologie unifiée",
        icon: "chronologie",
        path: "/investigation/chronologie",
        allowedRoles: TECHNICAL_ROLES,
      },
      {
        label: "Classement IA",
        icon: "classementIa",
        path: "/investigation/classement-ia",
        allowedRoles: TECHNICAL_ROLES,
      },
      {
        label: "Anomalies",
        icon: "anomalies",
        path: "/investigation/anomalies",
        allowedRoles: TECHNICAL_ROLES,
      },
    ],
  },
  {
    label: "Historiques & Rapports",
    icon: "rapports",
    allowedRoles: TECHNICAL_ROLES,
    children: [
      {
        label: "Par équipement",
        icon: "equipements",
        path: "/historiques/equipements",
        allowedRoles: TECHNICAL_ROLES,
      },
      {
        label: "Par lot",
        icon: "lots",
        path: "/historiques/lots",
        allowedRoles: TECHNICAL_ROLES,
      },
      {
        label: "Comparaison de périodes",
        icon: "comparaison",
        path: "/historiques/comparaison",
        allowedRoles: TECHNICAL_ROLES,
      },
      {
        label: "Rapports",
        icon: "rapports",
        path: "/rapports",
        allowedRoles: TECHNICAL_ROLES,
      },
    ],
  },
  {
    label: "Configuration",
    icon: "structure",
    allowedRoles: ADMIN_ONLY,
    children: [
      {
        label: "Structure industrielle",
        icon: "structure",
        path: "/config/structure",
        allowedRoles: ADMIN_ONLY,
      },
      {
        label: "Utilisateurs et rôles",
        icon: "utilisateurs",
        path: "/config/utilisateurs",
        allowedRoles: ADMIN_ONLY,
      },
      {
        label: "Intégrations",
        icon: "integrations",
        path: "/config/integrations",
        allowedRoles: ADMIN_ONLY,
        hint: "3D, IoT et service IA.",
      },
      {
        label: "Journal d'audit",
        icon: "logs",
        path: "/config/logs",
        allowedRoles: ADMIN_ONLY,
      },
    ],
  },
] as const satisfies readonly NavItem[];

export const navConfig: readonly NavItem[] = config;

export function isNavGroup(item: NavItem): item is NavGroupItem {
  return "children" in item && item.children !== undefined;
}

export function isAllowed(item: NavItem, role: Role): boolean {
  return item.allowedRoles.includes(role);
}

export function isReadOnly(item: NavItem, role: Role): boolean {
  return item.readOnlyRoles?.includes(role) ?? false;
}

export function isActivePath(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

export function visibleNavItems(role: Role): NavItem[] {
  return navConfig
    .filter((item) => isAllowed(item, role))
    .map((item) => {
      if (!isNavGroup(item)) return item;
      const children = item.children.filter(
        (child) => isAllowed(item, role) && isAllowed(child, role),
      );
      return { ...item, children };
    })
    .filter((item) => !isNavGroup(item) || item.children.length > 0);
}

export function findActiveGroup(items: readonly NavItem[], pathname: string): string | null {
  for (const item of items) {
    if (
      isNavGroup(item) &&
      item.children.some((child) => isActivePath(pathname, child.path))
    ) {
      return item.label;
    }
  }
  return null;
}

export type NavMeta = {
  label: string;
  hint?: string;
  icon: IconName;
  path: string;
  readOnly: boolean;
};

export function getNavMeta(pathname: string, role: Role): NavMeta {
  for (const item of navConfig) {
    if (isNavGroup(item)) {
      const child = item.children.find((candidate) =>
        isActivePath(pathname, candidate.path),
      );
      if (child) {
        return {
          label: child.label,
          hint: child.hint,
          icon: child.icon,
          path: child.path,
          readOnly: isReadOnly(item, role) || isReadOnly(child, role),
        };
      }
      continue;
    }

    if (isActivePath(pathname, item.path)) {
      return {
        label: item.label,
        hint: item.hint,
        icon: item.icon,
        path: item.path,
        readOnly: isReadOnly(item, role),
      };
    }
  }

  return {
    label: "Page inconnue",
    hint: "Cette page n’est pas référencée dans la navigation.",
    icon: "anomalies",
    path: pathname,
    readOnly: false,
  };
}
