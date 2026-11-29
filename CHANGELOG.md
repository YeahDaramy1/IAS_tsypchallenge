# Changelog

## 2026-11-29

### Added
- Sidebar de tableau de bord pilotée par `components/navigation/navConfig.ts`, avec groupes repliables, mode icônes seul, drawer mobile, thème clair/sombre et états actifs.
- Visibilité par rôle via `hooks/useCurrentRole.ts` (mock localStorage) et règles de lecture seule dans la config.
- Composant réutilisable `ProvenanceBadge` avec quatre provenances visuellement distinctes.
- Layout `DashboardShell` et pages placeholder pour les 26 routes demandées.
- Documentation d’ajout d’un élément de navigation dans `frontend/web-app/README.md`.
- `FUTURE_WORK.md` pour le suivi des travaux à venir.

### Changed
- `app/layout.tsx` utilisera désormais le shell du tableau de bord, la langue `fr` et le script de thème sans flash.
- `app/page.tsx` redirige vers `/dashboard`.
- `app/globals.css` active la variante sombre par classe `.dark`.

### Not changed
- Aucune dépendance ajoutée ni modification de `package.json`, `package-lock.json` ou `next.config.ts`.
- Aucun `react-router-dom` : le routing reste celui de Next.js App Router.
