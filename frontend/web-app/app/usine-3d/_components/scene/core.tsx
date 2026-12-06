"use client";

/* eslint-disable react-hooks/immutability -- les objets three.js (textures, helpers) sont mutables par conception
   et ne sont modifiés que dans la boucle de rendu (useFrame) ou des effets, jamais pendant le rendu React. */

import { useFrame, type ThreeElements, type ThreeEvent } from "@react-three/fiber";
import { translateCanvas } from "@/lib/i18n/core";
import { useLang } from "@/lib/i18n/react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import * as THREE from "three";
import { CATALOG } from "../../_lib/catalog";
import { pipeStates, type PipeState } from "../../_lib/layout";
import { useSim } from "../../_lib/store";
import type { SimState } from "../../_lib/types";

// ───────────── Matériaux partagés ─────────────
export const M = {
  steel: new THREE.MeshStandardMaterial({ color: "#c9cfd6", metalness: 0.85, roughness: 0.28 }),
  steelDark: new THREE.MeshStandardMaterial({ color: "#8d949c", metalness: 0.8, roughness: 0.35 }),
  steelXray: new THREE.MeshStandardMaterial({ color: "#c9cfd6", metalness: 0.6, roughness: 0.3, transparent: true, opacity: 0.18, depthWrite: false }),
  brushed: new THREE.MeshStandardMaterial({ color: "#dfe3e8", metalness: 0.7, roughness: 0.42 }),
  glass: new THREE.MeshStandardMaterial({ color: "#e6eef5", metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.26, depthWrite: false }),
  hose: new THREE.MeshStandardMaterial({ color: "#2a2f36", metalness: 0.1, roughness: 0.6, transparent: true, opacity: 0.55, depthWrite: false }),
  paintBlue: new THREE.MeshStandardMaterial({ color: "#35577d", metalness: 0.35, roughness: 0.5 }),
  paintGrey: new THREE.MeshStandardMaterial({ color: "#59626d", metalness: 0.4, roughness: 0.55 }),
  paintYellow: new THREE.MeshStandardMaterial({ color: "#e8b21e", metalness: 0.2, roughness: 0.6 }),
  paintRed: new THREE.MeshStandardMaterial({ color: "#b4302a", metalness: 0.3, roughness: 0.5 }),
  paintWhite: new THREE.MeshStandardMaterial({ color: "#eef1f4", metalness: 0.15, roughness: 0.55 }),
  paintGreen: new THREE.MeshStandardMaterial({ color: "#2f6b4a", metalness: 0.3, roughness: 0.55 }),
  rubber: new THREE.MeshStandardMaterial({ color: "#1b1d20", metalness: 0, roughness: 0.85 }),
  black: new THREE.MeshStandardMaterial({ color: "#14171b", metalness: 0.3, roughness: 0.5 }),
  pcb: new THREE.MeshStandardMaterial({ color: "#0d3b66", metalness: 0.2, roughness: 0.6 }),
  concrete: new THREE.MeshStandardMaterial({ color: "#7d838a", metalness: 0, roughness: 0.92 }),
  milk: new THREE.MeshStandardMaterial({ color: "#f7f5ee", metalness: 0, roughness: 0.4 }),
  insulation: new THREE.MeshStandardMaterial({ color: "#b9bec4", metalness: 0.55, roughness: 0.45 }),
};

export const emissive = (color: string, intensity = 1.6) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, toneMapped: false });

export const LIGHT = {
  green: emissive("#22e07a"),
  amber: emissive("#ffb020"),
  red: emissive("#ff3030"),
  off: new THREE.MeshStandardMaterial({ color: "#3a3f46", metalness: 0.2, roughness: 0.5 }),
  greenDim: new THREE.MeshStandardMaterial({ color: "#1d4d33", roughness: 0.4 }),
  amberDim: new THREE.MeshStandardMaterial({ color: "#5a4415", roughness: 0.4 }),
  redDim: new THREE.MeshStandardMaterial({ color: "#5a1d1d", roughness: 0.4 }),
  cyan: emissive("#22d3ee", 2),
};

