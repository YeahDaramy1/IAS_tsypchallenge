This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Dashboard navigation (projet existant)

La stack du projet est inchangée : Next.js App Router, React, TypeScript et Tailwind. Aucune dépendance n’a été ajoutée ; les icônes sont des SVG locaux définis dans `components/ui/Icon.tsx`.

```bash
npm ci
npm run dev
```

Le tableau de bord est disponible sur `http://localhost:3000/dashboard`.

### Tester les rôles

Le rôle est mocké par `hooks/useCurrentRole.ts` (`admin` par défaut). Pour tester une autre visibilité, dans la console du navigateur :

```js
localStorage.setItem("ias.currentRole", "controle_qualite");
location.reload();
```

Rôles acceptés : `admin`, `controle_qualite`, `technicien`. Pour revenir au défaut : `localStorage.removeItem("ias.currentRole")`. Le rôle actif est affiché dans le pied de la sidebar. Le thème peut être forcé avec `localStorage.setItem("ias.theme", "dark" | "light")`.

Répartition actuelle, définie dans `components/navigation/navConfig.ts` :

- `admin` : tout, y compris la Configuration.
- `controle_qualite` : Tableau de bord, Analyse du lait, Production & Traçabilité, Événements.
- `technicien` : Tableau de bord, Consommables & Interventions, Opérations, Investigation, Historiques & Rapports, Événements.

### Ajouter un élément de navigation

1. Modifier uniquement `components/navigation/navConfig.ts`.
2. Ajouter un objet avec `label` (en français), `icon` (un nom de `IconName`), `path`, `allowedRoles`, et facultativement `readOnlyRoles`, `hint` ou `children` pour un groupe.
3. Créer la page correspondante dans `app/<path>/page.tsx` avec `return <PagePlaceholder />;` pour un placeholder.
4. Si besoin d’une nouvelle icône, ajouter son nom à `iconNames` puis sa forme SVG dans `shapes` dans `components/ui/Icon.tsx`.
5. Aucune modification de `Sidebar.tsx` n’est nécessaire : elle lit la config et déduit les rôles, le groupe actif et l’état de lecture seule.

Utiliser les constantes `ALL_ROLES` et `ADMIN_ONLY` (ou un tableau de rôles explicite) pour rendre les changements de permissions simples.

### Badge de provenance

```tsx
import { ProvenanceBadge } from "@/components/ProvenanceBadge";

<ProvenanceBadge type="reel" />
<ProvenanceBadge type="simule" />
```

Types disponibles : `reel` (Réel, vert), `manuel` (Manuel, bleu), `simule` (Simulé, orange, bordure pointillée) et `algorithme` (Algorithme, violet). Chaque placeholder contient un exemple d’utilisation.
