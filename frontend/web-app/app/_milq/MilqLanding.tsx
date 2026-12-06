"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { createCartonScene, type CartonScene } from "./carton";
import { LanguageSwitcher } from "@/components/i18n/LanguageSwitcher";
import { CARDS, INTRO_LINES, SIDE_TAGS, STAGES, STORY } from "./content";
import { baloo, interTight } from "./fonts";
import { Icon } from "./Icons";
import "./milq.css";

const PI = Math.PI;
const STEP_COUNT = 8;
const RING_ANGLES = [0, 25, 50, 75, 100, 130];
const WIPE: [number, number, number][] = [
  [0.5, 1.05, 1.1], [0.15, 1, 0.55], [0.85, 1.02, 0.6], [0.32, 0.78, 0.45], [0.7, 0.8, 0.5], [0.05, 0.6, 0.4],
  [0.95, 0.55, 0.42], [0.5, 0.5, 0.9], [0.25, 0.3, 0.5], [0.78, 0.25, 0.55], [0.5, 0.05, 0.7],
];
const ALL_BULLES: [number, number, number][] = [
  [120, 140, 22], [260, 420, 10], [400, 90, 14], [540, 500, 26], [700, 200, 9], [860, 460, 18],
  [980, 110, 12], [1120, 380, 24], [1260, 180, 10], [1330, 520, 16], [620, 330, 7], [200, 300, 13],
];
const FINALE_OFFSETS = STORY.finale.map((_, i) => STORY.finale.slice(0, i).reduce((n, l) => n + [...l].length, 0));
const mod = (n: number, m: number) => ((n % m) + m) % m;

function Letters({ text, offset = 0, rainbow = false }: { text: string; offset?: number; rainbow?: boolean }) {
  return (
    <>
      {[...text].map((ch, i) => (
        <span key={i} className={rainbow ? `k${mod(offset + i, 6) + 1}` : "mq-lettre"}>
          {ch === " " ? " " : ch}
        </span>
      ))}
    </>
  );
}

