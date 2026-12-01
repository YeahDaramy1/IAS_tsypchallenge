import type { Metadata } from "next";
import Link from "next/link";
import BgImage from "./_landing/BgImage";
import Hero from "./_landing/Hero";
import Reveal from "./_landing/Reveal";

export const metadata: Metadata = {
  title: "MilkScan AI — Dépistage du lait et jumeau numérique de l'usine",
  description:
    "MilkScan AI aide à décider de l'acceptation du lait cru à la réception et suit la ligne de traitement (pasteurisation, stockage, NEP) en temps réel.",
};

const NAV = [
  { href: "#fonctionnement", label: "Fonctionnement" },
  { href: "#usages", label: "Usages" },
  { href: "/usine-3d", label: "Usine 3D" },
  { href: "/dashboard", label: "Tableau de bord" },
  { href: "#limites", label: "Limites" },
];

const STEPS = [
  { n: "01", title: "Réception", text: "pH, conductivité et température du lait cru mesurés à l'arrivée de la citerne ; l'opérateur accepte ou refuse." },
  { n: "02", title: "Pasteurisation HTST", text: "Régénération, chauffage 72 °C / 15 s, chambreur et vanne de dérivation verrouillée." },
  { n: "03", title: "Refroidissement & stockage", text: "Eau glacée, cuve tampon puis cuves de stockage maintenues sous 6 °C." },
  { n: "04", title: "Libération", text: "Second dépistage, contrôle labo si nécessaire, puis libération ou mise en attente du lot." },
];

const USES = [
  { k: "Jumeau numérique 3D", v: "Toute la ligne en 3D : vannes, pompes, échangeurs et cuves, avec écoulements animés et cinq scénarios." },
  { k: "Supervision temps réel", v: "Capteurs, états des vannes, pompes, cuves, lots et événements envoyés en direct au tableau de bord." },
  { k: "Historique PostgreSQL", v: "Chaque session est enregistrée : traçabilité des lots, courbes de capteurs, export CSV." },
  { k: "Nettoyage NEP", v: "Cycle de nettoyage en place en cinq phases (eau, soude, acide), bloqué pendant la production." },
];

const METRICS = [
  { v: "72 °C", l: "consigne HTST" },
  { v: "15 s", l: "temps de chambrage" },
  { v: "6,6–6,8", l: "plage pH de référence" },
  { v: "< 6 °C", l: "stockage" },
];

function Logo() {
  return <span className="text-[15px] tracking-[0.32em] text-white">MILKSCAN</span>;
}