// ───────────── Registre des objets sélectionnables ─────────────
export const registry = new Map<string, THREE.Object3D>();

const pipeCache = new WeakMap<SimState, Record<string, PipeState>>();
export function cachedPipeStates(s: SimState) {
  let r = pipeCache.get(s);
  if (!r) {
    r = pipeStates(s);
    pipeCache.set(s, r);
  }
  return r;
}

/** Vrai si l'équipement `id` est lié à l'objet sélectionné (ex. vannes d'entrée/sortie d'une cuve). */
export function useRelated(id: string) {
  return useSim((s) => {
    const sel = s.ui.selectedId;
    if (!sel || sel === id) return false;
    return !!CATALOG[sel]?.valves?.includes(id);
  });
}

export function Selectable({ id, children, ...props }: { id: string; children: ReactNode } & JSX_Group) {
  const ref = useRef<THREE.Group>(null);
  const select = useSim((s) => s.select);
  useEffect(() => {
    const o = ref.current;
    if (o) registry.set(id, o);
    return () => {
      if (registry.get(id) === o) registry.delete(id);
    };
  }, [id]);
  return (
    <group
      ref={ref}
      {...props}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.delta > 6) return;
        select(id);
      }}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        hover.id = id;
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        if (hover.id === id) hover.id = null;
        document.body.style.cursor = "auto";
      }}
    >
      {children}
    </group>
  );
}
type JSX_Group = Omit<ThreeElements["group"], "children" | "ref" | "id">;

export const hover: { id: string | null } = { id: null };

/** Contour de sélection (boîte englobante animée) + survol. */
export function SelectionHighlight() {
  const selected = useSim((s) => s.ui.selectedId);
  const sel = useMemo(() => {
    const h = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color("#22d3ee"));
    (h.material as THREE.LineBasicMaterial).depthTest = false;
    (h.material as THREE.LineBasicMaterial).transparent = true;
    h.renderOrder = 999;
    return h;
  }, []);
  const hov = useMemo(() => {
    const h = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color("#e2e8f0"));
    (h.material as THREE.LineBasicMaterial).transparent = true;
    (h.material as THREE.LineBasicMaterial).opacity = 0.45;
    h.renderOrder = 998;
    return h;
  }, []);
  useFrame(({ clock }) => {
    const o = selected ? registry.get(selected) : undefined;
    sel.visible = !!o;
    if (o) {
      sel.box.setFromObject(o);
      sel.box.expandByScalar(0.08);
      (sel.material as THREE.LineBasicMaterial).opacity = 0.65 + 0.35 * Math.sin(clock.elapsedTime * 4);
    }
    const h = hover.id && hover.id !== selected ? registry.get(hover.id) : undefined;
    hov.visible = !!h;
    if (h) {
      hov.box.setFromObject(h);
      hov.box.expandByScalar(0.05);
    }
  });
  return (
    <>
      <primitive object={sel} />
      <primitive object={hov} />
    </>
  );
}

// ───────────── Étiquettes (couche DOM unique, projetée à chaque image) ─────────────
type Tone = "default" | "ok" | "warn" | "alarm" | "info";
interface LabelEntry {
  anchor: THREE.Object3D | null;
  content: ReactNode;
  tone: Tone;
  always: boolean;
  visible: boolean;
  el: HTMLDivElement | null;
}
const labels = new Map<string, LabelEntry>();
let labelVersion = 0;
let labelScheduled = false;
const labelListeners = new Set<() => void>();
function bumpLabels() {
  if (labelScheduled) return;
  labelScheduled = true;
  requestAnimationFrame(() => {
    labelScheduled = false;
    labelVersion++;
    labelListeners.forEach((l) => l());
  });
}
const subscribeLabels = (l: () => void) => {
  labelListeners.add(l);
  return () => void labelListeners.delete(l);
};
const getLabelVersion = () => labelVersion;

