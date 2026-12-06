import type { ReactNode, SVGProps } from "react";

export const iconNames = [
  "logo",
  "dashboard",
  "reception",
  "cuves",
  "lots",
  "produitsFinis",
  "evenements",
  "consommables",
  "remplacements",
  "interventions",
  "rappels",
  "operations",
  "cip",
  "sterilisation",
  "analyseLait",
  "incidents",
  "chronologie",
  "classementIa",
  "anomalies",
  "equipements",
  "comparaison",
  "rapports",
  "structure",
  "utilisateurs",
  "integrations",
  "logs",
  "chevronDown",
  "panelLeftClose",
  "panelLeftOpen",
  "menu",
  "close",
  "logout",
  "sun",
  "moon",
  "lock",
  "reel",
  "manuel",
  "simule",
  "algorithme",
  "chat",
  "send",
] as const;

export type IconName = (typeof iconNames)[number];

const shapes: Record<IconName, ReactNode> = {
  logo: (
    <>
      <path d="M12 2.75c3.2 4.1 5.4 6.9 5.4 10a5.4 5.4 0 0 1-10.8 0c0-3.1 2.2-5.9 5.4-10Z" />
      <path d="M9.2 14.1c.8 1.2 1.8 1.8 3 1.8" />
    </>
  ),
  dashboard: (
    <>
      <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
    </>
  ),
  reception: (
    <>
      <path d="M3 7.5h11v9H3z" />
      <path d="M14 10.5h3.6l3.4 3.2v2.8h-7z" />
      <circle cx="7" cy="18" r="1.6" />
      <circle cx="17.5" cy="18" r="1.6" />
    </>
  ),
  cuves: (
    <>
      <path d="M6 3.5h12a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z" />
      <path d="M4 9.5h16" />
      <path d="M9 3.5v6" />
      <path d="M15 3.5v6" />
      <path d="M8 15.5h8" />
    </>
  ),
  lots: (
    <>
      <path d="m12 3 8.5 4.5L12 12 3.5 7.5 12 3Z" />
      <path d="m3.5 12 8.5 4.5 8.5-4.5" />
      <path d="m3.5 16.5 8.5 4.5 8.5-4.5" />
    </>
  ),
  produitsFinis: (
    <>
      <path d="M5 8.5 12 4l7 4.5v8L12 21l-7-4.5v-8Z" />
      <path d="m5 8.5 7 4.5 7-4.5" />
      <path d="M12 13v8" />
      <path d="m8.5 6.2 7 4.6" />
    </>
  ),
  evenements: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4" />
      <path d="M16 3v4" />
      <path d="M3 10h18" />
      <path d="m8.5 15 2 2 5-5" />
    </>
  ),
  consommables: (
    <>
      <path d="M7 3.5h10a2 2 0 0 1 2 2v15l-7-3-7 3v-15a2 2 0 0 1 2-2Z" />
      <path d="M9 8h6" />
      <path d="M9 12h4" />
    </>
  ),
  remplacements: (
    <>
      <path d="M4 8a8 8 0 0 1 13.5-3.2L20 7" />
      <path d="M20 3.5V7h-3.5" />
      <path d="M20 16a8 8 0 0 1-13.5 3.2L4 17" />
      <path d="M4 20.5V17h3.5" />
    </>
  ),
  interventions: (
    <>
      <path d="M14.5 6.5a4.5 4.5 0 0 0-5.8 5.8L4 17v3h3l4.7-4.7a4.5 4.5 0 0 0 5.8-5.8L14.5 12 12 9.5l2.5-3Z" />
    </>
  ),
  rappels: (
    <>
      <path d="M18 8.5a6 6 0 0 0-12 0c0 6-2.5 7-2.5 7h17S18 14.5 18 8.5Z" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </>
  ),
  operations: (
    <>
      <path d="M3 21h18" />
      <path d="M5 21V10l7 4V10l7 4v7" />
      <path d="M9 21v-4h2v4" />
      <path d="M16 6.5h.01" />
      <path d="M19 4.5h.01" />
    </>
  ),
  cip: (
    <>
      <path d="M12 3c3 3.8 5 6.4 5 9a5 5 0 0 1-10 0c0-2.6 2-5.2 5-9Z" />
      <path d="M9.5 14.2c.7 1 1.5 1.5 2.5 1.5" />
      <path d="M6 21h12" />
    </>
  ),
  sterilisation: (
    <>
      <path d="M12 3s6 2.5 6 9v5l-6 4-6-4v-5c0-6.5 6-9 6-9Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  analyseLait: (
    <>
      <path d="M10 3h4" />
      <path d="M11 3v6.2L6.8 17a3 3 0 0 0 2.6 4.5h5.2A3 3 0 0 0 17.2 17L13 9.2V3" />
      <path d="M9 15h6" />
    </>
  ),
  incidents: (
    <>
      <path d="M12 3.5 21 19H3l9-15.5Z" />
      <path d="M12 9v4.5" />
      <path d="M12 16.5h.01" />
    </>
  ),
  chronologie: (
    <>
      <path d="M5 5v13a2 2 0 0 0 2 2h12" />
      <circle cx="9" cy="9" r="2" />
      <circle cx="15" cy="15" r="2" />
      <path d="M11 9h7" />
      <path d="M6 15h7" />
    </>
  ),
  classementIa: (
    <>
      <path d="m12 3 2.3 5.2L20 9l-4 4 1 6-5-2.7L7 19l1-6-4-4 5.7-.8L12 3Z" />
    </>
  ),
  anomalies: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
      <path d="M10.5 7.5v3" />
      <path d="M10.5 13.5h.01" />
    </>
  ),
  equipements: (
    <>
      <rect x="4" y="4" width="16" height="12" rx="2" />
      <path d="M8 20h8" />
      <path d="M12 16v4" />
      <circle cx="9" cy="10" r="1.5" />
      <path d="M13 9h4" />
      <path d="M13 12h3" />
    </>
  ),
  comparaison: (
    <>
      <path d="M4 7h16" />
      <path d="m7 4-3 3 3 3" />
      <path d="M20 17H4" />
      <path d="m17 14 3 3-3 3" />
    </>
  ),
  rapports: (
    <>
      <path d="M6 3h9l4 4v14H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
      <path d="M15 3v4h4" />
      <path d="M8 12h8" />
      <path d="M8 16h6" />
    </>
  ),
  structure: (
    <>
      <path d="M4 21h16" />
      <path d="M6 21V8l6-4 6 4v13" />
      <path d="M10 21v-5h4v5" />
      <path d="M9 10h.01" />
      <path d="M15 10h.01" />
      <path d="M9 13h.01" />
      <path d="M15 13h.01" />
    </>
  ),
  utilisateurs: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 20a6 6 0 0 1 12 0" />
      <path d="M16 5a3.5 3.5 0 0 1 0 7" />
      <path d="M17 14.5a5.5 5.5 0 0 1 4 5.5" />
    </>
  ),
  integrations: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
      <path d="M10 6.5h4a3 3 0 0 1 3 3V14" />
      <path d="M14 10.5h3" />
    </>
  ),
  logs: (
    <>
      <path d="M6 3h12a2 2 0 0 1 2 2v16l-4-2-4 2-4-2-4 2V5a2 2 0 0 1 2-2Z" />
      <path d="M9 8h6" />
      <path d="M9 12h6" />
      <path d="M9 16h3" />
    </>
  ),
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chat: (
    <>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.2 3.6a.4.4 0 0 1-.65-.3V16h-.15A1.5 1.5 0 0 1 4 14.5Z" />
      <path d="M8.5 9.25h7" />
      <path d="M8.5 12.25h4.5" />
    </>
  ),
  send: (
    <>
      <path d="m4 12 16-8-5.5 16-3-6.5Z" />
      <path d="m11.5 13.5 3-4" />
    </>
  ),
  panelLeftClose: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
      <path d="m15.5 9-3 3 3 3" />
    </>
  ),
  panelLeftOpen: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
      <path d="m12.5 9 3 3-3 3" />
    </>
  ),
  menu: (
    <>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </>
  ),
  close: (
    <>
      <path d="m6 6 12 12" />
      <path d="m18 6-12 12" />
    </>
  ),
  logout: (
    <>
      <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" />
      <path d="M15 16l4-4-4-4" />
      <path d="M19 12H9" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="M4.9 4.9l1.4 1.4" />
      <path d="M17.7 17.7l1.4 1.4" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m4.9 19.1 1.4-1.4" />
      <path d="m17.7 6.3 1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" />,
  lock: (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  reel: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6" />
      <path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" />
    </>
  ),
  manuel: (
    <>
      <path d="m4 20 4.5-1 10-10-3.5-3.5-10 10L4 20Z" />
      <path d="m14.5 6.5 3.5 3.5" />
    </>
  ),
  simule: (
    <>
      <path d="M10 3v6.2L6 17a3 3 0 0 0 2.6 4.5h6.8A3 3 0 0 0 18 17l-4-7.8V3" />
      <path d="M8.5 15h7" />
      <path d="M9.8 18h.01" />
      <path d="M13.2 19h.01" />
    </>
  ),
  algorithme: (
    <>
      <rect x="8" y="8" width="8" height="8" rx="2" />
      <path d="M12 2v3" />
      <path d="M12 19v3" />
      <path d="M2 12h3" />
      <path d="M19 12h3" />
      <path d="m5 5 2 2" />
      <path d="m17 17 2 2" />
      <path d="m19 5-2 2" />
      <path d="m5 19 2-2" />
    </>
  ),
};

type IconProps = Omit<SVGProps<SVGSVGElement>, "name"> & {
  name: IconName;
  size?: number;
};

export function Icon({ name, size = 20, className, ...props }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {shapes[name]}
    </svg>
  );
}