export default function Home() {
  return (
    <div className="min-h-screen bg-black font-sans text-white antialiased">
      <header className="fixed inset-x-0 top-0 z-30 bg-gradient-to-b from-black/85 via-black/50 to-transparent">
        <nav className="relative flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" aria-label="MilkScan AI — accueil">
            <Logo />
          </Link>
          <ul className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-7 font-mono text-[10px] uppercase tracking-[0.12em] text-white/80 lg:flex">
            {NAV.map((n) => (
              <li key={n.label}>
                <Link href={n.href} className="landing-link transition hover:text-white">
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-4">
            <Link
              href="/login"
              className="landing-link whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.12em] text-white/80 transition hover:text-white"
            >
              Connexion
            </Link>
            <Link
              href="/usine-3d"
              className="whitespace-nowrap bg-white/90 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-black transition hover:bg-white"
            >
              Ouvrir la démo
            </Link>
          </div>
        </nav>
      </header>

      <main>
        <Hero />

        {/* Statement + metrics */}
        <section id="fonctionnement" className="relative overflow-hidden border-t border-white/10 px-4 py-32 sm:px-6">
          <BgImage src="/landing/capteur.jpg" fade="left" position="30% center" opacity={0.7} flip />
          <div className="relative mx-auto max-w-6xl">
            <Reveal>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/50">Fonctionnement</p>
              <h2 className="mt-6 max-w-3xl text-[clamp(2rem,4.4vw,3.6rem)] leading-[1.05] tracking-[-0.035em]">
                Des capteurs sur la ligne de lait, une décision dès la réception.
              </h2>
              <p className="mt-6 max-w-xl text-white/60">
                pH, conductivité et température sont mesurés à l&apos;arrivée de chaque citerne. MilkScan AI propose une décision
                d&apos;acceptation à l&apos;opérateur, puis suit le lot jusqu&apos;à la cuve de stockage.
              </p>
            </Reveal>
            <div className="mt-16 grid grid-cols-2 border-t border-white/10 md:grid-cols-4">
              {METRICS.map((m, i) => (
                <Reveal key={m.l} delay={i * 90} className="border-b border-white/10 py-8 pr-4 md:border-b-0 md:border-r md:last:border-r-0 md:pl-6 md:first:pl-0">
                  <div className="text-[clamp(1.8rem,3vw,2.6rem)] tracking-[-0.03em] tabular-nums">{m.v}</div>
                  <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">{m.l}</div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Process */}
        <section className="relative overflow-hidden border-t border-white/10 px-4 pb-28 pt-[min(38vw,26rem)] sm:px-6">
          <BgImage src="/landing/stockage.jpg" fade="bottom" position="center 40%" opacity={0.75} />
          <div className="relative mx-auto max-w-6xl">
            <Reveal>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/50">Le parcours du lait</p>
              <h2 className="mt-6 max-w-3xl text-[clamp(2rem,4.4vw,3.6rem)] leading-[1.05] tracking-[-0.035em]">
                De la citerne au silo, quatre étapes sous surveillance.
              </h2>
            </Reveal>
          </div>
          <div className="relative mx-auto mt-14 grid max-w-6xl gap-px overflow-hidden border border-white/10 bg-white/10 md:grid-cols-4">
            {STEPS.map((s, i) => (
              <Reveal key={s.n} delay={i * 110} className="group bg-black/85 p-6 transition-colors duration-500 hover:bg-[#0b0d1f]">
                <div className="font-mono text-[11px] text-[#7f8cff]">{s.n}</div>
                <h3 className="mt-10 text-xl tracking-[-0.02em]">{s.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-white/60">{s.text}</p>
                <div className="mt-8 h-px w-full origin-left scale-x-0 bg-[#2b3bff] transition-transform duration-700 group-hover:scale-x-100" />
              </Reveal>
            ))}
          </div>
        </section>

        {/* Uses */}
        <section id="usages" className="relative overflow-hidden border-t border-white/10 px-4 py-28 sm:px-6">
          <BgImage src="/landing/pasteurisation.jpg" fade="left" position="70% center" opacity={0.6} />
          <div className="relative mx-auto max-w-6xl">
            <Reveal>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/50">Usages</p>
              <h2 className="mt-6 max-w-2xl text-[clamp(2rem,4.4vw,3.6rem)] leading-[1.05] tracking-[-0.035em]">
                Tout l&apos;atelier lait, dans un seul jumeau numérique.
              </h2>
            </Reveal>
            <dl className="mt-12 max-w-3xl divide-y divide-white/10 border-y border-white/10">
              {USES.map((u, i) => (
                <Reveal key={u.k} delay={i * 80}>
                  <div className="grid gap-2 py-8 md:grid-cols-[1fr_1.4fr] md:gap-10">
                    <dt className="text-[clamp(1.3rem,2.2vw,1.8rem)] tracking-[-0.02em]">{u.k}</dt>
                    <dd className="text-white/60 md:pt-1.5">{u.v}</dd>
                  </div>
                </Reveal>
              ))}
            </dl>
          </div>
        </section>

        {/* CTA */}
        <section className="relative overflow-hidden border-t border-white/10 px-4 py-44 text-center sm:px-6">
          <BgImage src="/landing/lait.jpg" fade="radial" opacity={0.6} />
          <div aria-hidden className="landing-horizon pointer-events-none absolute inset-x-0 bottom-0 h-1/2 opacity-70" />
          <Reveal className="relative">
            <h2 className="mx-auto max-w-3xl text-[clamp(2rem,4.4vw,3.6rem)] leading-[1.05] tracking-[-0.035em]">
              Voyez votre lait traverser la ligne.
            </h2>
            <p className="mx-auto mt-6 max-w-md text-white/60">
              Ouvrez l&apos;usine 3D, cliquez sur « MilkScan AI : lait ACCEPTÉ » et suivez les données sur le tableau de bord.
            </p>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <Link href="/usine-3d" className="bg-[#2b3bff] px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] transition hover:bg-[#4453ff]">
                Ouvrir l&apos;usine 3D →
              </Link>
              <Link href="/dashboard" className="border border-white/25 px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] transition hover:bg-white/10">
                Tableau de bord
              </Link>
            </div>
          </Reveal>
        </section>
      </main>

      <footer id="limites" className="border-t border-white/10 px-4 py-10 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <Logo />
          <p className="max-w-xl text-xs leading-relaxed text-white/45">
            Démonstrateur : les valeurs de l&apos;usine 3D sont des données simulées et la règle de dépistage est une règle de
            démonstration configurable. Les capteurs ne suffisent pas à établir la sécurité microbiologique du lait, qui relève
            des analyses de laboratoire.
          </p>
        </div>
      </footer>
    </div>
  );
}