export function Tag({ position, children, tone = "default", always = false }: { position: [number, number, number]; children: ReactNode; tone?: Tone; always?: boolean }) {
  const key = useId();
  const ref = useRef<THREE.Group>(null);
  const show = useSim((s) => s.ui.showLabels);
  useLayoutEffect(() => {
    const e = labels.get(key) ?? { anchor: null, content: null, tone, always, visible: true, el: null };
    e.anchor = ref.current;
    e.content = children;
    e.tone = tone;
    e.always = always;
    e.visible = show || always;
    labels.set(key, e);
    bumpLabels();
  });
  useEffect(
    () => () => {
      labels.delete(key);
      bumpLabels();
    },
    [key],
  );
  return <group ref={ref} position={position} />;
}

const TONES: Record<Tone, string> = {
  default: "border-[#c9cdd2] bg-white/95 text-[#1c1f23]",
  ok: "border-[#1e7b34] bg-white/95 text-[#1e7b34]",
  warn: "border-[#5d636b] bg-white/95 text-[#1c1f23] font-semibold",
  alarm: "border-[#b42318] bg-[#b42318] text-white",
  info: "border-[#c9cdd2] bg-white/95 text-[#1c1f23]",
};

/** Couche HTML des étiquettes (hors Canvas). */
export function LabelLayer() {
  useSyncExternalStore(subscribeLabels, getLabelVersion, getLabelVersion);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {[...labels].map(([k, e]) =>
        e.visible ? (
          <div
            key={k}
            ref={(el) => {
              e.el = el;
            }}
            style={{ position: "absolute", left: 0, top: 0, transformOrigin: "0 0", display: "none" }}
            className={`whitespace-nowrap rounded-sm border px-1.5 py-0.5 font-mono text-[12px] leading-tight ${TONES[e.tone]}`}
          >
            {e.content}
          </div>
        ) : null,
      )}
    </div>
  );
}

const lv = new THREE.Vector3();
function visibleChain(o: THREE.Object3D | null) {
  while (o) {
    if (!o.visible) return false;
    o = o.parent;
  }
  return true;
}
/** Projette les ancres 3D des étiquettes à l'écran ; masque les étiquettes lointaines (désencombrement). */
export function LabelProjector() {
  useFrame(({ camera, size }) => {
    labels.forEach((e) => {
      const el = e.el;
      if (!el || !e.anchor) return;
      e.anchor.getWorldPosition(lv);
      const dist = lv.distanceTo(camera.position);
      lv.project(camera);
      const s = Math.min(1.1, 16 / dist);
      if (lv.z > 1 || Math.abs(lv.x) > 1.2 || Math.abs(lv.y) > 1.2 || (!e.always && s < 0.45) || !visibleChain(e.anchor)) {
        el.style.display = "none";
        return;
      }
      el.style.display = "block";
      const x = ((lv.x + 1) / 2) * size.width;
      const y = ((1 - lv.y) / 2) * size.height;
      el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${Math.max(0.6, s).toFixed(3)}) translate(-50%,-100%)`;
      el.style.zIndex = String(Math.max(1, Math.round(2000 - dist * 10)));
    });
  });
  return null;
}

// ───────────── Texture canvas (écrans, marquages au sol) ─────────────
export function useCanvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, deps: unknown[]) {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [w, h]);
  const lang = useLang();
  useEffect(() => {
    const ctx = translateCanvas((tex.image as HTMLCanvasElement).getContext("2d")!);
    draw(ctx, w, h);
    tex.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tex, lang, ...deps]);
  return tex;
}

export function FloorText({ text, position, size = [8, 1.2], color = "#e2e8f0", rotation = 0 }: { text: string; position: [number, number, number]; size?: [number, number]; color?: string; rotation?: number }) {
  const tex = useCanvasTexture(1024, Math.round((1024 * size[1]) / size[0]), (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = color;
    ctx.font = `700 ${Math.round(h * 0.62)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h / 2);
  }, [text, color]);
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, rotation]} raycast={() => null}>
      <planeGeometry args={size} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

export const isPaused = () => {
  const s = useSim.getState().sim;
  return s.paused || !s.running || s.emergency;
};