export default function MilqLanding() {
  const root = useRef<HTMLDivElement>(null);
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    const el = root.current!;
    const q = <T extends Element = HTMLElement>(s: string) => el.querySelector(s) as T;
    const qa = <T extends Element = HTMLElement>(s: string) => Array.from(el.querySelectorAll(s)) as T[];
    gsap.registerPlugin(ScrollTrigger);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const touch = window.matchMedia("(hover: none), (pointer: coarse)").matches;
    const W = window.innerWidth, H = window.innerHeight;
    const mobile = W <= 600;
    const staticStory = mobile || reduced;
    if (staticStory) el.classList.add("mq-static");

    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    window.scrollTo(0, 0);

    let disposed = false;
    let three: CartonScene | null = null;
    const ctx = gsap.context(() => {}, el);

    // ---------- carton ----------
    const size = W >= 650 ? Math.min(900, Math.max(650, W / 2)) : 0.9 * W;
    const margin = (H - size) / 2;
    const canvas = q<HTMLCanvasElement>(".mq-canvas canvas");
    const holder = q(".mq-canvas");
    const fonts = { brand: baloo.style.fontFamily, ui: interTight.style.fontFamily };

    // ---------- state ----------
    let currentSlide = 0;
    let currentStep = 0;
    let rotationHome = 0;
    let busy = false;
    let unlocked = reduced;
    let introTl: gsap.core.Timeline | null = null;
    let entranceTl: gsap.core.Timeline | null = null;
    let skipRequested = false;
    let flyOff: gsap.core.Timeline | null = null;
    let autoplay: gsap.core.Tween | null = null;
    const steps = qa(".mq-step");
    const wheel = q(".mq-wheel");
    const header = q(".mq-header");
    const brand = q(".mq-brand");
    const arrows = q(".mq-arrows");
    const pillWrap = q(".mq-pillWrap");
    const pill = q(".mq-pill");
    const story = q(".mq-story");

    const setPlaying = (stepIdx: number | null) => {
      steps.forEach((s, i) => s.classList.toggle("playing", !reduced && !touch && stepIdx !== null && i === mod(stepIdx, STEP_COUNT)));
    };

    function buildFlyOff() {
      if (mobile || reduced) return;
      if (flyOff) { flyOff.scrollTrigger?.kill(); flyOff.kill(); }
      const step = steps[mod(currentStep, STEP_COUNT)];
      const g = step.querySelector(".mq-half.g"), d = step.querySelector(".mq-half.d");
      flyOff = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: ".mq-part1", start: "top top", end: "bottom bottom", scrub: true } })
        .fromTo(g, { xPercent: 0, yPercent: 0, rotation: 0 }, { xPercent: -50, yPercent: -80, rotation: -20 }, 0)
        .fromTo(d, { xPercent: 0, yPercent: 0, rotation: 0 }, { xPercent: 50, yPercent: -80, rotation: 20 }, 0);
    }

    function updateCan(dir: number) {
      if (busy || !three) return;
      busy = true;
      gsap.delayedCall(1, () => { busy = false; });
      const t3 = three;
      currentSlide = mod(currentSlide + dir, STAGES.length);
      const stage = STAGES[currentSlide];

      // pill morph
      const oldW = pill.getBoundingClientRect().width;
      const oldBg = getComputedStyle(pill).backgroundColor;
      el.dataset.flavour = String(currentSlide);
      setSlide(currentSlide);
      requestAnimationFrame(() => {
        gsap.from(pill, { width: oldW, backgroundColor: oldBg, duration: 0.5, ease: "power4.inOut", clearProps: "width,backgroundColor" });
        gsap.fromTo(pill.querySelector(".vis"), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2, delay: 0.2, ease: "power2.in" });
      });

      // carton spin + label swap
      gsap.timeline()
        .to(t3.carton.rotation, { y: 0.6 * PI * dir, duration: 0.3, ease: "power2.in" })
        .to(t3.carton.rotation, { y: 2 * PI * dir, duration: 1.3, ease: "elastic.out(0.34, 0.26)", onComplete: () => { t3.carton.rotation.y = 0; } });
      gsap.to(t3.carton.position, { x: -3 * dir, duration: 0.5, yoyo: true, repeat: 1, ease: "power1.inOut" });
      gsap.delayedCall(0.3, () => t3.setStage(currentSlide));

      // wheel
      rotationHome -= 45 * dir;
      if (flyOff) {
        flyOff.scrollTrigger?.kill(); flyOff.kill(); flyOff = null;
        const old = steps[mod(currentStep, STEP_COUNT)];
        gsap.set(old.querySelectorAll(".mq-half"), { clearProps: "transform" });
      }
      currentStep += dir;
      setPlaying(currentStep);
      buildFlyOff();
      gsap.timeline()
        .to(wheel, { rotation: rotationHome + 30 * dir, duration: 0.4, ease: "power2.in" })
        .to(wheel, { rotation: rotationHome, duration: 1.2, ease: "elastic.out(0.34, 0.26)" });
      void stage;
    }

    function armAutoplay(wait: number) {
      if (reduced) return;
      autoplay?.kill();
      autoplay = gsap.delayedCall(wait, () => {
        if (document.hidden || busy || window.scrollY > H * 0.15) { armAutoplay(2); return; }
        updateCan(1);
        armAutoplay(1.6 + 2);
      });
    }

    const onArrow = (dir: number) => () => { updateCan(dir); armAutoplay(1.6 + 2); };
    const next = q(".mq-next"), prev = q(".mq-prev");
    const nextH = onArrow(1), prevH = onArrow(-1);
    next.addEventListener("click", nextH);
    prev.addEventListener("click", prevH);

    // ---------- scroll scenes ----------
    function buildScroll() {
      const t3 = three!;
      ctx.add(() => {
        if (!mobile && !reduced) {
          gsap.timeline({ defaults: { ease: "power1.inOut" }, scrollTrigger: { trigger: ".mq-part1", start: "top top", end: "bottom bottom", scrub: true } })
            .to(t3.group.rotation, { x: 1.12 * PI, y: -PI, z: -PI }, 0)
            .to(holder, { y: Math.min(0.58 * size + margin, 0.5 * H - 0.1 * size) }, 0)
            .to(t3.group.position, { z: 20 }, 0)
            .to(t3.camera.position, { y: 8 }, 0);
          buildFlyOff();
          gsap.timeline({ scrollTrigger: { trigger: ".mq-part1", start: () => `top+=${H} top`, toggleActions: "play none reverse none" } })
            .to(pillWrap, { yPercent: 260, duration: 0.4, ease: "power4.in" }, 0)
            .to(arrows, { xPercent: 140, duration: 0.4, ease: "power4.in" }, 0);
        }

        if (!staticStory) {
          gsap.to(".mq-arc", { scaleY: 1, ease: "none", scrollTrigger: { trigger: ".mq-story", start: () => `top bottom-=${0.06 * W}`, end: "top top", scrub: true } });
          const dist = 1.8 * W;
          gsap.to(".mq-ring", {
            rotation: -130, ease: "power1.inOut",
            scrollTrigger: {
              trigger: ".mq-story", start: "top top", end: `+=${dist}`, scrub: true, pin: true, anticipatePin: 1,
              onToggle: (s) => story.classList.toggle("active", s.isActive),
              onEnter: () => { setPlaying(null); bubbles(); gsap.to(t3.open, { p: 1, duration: 0.7, delay: 0.1, ease: "elastic.out(1, 0.75)" }); },
              onLeaveBack: () => { setPlaying(currentStep); gsap.to(t3.open, { p: 0, duration: 0.5, delay: 0.1, ease: "power4.in" }); },
              onLeave: () => gsap.to(holder, { autoAlpha: 0, duration: 0.3 }),
              onEnterBack: () => gsap.to(holder, { autoAlpha: 1, duration: 0.3 }),
            },
          });
          gsap.to(t3.carton.rotation, { y: 2 * PI, ease: "power1.inOut", scrollTrigger: { trigger: ".mq-story", start: "top top", end: `+=${dist}`, scrub: true } });
          gsap.fromTo(".mq-allBulles", { xPercent: 20, yPercent: -50 }, { xPercent: 0, yPercent: -50, ease: "power1.out", scrollTrigger: { trigger: ".mq-story", start: `top top-=${dist / 2}`, end: `+=${dist / 2}`, scrub: true } });
        } else {
          ScrollTrigger.create({ trigger: ".mq-story", start: "top bottom", end: "bottom top", onToggle: (s) => story.classList.toggle("active", s.isActive && !reduced) });
          if (!reduced) {
            qa(".mq-etapeBenefice .mq-data").forEach((card) => {
              const r = () => gsap.utils.random(-20, 20);
              const rr = () => gsap.utils.random(-5, 5);
              gsap.fromTo(card, { yPercent: 40, x: r(), rotation: rr() }, { yPercent: 0, x: r(), rotation: rr(), ease: "none", scrollTrigger: { trigger: card, start: "top bottom", end: "bottom 30%", scrub: true } });
            });
          }
          // the carton belongs to the hero only in the stacked layout
          ScrollTrigger.create({ trigger: ".mq-story", start: "top 80%", onEnter: () => gsap.to(holder, { autoAlpha: 0, duration: 0.3 }), onLeaveBack: () => gsap.to(holder, { autoAlpha: 1, duration: 0.3 }) });
        }
      });
      ScrollTrigger.refresh();
    }

    function bubbles() {
      if (!three || W <= 768) return;
      const { x, y } = three.spoutOnScreen();
      qa<SVGCircleElement>(".mq-bulles circle").forEach((c, k) => {
        const r = gsap.utils.random(4, 14);
        c.setAttribute("r", String(r));
        gsap.killTweensOf(c);
        gsap.timeline()
          .fromTo(c, { attr: { cx: x, cy: y }, opacity: 0, scale: 0.3, transformOrigin: "50% 50%" },
            { attr: { cx: x + gsap.utils.random(-80, 80), cy: y - gsap.utils.random(90, 280) }, opacity: 1, scale: 1, duration: gsap.utils.random(1.1, 2), delay: 0.1 + 0.08 * k, ease: "power2.out" })
          .to(c, { opacity: 0, duration: 0.35 });
      });
    }

    // ---------- entrance ----------
    function unlock() {
      if (unlocked) return;
      unlocked = true;
      buildScroll();
      armAutoplay(2);
    }

    // The page is never locked: the first scroll, key, tap or click fast-forwards the intro and the entrance.
    function skipIntro() {
      if (unlocked) return;
      skipRequested = true;
      if (!three) return; // fonts not ready yet: intro() will skip as soon as it starts
      if (!introTl && !entranceTl) {
        gsap.set([q(".mq-intro"), q(".mq-wipe")], { display: "none" });
        heroEntrance();
      }
      introTl?.progress(1);
      entranceTl?.progress(1);
    }
    const skipEvents = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    skipEvents.forEach((e) => window.addEventListener(e, skipIntro, { passive: true }));

    function heroEntrance() {
      const t3 = three!;
      ctx.add(() => {
        const tl = gsap.timeline();
        entranceTl = tl;
        tl.fromTo(t3.group.rotation, { x: 0.3 * PI, y: 2 * PI, z: 0.2 * PI }, { x: 0, y: 0, z: 0, duration: 1.1, ease: "power2.out" }, 0.3)
          .fromTo(holder, { y: H }, { y: 0, duration: 1.1, ease: "elastic.out(1, 0.75)", onComplete: unlock }, 0.3)
          .fromTo([".mq-introG", ".mq-introD"], { xPercent: (i) => (i ? 100 : -100), rotation: (i) => (i ? 40 : -40) },
            { xPercent: 0, rotation: 0, duration: 1.2, ease: "elastic.out(0.8, 0.75)", stagger: 0.1, onStart: () => setPlaying(0) }, 0.8)
          .to(header, { yPercent: 0, duration: 0.6, ease: "elastic.out(1.1, 0.75)" }, 1.1)
          .to(arrows, { xPercent: 0, duration: 0.6, ease: "elastic.out(1.1, 0.75)" }, 1.1)
          .to(pillWrap, { yPercent: 0, duration: 0.6, ease: "elastic.out(1.1, 0.75)" }, 1.1);
      });
    }

    function intro() {
      const overlay = q(".mq-intro");
      const wipe = q(".mq-wipe");
      ctx.add(() => {
        const letters = qa(".mq-lettre");
        const tags = qa(".mq-side span");
        const sparks = qa(".mq-spark");
        const box = overlay.getBoundingClientRect();
        gsap.set(tags, { yPercent: 100 });
        const tl = gsap.timeline();
        introTl = tl;
        tl.to(letters, { scale: 1, duration: 0.6, ease: "elastic.out(2, 0.5)", stagger: 0.07 }, 0.8);
        letters.forEach((l, i) => {
          tl.call(() => {
            for (let k = 1; k <= 7; k++) gsap.delayedCall((k - 1) * 0.07, () => { l.className = `mq-lettre k${k}`; });
          }, [], 0.8 + 0.07 * i);
        });
        tl.to(tags, { autoAlpha: 1, yPercent: 0, duration: 1, ease: "elastic.out(0.8, 0.35)", stagger: 0.1 }, 1.7);
        sparks.forEach((s, k) => {
          const x = gsap.utils.random(0.1, 0.9) * box.width, y = gsap.utils.random(0.1, 0.9) * box.height;
          tl.fromTo(s, { x, y: y + 200, rotation: gsap.utils.random(-360, 360), scale: 0.5, opacity: 0 },
            { y, rotation: 0, scale: 1 - Math.random() * 0.4, opacity: 1, duration: 1.5, ease: "elastic.out(0.8, 0.35)" }, 2 + 0.1 * k);
        });
        const diag = Math.hypot(W, H);
        const circles = qa(".mq-wipe i");
        circles.forEach((c, k) => {
          const [x, y, s] = WIPE[k];
          gsap.set(c, { left: x * W, top: y * H, width: diag * s, height: diag * s, xPercent: -50, yPercent: -50, scale: 0 });
        });
        tl.to(circles, { scale: 1, duration: 0.55, ease: "power3.out", stagger: 0.035 }, 3.4);
        tl.call(() => {
          gsap.set(overlay, { display: "none" });
          heroEntrance();
          gsap.to(wipe, { autoAlpha: 0, duration: 0.25, onComplete: () => { gsap.set(wipe, { display: "none" }); } });
        }, [], 4.3);
      });
      if (skipRequested) skipIntro();
    }

    // ---------- start ----------
    ctx.add(() => {
      gsap.set(pillWrap, { xPercent: -50 });
      gsap.set(holder, { xPercent: -50 });
      if (!reduced) {
        gsap.set(header, { yPercent: -100 });
        gsap.set(arrows, { xPercent: 140 });
        gsap.set(pillWrap, { yPercent: 260 });
        gsap.set(holder, { y: H });
      } else {
        gsap.set([".mq-intro", ".mq-wipe"], { display: "none" });
      }
    });

    let lastY = 0;
    let brandHidden = false;
    const onScroll = () => {
      const y = window.scrollY;
      const down = y > lastY && y > 40;
      if (down !== brandHidden) {
        brandHidden = down;
        gsap.to(brand, { y: down ? -100 : 0, duration: 0.3, ease: down ? "power3.in" : "power3.out" });
      }
      lastY = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    const tick = () => three?.render();
    gsap.ticker.add(tick);

    // mouse follow
    let onMove: ((e: MouseEvent) => void) | null = null;

    const startW = W;
    const onResize = () => { if (Math.abs(window.innerWidth - startW) > 80) window.location.reload(); };
    window.addEventListener("resize", onResize);

    document.fonts.ready.then(() => {
      if (disposed) return;
      three = createCartonScene(canvas, size, W >= 650, STAGES, fonts);
      if (!touch) {
        const t3 = three;
        const qx = gsap.quickTo(t3.groupMouse.position, "x", { duration: 0.6, ease: "power3" });
        const qy = gsap.quickTo(t3.groupMouse.position, "y", { duration: 0.6, ease: "power3" });
        const ry = gsap.quickTo(t3.groupMouse.rotation, "y", { duration: 0.6, ease: "power3" });
        const rx = gsap.quickTo(t3.groupMouse.rotation, "x", { duration: 0.6, ease: "power3" });
        const rz = gsap.quickTo(t3.groupMouse.rotation, "z", { duration: 0.6, ease: "power3" });
        onMove = (e) => {
          const mx = e.clientX / window.innerWidth - 0.5, my = e.clientY / window.innerHeight - 0.5;
          qx(2 * mx); qy(-4 * my); ry(mx / 2); rx((my * PI) / 12); rz(mx / 10);
        };
        window.addEventListener("mousemove", onMove);
      }
      if (reduced) { buildScroll(); return; }
      intro();
    });

    return () => {
      disposed = true;
      void unlocked;
      autoplay?.kill();
      flyOff?.scrollTrigger?.kill(); flyOff?.kill();
      ctx.revert();
      ScrollTrigger.getAll().forEach((s) => s.kill());
      gsap.ticker.remove(tick);
      skipEvents.forEach((e) => window.removeEventListener(e, skipIntro));
      three?.dispose();
      next.removeEventListener("click", nextH);
      prev.removeEventListener("click", prevH);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      if (onMove) window.removeEventListener("mousemove", onMove);
      el.classList.remove("mq-static");
    };
  }, []);

  const stage = STAGES[slide];

  return (
    <div ref={root} className={`mq ${interTight.variable} ${baloo.variable}`} data-flavour="0" id="top">
      <h1 className="mq-sr">MilQ — surveillance du lait cru, de la citerne à la cuve</h1>

      <div className="mq-intro" aria-hidden>
        <div className="mq-rainbow">
          {INTRO_LINES.map((line) => (
            <span className="l" key={line}><Letters text={line} /></span>
          ))}
        </div>
        <div className="mq-side">
          {SIDE_TAGS.map((t) => <span key={t}>{t}</span>)}
        </div>
        {Array.from({ length: 12 }, (_, i) =>
          i % 3 === 0 ? (
            <svg key={i} className="mq-spark" viewBox="0 0 40 40"><path d="M20 0 C22 14 26 18 40 20 C26 22 22 26 20 40 C18 26 14 22 0 20 C14 18 18 14 20 0Z" fill="#1E2A3A" /></svg>
          ) : (
            <svg key={i} className="mq-spark" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="none" stroke="#1E2A3A" strokeWidth="2.4" /></svg>
          ),
        )}
      </div>
      <div className="mq-wipe" aria-hidden>{WIPE.map((_, i) => <i key={i} />)}</div>

      <header className="mq-header">
        <Link href="/" className="mq-brand" aria-label="MilQ — accueil">MilQ</Link>
        <nav className="mq-navr" aria-label="Navigation principale">
          <a href="#story" className="opt">La solution</a>
          <Link href="/usine-3d" className="opt">Usine 3D</Link>
          <Link href="/login" className="dark">Connexion</Link>
          <LanguageSwitcher variant="pill" />
        </nav>
      </header>

      <div className="mq-fond">
        <section className="mq-part1" aria-label="Les étapes du lait">
          <div className="mq-wheel" aria-hidden>
            {Array.from({ length: STEP_COUNT }, (_, i) => {
              const s = STAGES[i % STAGES.length];
              const art = <div className="mq-art" style={{ backgroundImage: `url("${s.art}")` }} />;
              return (
                <div key={i} className="mq-step" style={{ transform: `rotate(${45 * i}deg)` }}>
                  <div className="mq-stepChild">
                    <div className="mq-half g">{i === 0 ? <div className="mq-introG">{art}</div> : art}</div>
                    <div className="mq-half d">{i === 0 ? <div className="mq-introD">{art}</div> : art}</div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mq-canvas"><canvas aria-label="Brique de lait MilQ en 3D" role="img" /></div>

          <div className="mq-nav">
            <div className="mq-arrows">
              <button type="button" className="mq-btnRond mq-next" aria-label="Étape suivante">
                <svg viewBox="0 0 24 24" fill="none" stroke="#1E2A3A" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12h15M13 6l6 6-6 6" /></svg>
              </button>
              <button type="button" className="mq-btnRond mq-prev" aria-label="Étape précédente">
                <svg viewBox="0 0 24 24" fill="none" stroke="#1E2A3A" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 12H5M11 6l-6 6 6 6" /></svg>
              </button>
            </div>
            <div className="mq-pillWrap">
              <a href="#story" className="mq-btnOmbre">
                <span className="mq-pill">
                  <span className="ghost">{stage.name}</span>
                  <span className="vis" aria-live="polite">{stage.name}</span>
                </span>
              </a>
            </div>
          </div>
        </section>

        <section className="mq-story" id="story" aria-label="La solution MilQ">
          <svg className="mq-arc" viewBox="0 0 1440 87" preserveAspectRatio="none" aria-hidden><path d="M0 87 C 360 -29 1080 -29 1440 87 Z" /></svg>
          <div className="mq-ring">
            <div className="mq-cercle" style={{ transform: `rotate(${RING_ANGLES[0]}deg)` }}>
              <div className="mq-etape mq-etapeText">
                <h2>{STORY.title[0]}<br />{STORY.title[1]}</h2>
                <p>{STORY.aside}</p>
              </div>
            </div>
            {CARDS.map((c, i) => (
              <div key={c.band} className="mq-cercle" style={{ transform: `rotate(${RING_ANGLES[i + 1]}deg)` }}>
                <div className="mq-etape mq-etapeBenefice">
                  <article className="mq-data">
                    <h3 className="mq-haut" style={{ margin: 0 }}>{c.band}</h3>
                    <div className="mq-bas">
                      <p>{c.text}</p>
                      <Icon name={c.icon} />
                    </div>
                  </article>
                </div>
              </div>
            ))}
            <div className="mq-cercle" style={{ transform: `rotate(${RING_ANGLES[5]}deg)` }}>
              <div className="mq-etape mq-etapeSpe">
                <p className="mq-word" aria-label={STORY.finale.join(" ")}>
                  {STORY.finale.map((line, i) => (
                    <span key={line} className="l" aria-hidden>
                      <Letters text={line} offset={FINALE_OFFSETS[i]} rainbow />
                    </span>
                  ))}
                </p>
                <svg className="mq-allBulles" viewBox="0 0 1400 600" preserveAspectRatio="none" aria-hidden>
                  {ALL_BULLES.map(([cx, cy, r], i) => <circle key={i} cx={cx} cy={cy} r={r} />)}
                </svg>
              </div>
            </div>
          </div>
        </section>
      </div>

      <svg className="mq-bulles" aria-hidden>{Array.from({ length: 9 }, (_, i) => <circle key={i} cx="0" cy="0" r="6" />)}</svg>

      <footer className="mq-foot">
        <h2>Voyez votre lait traverser la ligne.</h2>
        <div className="mq-cta">
          <Link href="/usine-3d" className="dark">Ouvrir l’usine 3D</Link>
          <Link href="/dashboard">Tableau de bord</Link>
        </div>
        <div className="mq-legal">
          <span className="mq-brandSm">MilQ</span>
          <p>
            Démonstrateur · IAS Technical Challenge. Les valeurs de l’usine 3D sont simulées et la règle de dépistage
            est une règle de démonstration configurable. Les capteurs ne suffisent pas à établir la sécurité microbiologique du
            lait, qui relève des analyses de laboratoire ; la décision reste à l’opérateur.
          </p>
        </div>
      </footer>
    </div>
  );
}
