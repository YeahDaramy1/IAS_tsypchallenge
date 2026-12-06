"use client";

/* eslint-disable react-hooks/immutability -- les objets three.js (textures, helpers) sont mutables par conception
   et ne sont modifiés que dans la boucle de rendu (useFrame) ou des effets, jamais pendant le rendu React. */

import { useFrame } from "@react-three/fiber";
import { translateCanvas } from "@/lib/i18n/core";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { CIP_PHASES, cipProgress, finalStatus, releaseChecks } from "../../_lib/engine";
import { POS, type V3 } from "../../_lib/layout";
import { clock } from "../../_lib/scenarios";
import { useSim } from "../../_lib/store";
import type { SimState } from "../../_lib/types";
import { FloorText, LIGHT, M, Selectable, Tag, isPaused, useCanvasTexture } from "./core";
import { Tank } from "./parts";

const damp = THREE.MathUtils.damp;

// ───────────── Écran dynamique (texture canvas rafraîchie) ─────────────
function useLiveScreen(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, s: SimState, w: number, h: number) => void) {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [w, h]);
  const last = useRef(-1);
  useFrame(({ clock: c }) => {
    if (c.elapsedTime - last.current < 0.25) return;
    last.current = c.elapsedTime;
    const ctx = translateCanvas((tex.image as HTMLCanvasElement).getContext("2d")!);
    draw(ctx, useSim.getState().sim, w, h);
    tex.needsUpdate = true;
  });
  return tex;
}

// ───────────── Camion-citerne ─────────────
export function Truck() {
  const g = useRef<THREE.Group>(null);
  const b = useSim((s) => s.sim.batches[s.sim.proc.batchIndex]);
  const remaining = useSim((s) => {
    const bb = s.sim.batches[s.sim.proc.batchIndex];
    return s.sim.proc.stage === 1 ? Math.round(bb.volumeInitial - s.sim.proc.transferred) : 0;
  });
  const side = useCanvasTexture(1024, 256, (ctx, w, h) => {
    ctx.fillStyle = "#e9edf1";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1e3a5f";
    ctx.font = "800 120px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("LAIT CRU", w / 2, h / 2 - 20);
    ctx.font = "600 48px system-ui";
    ctx.fillText("Collecte réfrigérée", w / 2, h / 2 + 80);
  }, []);
  useFrame((_, dt) => {
    if (!g.current) return;
    const off = useSim.getState().sim.phys.truckOffset;
    const target = POS.truck[0] - 30 * off;
    g.current.position.x = isPaused() && off < 1 ? g.current.position.x : damp(g.current.position.x, target, 4, dt);
    g.current.visible = g.current.position.x > POS.truck[0] - 28;
  });
  const wheels = [-4.3, -0.6, 0.6, 3.6, 4.8];
  return (
    <group ref={g} position={[POS.truck[0] - 30, 0, POS.truck[2]]}>
      <Selectable id="TRK-101">
        <mesh position={[-0.4, 0.85, 0]} material={M.paintGrey} castShadow>
          <boxGeometry args={[11.4, 0.3, 1.5]} />
        </mesh>
        {/* cabine */}
        <mesh position={[-4.4, 2.2, 0]} material={M.paintWhite} castShadow>
          <boxGeometry args={[2.2, 2.4, 2.35]} />
        </mesh>
        <mesh position={[-5.52, 2.6, 0]} material={M.black}>
          <boxGeometry args={[0.02, 1.0, 2.1]} />
        </mesh>
        <mesh position={[-4.4, 3.5, 0]} material={M.paintBlue}>
          <boxGeometry args={[2.1, 0.2, 2.3]} />
        </mesh>
        {[-0.85, 0.85].map((z) => (
          <mesh key={z} position={[-5.52, 1.35, z]} material={LIGHT.amber}>
            <boxGeometry args={[0.03, 0.15, 0.3]} />
          </mesh>
        ))}
        {/* citerne */}
        <mesh position={[1.4, 2.25, 0]} rotation={[0, 0, Math.PI / 2]} material={M.steel} castShadow>
          <cylinderGeometry args={[1.15, 1.15, 7.6, 32]} />
        </mesh>
        {[-2.4, 5.2].map((x, i) => (
          <mesh key={x} position={[x, 2.25, 0]} scale={[0.35, 1, 1]} material={M.steel} castShadow>
            <sphereGeometry args={[1.15, 24, 16, i === 0 ? Math.PI : 0, Math.PI]} />
          </mesh>
        ))}
        <mesh position={[1.4, 2.25, 1.16]} material={M.paintWhite}>
          <planeGeometry args={[4.8, 1.2]} />
          <meshStandardMaterial map={side} />
        </mesh>
        {[-0.8, 1.4, 3.6].map((x) => (
          <mesh key={x} position={[x, 3.42, 0]} material={M.brushed}>
            <cylinderGeometry args={[0.28, 0.28, 0.14, 18]} />
          </mesh>
        ))}
        <mesh position={[1.4, 3.5, -0.55]} material={M.steelDark}>
          <boxGeometry args={[6.8, 0.04, 0.4]} />
        </mesh>
        {/* sortie arrière + armoire */}
        <mesh position={[5.95, 0.95, 0]} rotation={[0, 0, Math.PI / 2]} material={M.steel}>
          <cylinderGeometry args={[0.07, 0.07, 1.4, 12]} />
        </mesh>
        <mesh position={[5.4, 1.2, 0]} material={M.steelDark}>
          <boxGeometry args={[0.5, 0.6, 1.2]} />
        </mesh>
        {wheels.map((x) =>
          [-0.95, 0.95].map((z) => (
            <mesh key={`${x}${z}`} position={[x, 0.5, z]} rotation={[Math.PI / 2, 0, 0]} material={M.rubber} castShadow>
              <cylinderGeometry args={[0.5, 0.5, 0.36, 20]} />
            </mesh>
          )),
        )}
      </Selectable>
      <Tag position={[1.4, 4.6, 0]} tone="info">
        <div className="font-sans">
          <div className="font-bold">
            {b.id} · {b.farm}
          </div>
          <div>{b.supplier}</div>
          <div>
            Arrivée {b.arrivalTime !== null ? clock(b.arrivalTime) : "—"} · {(remaining || b.volumeInitial).toLocaleString("fr-FR")} L
          </div>
          <div className={b.milkscan ? (b.milkscan.decision === "ACCEPTÉ" ? "text-emerald-300" : "text-red-300") : "text-amber-300"}>
            MilkScan AI : {b.milkscan ? (b.milkscan.decision === "ACCEPTÉ" ? "lait ACCEPTÉ ✓" : "lait REFUSÉ ✕") : "décision en attente…"}
          </div>
        </div>
      </Tag>
    </group>
  );
}

export function Coupling() {
  return (
    <Selectable id="CNX-101" position={POS.coupling}>
      <mesh position={[0, 0.2, 0]} material={M.paintYellow} castShadow>
        <boxGeometry args={[0.18, 0.4, 0.18]} />
      </mesh>
      <mesh position={[-0.05, 0.45, 0]} rotation={[0, 0, Math.PI / 2]} material={M.brushed} castShadow>
        <cylinderGeometry args={[0.12, 0.12, 0.2, 16]} />
      </mesh>
      <mesh position={[-0.05, 0.6, 0]} rotation={[0, 0, 0.5]} material={M.steelDark}>
        <boxGeometry args={[0.03, 0.22, 0.03]} />
      </mesh>
    </Selectable>
  );
}

// ───────────── Station MilkScan AI ─────────────
type StationState = "VEILLE" | "MESURE" | "ACCEPTER" | "EN_ATTENTE" | "REJETER" | "CONFORME" | "VERIF_LABO" | "NON_CONFORME";

function stationState(s: SimState, n: 1 | 2): StationState {
  const b = s.batches[s.proc.batchIndex];
  const stIdx = n === 1 ? 1 : 5;
  if (!b) return "VEILLE";
  if (s.proc.stage === stIdx && (s.proc.sub === "sample" || s.proc.sub === "measure")) return "MESURE";
  const r = n === 2 ? b.screening2 : null;
  if (!r || s.proc.stage < stIdx) return "VEILLE";
  if (n === 2 && b.lab2) return b.lab2 === "conforme" ? "CONFORME" : "NON_CONFORME";
  return r.decision;
}

const STATE_COLORS: Record<StationState, string> = {
  VEILLE: "#64748b",
  MESURE: "#38bdf8",
  ACCEPTER: "#22c55e",
  CONFORME: "#22c55e",
  EN_ATTENTE: "#f59e0b",
  VERIF_LABO: "#f59e0b",
  REJETER: "#ef4444",
  NON_CONFORME: "#ef4444",
};
const STATE_TEXT: Record<StationState, string> = {
  VEILLE: "EN VEILLE",
  MESURE: "MESURE EN COURS…",
  ACCEPTER: "ACCEPTER",
  EN_ATTENTE: "EN ATTENTE — LABO",
  REJETER: "REJETER",
  CONFORME: "CONFORME",
  VERIF_LABO: "VÉRIF. LABO REQUISE",
  NON_CONFORME: "NON CONFORME",
};

export function MilkScanStation({ n, position }: { n: 1 | 2; position: V3 }) {
  const p = n === 1 ? "2" : "6";
  const id = (base: string) => `${base}-${p}01`;
  const state = useSim((s) => stationState(s.sim, n));
  const sample = useSim((s) => (n === 1 ? s.sim.phys.sampleLevel1 : s.sim.phys.sampleLevel2));
  const sampleMesh = useRef<THREE.Mesh>(null);
  const blink = useRef<THREE.Mesh>(null);
  useFrame(({ clock: c }, dt) => {
    if (sampleMesh.current) {
      const cur = sampleMesh.current.scale.y;
      const v = isPaused() ? cur : damp(cur, Math.max(0.001, sample * 0.42), 4, dt);
      sampleMesh.current.scale.y = v;
      sampleMesh.current.position.y = 0.98 + v / 2;
      sampleMesh.current.visible = v > 0.01;
    }
    if (blink.current) blink.current.visible = state !== "MESURE" || Math.sin(c.elapsedTime * 8) > 0;
  });
  const screen = useLiveScreen(512, 320, (ctx, s, w, h) => {
    const st = stationState(s, n);
    const sid = (x: string) => s.sensors[x]?.value ?? 0;
    ctx.fillStyle = "#06121f";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "700 26px system-ui";
    ctx.fillText(`MilkScan AI · Station ${n}`, 18, 36);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "500 17px system-ui";
    ctx.fillText(n === 1 ? "Dépistage lait cru (indicatif)" : "Vérification post-procédé (indicative)", 18, 60);
    ctx.font = "600 22px ui-monospace, monospace";
    ctx.fillStyle = "#e2e8f0";
    const pre = n === 1 ? "20" : "60";
    const lines = [
      `pH        ${sid(`AT-${pre}1`).toFixed(2)}`,
      `CE brute  ${sid(`AT-${pre}2`).toFixed(2)} mS/cm`,
      `CE 25 °C  ${sid(`AT-${pre}2C`).toFixed(2)} mS/cm`,
      `Temp.     ${sid(`TT-${pre === "20" ? "201" : "601"}`).toFixed(1)} °C`,
      `Turbidité ${sid(`AT-${pre}3`).toFixed(2)} V (ind.)`,
    ];
    lines.forEach((l, i) => ctx.fillText(l, 18, 96 + i * 30));
    ctx.fillStyle = STATE_COLORS[st];
    ctx.fillRect(18, 250, w - 36, 42);
    ctx.fillStyle = "#04101c";
    ctx.font = "800 24px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(STATE_TEXT[st], w / 2, 279);
    ctx.textAlign = "left";
    ctx.fillStyle = "#fbbf24";
    ctx.font = "600 14px system-ui";
    ctx.fillText("DONNÉES SIMULÉES · règle de démonstration", 18, 312);
  });
  const sign = useCanvasTexture(512, 128, (ctx, w, h) => {
    ctx.fillStyle = "#0b2540";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "800 54px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`MilkScan AI · ${n}`, w / 2, h / 2);
  }, [n]);
  const probes: { sid: string; angle: number; kind: "ph" | "ec" | "turb" | "temp" }[] = [
    { sid: id("AT").replace("01", "01"), angle: 0.4, kind: "ph" },
    { sid: `AT-${p}02`, angle: 2.0, kind: "ec" },
    { sid: `AT-${p}03`, angle: 3.6, kind: "turb" },
    { sid: `TT-${p}01`, angle: 5.1, kind: "temp" },
  ];
  const esp: V3 = [0.2, 0.95, 0.25];
  const cables = useMemo(
    () =>
      probes.map((pr) => {
        const a = new THREE.Vector3(-0.5 + Math.cos(pr.angle) * 0.09, 1.62, Math.sin(pr.angle) * 0.09);
        const b = new THREE.Vector3(esp[0] - 0.08, esp[1] + 0.05, esp[2]);
        const mid = new THREE.Vector3((a.x + b.x) / 2, 1.75, (a.z + b.z) / 2);
        return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, mid, b]), 16, 0.008, 5);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const lightOn = (c: "green" | "amber" | "red") =>
    (c === "green" && (state === "ACCEPTER" || state === "CONFORME")) ||
    (c === "amber" && (state === "EN_ATTENTE" || state === "VERIF_LABO" || state === "MESURE")) ||
    (c === "red" && (state === "REJETER" || state === "NON_CONFORME"));
  return (
    <group position={position}>
      {/* Skid */}
      <Selectable id={id("ST")}>
        <mesh position={[0, 0.92, 0]} material={M.brushed} castShadow receiveShadow>
          <boxGeometry args={[2.4, 0.06, 1.2]} />
        </mesh>
        {[
          [-1.12, -0.52],
          [1.12, -0.52],
          [-1.12, 0.52],
          [1.12, 0.52],
        ].map(([x, z]) => (
          <mesh key={`${x}${z}`} position={[x, 0.45, z]} material={M.steel} castShadow>
            <boxGeometry args={[0.06, 0.9, 0.06]} />
          </mesh>
        ))}
        <mesh position={[0, 0.25, 0]} material={M.steelDark}>
          <boxGeometry args={[2.3, 0.04, 1.1]} />
        </mesh>
        <mesh position={[0, 0.5, -0.55]} material={M.paintGrey}>
          <boxGeometry args={[2.2, 0.45, 0.06]} />
        </mesh>
        <mesh position={[0, 2.35, -0.55]} material={M.steelDark}>
          <boxGeometry args={[2.4, 0.06, 0.06]} />
        </mesh>
        {[-1.15, 1.15].map((x) => (
          <mesh key={x} position={[x, 1.65, -0.55]} material={M.steelDark}>
            <boxGeometry args={[0.05, 1.4, 0.05]} />
          </mesh>
        ))}
        <mesh position={[0, 2.12, -0.52]}>
          <planeGeometry args={[1.6, 0.4]} />
          <meshBasicMaterial map={sign} toneMapped={false} />
        </mesh>
        {/* bac de récupération */}
        <mesh position={[-0.15, 1.0, 0.42]} material={M.glass}>
          <cylinderGeometry args={[0.07, 0.07, 0.12, 12]} />
        </mesh>
      </Selectable>
      {/* Chambre d'échantillon */}
      <Selectable id={id("CH")}>
        <mesh position={[-0.5, 0.96, 0]} material={M.steelDark}>
          <cylinderGeometry args={[0.2, 0.2, 0.03, 24]} />
        </mesh>
        <mesh position={[-0.5, 1.2, 0]} material={M.glass}>
          <cylinderGeometry args={[0.16, 0.16, 0.46, 24]} />
        </mesh>
        <mesh ref={sampleMesh} position={[-0.5, 0.98, 0]} scale={[1, 0.001, 1]} material={M.milk}>
          <cylinderGeometry args={[0.15, 0.15, 1, 20]} />
        </mesh>
        <mesh position={[-0.5, 1.45, 0]} material={M.steel} castShadow>
          <cylinderGeometry args={[0.19, 0.19, 0.04, 24]} />
        </mesh>
      </Selectable>
      {/* Capteurs */}
      {probes.map((pr) => {
        const x = -0.5 + Math.cos(pr.angle) * 0.09;
        const z = Math.sin(pr.angle) * 0.09;
        return (
          <Selectable key={pr.sid} id={pr.sid} position={[x, 0, z]}>
            {pr.kind === "ph" && (
              <>
                <mesh position={[0, 1.3, 0]} material={M.glass}>
                  <cylinderGeometry args={[0.014, 0.014, 0.5, 8]} />
                </mesh>
                <mesh position={[0, 1.1, 0]} material={M.paintWhite}>
                  <sphereGeometry args={[0.018, 8, 6]} />
                </mesh>
                <mesh position={[0, 1.6, 0]} material={M.paintBlue}>
                  <cylinderGeometry args={[0.024, 0.024, 0.12, 10]} />
                </mesh>
              </>
            )}
            {pr.kind === "ec" && (
              <>
                <mesh position={[0, 1.3, 0]} material={M.black}>
                  <cylinderGeometry args={[0.017, 0.017, 0.5, 8]} />
                </mesh>
                <mesh position={[0, 1.07, 0]} material={M.paintWhite}>
                  <cylinderGeometry args={[0.018, 0.018, 0.05, 8]} />
                </mesh>
                <mesh position={[0, 1.6, 0]} material={M.black}>
                  <cylinderGeometry args={[0.026, 0.026, 0.12, 10]} />
                </mesh>
              </>
            )}
            {pr.kind === "turb" && (
              <>
                <mesh position={[0, 1.33, 0]} material={M.black}>
                  <boxGeometry args={[0.03, 0.44, 0.03]} />
                </mesh>
                {[-0.025, 0.025].map((dx) => (
                  <mesh key={dx} position={[dx, 1.1, 0]} material={M.black}>
                    <boxGeometry args={[0.018, 0.07, 0.035]} />
                  </mesh>
                ))}
                <mesh position={[0, 1.6, 0]} material={M.paintGrey}>
                  <boxGeometry args={[0.06, 0.1, 0.04]} />
                </mesh>
              </>
            )}
            {pr.kind === "temp" && (
              <>
                <mesh position={[0, 1.3, 0]} material={M.steel}>
                  <cylinderGeometry args={[0.008, 0.008, 0.5, 6]} />
                </mesh>
                <mesh position={[0, 1.58, 0]} material={M.black}>
                  <cylinderGeometry args={[0.012, 0.012, 0.1, 6]} />
                </mesh>
              </>
            )}
          </Selectable>
        );
      })}
      {cables.map((g, i) => (
        <mesh key={i} geometry={g} material={M.black} raycast={() => null} />
      ))}
      {/* ESP32 */}
      <Selectable id={id("ESP")} position={esp}>
        <mesh position={[0, 0.045, 0]} material={M.glass}>
          <boxGeometry args={[0.34, 0.09, 0.24]} />
        </mesh>
        <mesh position={[0, 0.015, 0]} material={M.pcb}>
          <boxGeometry args={[0.26, 0.015, 0.14]} />
        </mesh>
        <mesh position={[0.04, 0.03, 0]} material={M.brushed}>
          <boxGeometry args={[0.09, 0.014, 0.07]} />
        </mesh>
        <mesh position={[-0.1, 0.03, 0.05]} material={LIGHT.cyan}>
          <boxGeometry args={[0.012, 0.01, 0.012]} />
        </mesh>
        {[-0.08, -0.04, 0, 0.04, 0.08].map((x) => (
          <mesh key={x} position={[x, 0.025, -0.06]} material={M.black}>
            <boxGeometry args={[0.02, 0.015, 0.015]} />
          </mesh>
        ))}
      </Selectable>
      {/* Écran */}
      <Selectable id={id("HMI")} position={[0.65, 0.95, -0.3]}>
        <mesh position={[0, 0.12, 0]} material={M.steelDark}>
          <boxGeometry args={[0.06, 0.24, 0.06]} />
        </mesh>
        <mesh position={[0, 0.55, 0]} rotation={[-0.15, 0, 0]} material={M.black} castShadow>
          <boxGeometry args={[0.92, 0.6, 0.05]} />
        </mesh>
        <mesh position={[0, 0.55, 0.03]} rotation={[-0.15, 0, 0]}>
          <planeGeometry args={[0.84, 0.525]} />
          <meshBasicMaterial map={screen} toneMapped={false} />
        </mesh>
      </Selectable>
      {/* Colonne lumineuse */}
      <Selectable id={id("LS")} position={[1.08, 0.95, 0.4]}>
        <mesh position={[0, 0.3, 0]} material={M.steelDark}>
          <cylinderGeometry args={[0.018, 0.018, 0.6, 8]} />
        </mesh>
        {(["green", "amber", "red"] as const).map((c, i) => (
          <mesh key={c} ref={c === "amber" ? blink : undefined} position={[0, 0.66 + i * 0.1, 0]} material={lightOn(c) ? LIGHT[c] : LIGHT[`${c}Dim` as "greenDim"]}>
            <cylinderGeometry args={[0.05, 0.05, 0.09, 16]} />
          </mesh>
        ))}
        <mesh position={[0, 0.98, 0]} material={M.black}>
          <cylinderGeometry args={[0.05, 0.05, 0.04, 16]} />
        </mesh>
      </Selectable>
      <Tag position={[0, 2.75, 0]} tone={state === "ACCEPTER" || state === "CONFORME" ? "ok" : state === "REJETER" || state === "NON_CONFORME" ? "alarm" : state === "VEILLE" ? "default" : "warn"}>
        Station MilkScan {n} · {STATE_TEXT[state]}
      </Tag>
    </group>
  );
}

// ───────────── Vanne de dérivation 3 voies (composant le plus détaillé) ─────────────
export function DiversionValve() {
  const open = useSim((s) => s.sim.valves["FDV-301"].open);
  const moving = useSim((s) => s.sim.valves["FDV-301"].moving > 0);
  const manual = useSim((s) => s.sim.valves["FDV-301"].mode === "manual");
  const focused = useSim((s) => s.ui.selectedId === "FDV-301" || s.ui.focus.key === "derivation");
  const stem = useRef<THREE.Group>(null);
  const ind = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    if (useSim.getState().sim.paused) return;
    const t = open ? 0.1 : -0.04;
    if (stem.current) stem.current.position.y = damp(stem.current.position.y, t, 4, dt);
    if (ind.current) ind.current.position.y = 1.36 + (stem.current?.position.y ?? 0) * 0.6;
  });
  const indMat = moving ? LIGHT.amber : open ? LIGHT.green : LIGHT.red;
  const label = moving ? "TRANSITION" : open ? "AVANT" : "DÉRIVATION";
  const nozzle = (pos: V3, rot: V3, len = 0.24) => (
    <group position={pos} rotation={rot}>
      <mesh material={M.steel} castShadow>
        <cylinderGeometry args={[0.085, 0.085, len, 18]} />
      </mesh>
      <mesh position={[0, len / 2, 0]} material={M.steel}>
        <cylinderGeometry args={[0.14, 0.14, 0.035, 20]} />
      </mesh>
      <mesh position={[0, len / 2 - 0.04, 0]} material={M.steelDark}>
        <cylinderGeometry args={[0.11, 0.11, 0.06, 6]} />
      </mesh>
    </group>
  );
  return (
    <Selectable id="FDV-301" position={POS.fdv}>
      {/* corps */}
      <mesh material={M.steel} castShadow>
        <cylinderGeometry args={[0.2, 0.2, 0.55, 28]} />
      </mesh>
      <mesh position={[0, -0.05, 0]} material={M.steelDark}>
        <torusGeometry args={[0.2, 0.012, 6, 28]} />
      </mesh>
      {nozzle([-0.27, 0, 0], [0, 0, Math.PI / 2])}
      {nozzle([0.27, 0, 0], [0, 0, -Math.PI / 2])}
      {nozzle([0, -0.36, 0], [Math.PI, 0, 0], 0.2)}
      {/* chapeau + clamp */}
      <mesh position={[0, 0.31, 0]} material={M.brushed}>
        <cylinderGeometry args={[0.16, 0.2, 0.08, 24]} />
      </mesh>
      {/* lanterne */}
      {[-0.1, 0.1].map((x) => (
        <mesh key={x} position={[x, 0.52, 0]} material={M.steel}>
          <cylinderGeometry args={[0.018, 0.018, 0.36, 8]} />
        </mesh>
      ))}
      <group ref={stem} position={[0, 0.1, 0]}>
        <mesh position={[0, 0.42, 0]} material={M.steelDark}>
          <cylinderGeometry args={[0.02, 0.02, 0.4, 8]} />
        </mesh>
        <mesh position={[0, 0.45, 0]} material={M.paintYellow}>
          <boxGeometry args={[0.09, 0.05, 0.06]} />
        </mesh>
      </group>
      {/* actionneur pneumatique à ressort */}
      <mesh position={[0, 0.95, 0]} material={M.brushed} castShadow>
        <cylinderGeometry args={[0.17, 0.17, 0.42, 28]} />
      </mesh>
      {[0.76, 1.14].map((y) => (
        <mesh key={y} position={[0, y, 0]} material={M.steelDark}>
          <cylinderGeometry args={[0.18, 0.18, 0.03, 28]} />
        </mesh>
      ))}
      <mesh position={[0, 0.95, 0.172]} material={M.paintBlue}>
        <boxGeometry args={[0.16, 0.08, 0.005]} />
      </mesh>
      {/* électrovanne + alimentation air */}
      <mesh position={[0.24, 1.0, 0]} material={M.black}>
        <boxGeometry args={[0.1, 0.12, 0.08]} />
      </mesh>
      <mesh position={[0.24, 1.08, 0.045]} material={open ? LIGHT.green : LIGHT.off}>
        <sphereGeometry args={[0.012, 8, 6]} />
      </mesh>
      <mesh position={[0.36, 0.7, 0]} material={M.paintYellow}>
        <cylinderGeometry args={[0.008, 0.008, 0.6, 6]} />
      </mesh>
      {/* boîtier de fins de course */}
      <mesh position={[0, 1.24, 0]} material={M.paintGrey}>
        <boxGeometry args={[0.16, 0.12, 0.16]} />
      </mesh>
      <mesh position={[-0.04, 1.24, 0.082]} material={open && !moving ? LIGHT.green : LIGHT.greenDim}>
        <boxGeometry args={[0.03, 0.03, 0.005]} />
      </mesh>
      <mesh position={[0.04, 1.24, 0.082]} material={!open && !moving ? LIGHT.red : LIGHT.redDim}>
        <boxGeometry args={[0.03, 0.03, 0.005]} />
      </mesh>
      {/* indicateur de position (dôme) */}
      <mesh position={[0, 1.38, 0]} material={M.glass}>
        <sphereGeometry args={[0.07, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh ref={ind} position={[0, 1.36, 0]} material={indMat}>
        <cylinderGeometry args={[0.045, 0.045, 0.04, 16]} />
      </mesh>
      {manual && (
        <mesh position={[-0.2, 0.95, 0]} material={LIGHT.amber}>
          <boxGeometry args={[0.03, 0.1, 0.1]} />
        </mesh>
      )}
      <Tag position={[0, 1.75, 0]} tone={moving ? "warn" : open ? "ok" : "alarm"} always={focused}>
        FDV-301 · {label}
        {manual ? " (MANUEL)" : " (AUTO)"}
      </Tag>
      {focused && (
        <>
          <Tag position={[-0.75, 0.15, 0]} tone="info" always>
            ENTRÉE ← chambreur
          </Tag>
          <Tag position={[0.85, 0.15, 0]} tone={open ? "ok" : "default"} always>
            AVANT → refroidissement
          </Tag>
          <Tag position={[0, -0.75, 0.2]} tone={!open ? "alarm" : "default"} always>
            DÉRIVATION ↓ bac de lancement
          </Tag>
        </>
      )}
    </Selectable>
  );
}

// ───────────── Station NEP ─────────────
export function CipStation() {
  const screen = useLiveScreen(512, 320, (ctx, s, w, h) => {
    const c = s.cip;
    ctx.fillStyle = "#0e0a1c";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#c4a1ff";
    ctx.font = "700 26px system-ui";
    ctx.fillText("Station NEP — nettoyage en place", 16, 34);
    ctx.font = "600 20px system-ui";
    CIP_PHASES.forEach((ph, i) => {
      const done = c.active ? i < c.phase : s.line === "propre" && c.cycles > 0;
      const cur = c.active && i === c.phase;
      ctx.fillStyle = cur ? "#fde047" : done ? "#4ade80" : "#64748b";
      ctx.fillText(`${done ? "✔" : cur ? "▶" : "○"} ${ph.label}`, 16, 74 + i * 30);
    });
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 19px ui-monospace, monospace";
    ctx.fillText(`T ${c.temp.toFixed(1)} °C   CE ${c.cond.toFixed(1)} mS/cm`, 16, 240);
    const prog = cipProgress(s);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(16, 258, w - 32, 20);
    ctx.fillStyle = "#b26bff";
    ctx.fillRect(16, 258, (w - 32) * prog, 20);
    ctx.fillStyle = s.line === "propre" ? "#4ade80" : s.line === "nettoyage" ? "#fde047" : "#f87171";
    ctx.font = "800 20px system-ui";
    ctx.fillText(`Ligne : ${s.line.toUpperCase()}`, 16, 306);
    void h;
  });
  const colors = ["#2f7bff", "#b26bff", "#e8e04a"];
  return (
    <group>
      {POS.cipTanks.map((p, i) => (
        <group key={i}>
          <Tank id={`TK-90${i + 1}`} position={p} radius={0.7} height={2.2} legH={0.6} accent={colors[i]} />
        </group>
      ))}
      <Selectable id="CIP-901" position={POS.cip901}>
        <mesh position={[0, 0.1, 0]} material={M.steelDark}>
          <boxGeometry args={[1.5, 0.2, 0.55]} />
        </mesh>
        <mesh position={[0, 1.15, 0]} material={M.brushed} castShadow>
          <boxGeometry args={[1.5, 1.9, 0.5]} />
        </mesh>
        <mesh position={[0, 1.5, 0.252]}>
          <planeGeometry args={[1.0, 0.625]} />
          <meshBasicMaterial map={screen} toneMapped={false} />
        </mesh>
        <mesh position={[-0.55, 1.0, 0.26]} rotation={[Math.PI / 2, 0, 0]} material={LIGHT.green}>
          <cylinderGeometry args={[0.035, 0.035, 0.03, 14]} />
        </mesh>
        <Tag position={[0, 2.45, 0]}>CIP-901 Station NEP</Tag>
      </Selectable>
      {/* réchauffeur tubulaire NEP sur l'aller */}
      <mesh position={[-21.4, 3.3, -6.6]} rotation={[0, 0, Math.PI / 2]} material={M.insulation} castShadow raycast={() => null}>
        <cylinderGeometry args={[0.2, 0.2, 1.2, 16]} />
      </mesh>
    </group>
  );
}

// ───────────── Skid du pasteurisateur ─────────────
export function PasteurizerSkid() {
  const x0 = -20.6;
  const x1 = 1.9;
  const z0 = -3.2;
  const z1 = 4.2;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  return (
    <group raycast={() => null}>
      {/* bac de rétention */}
      <mesh position={[cx, 0.03, cz]} receiveShadow>
        <boxGeometry args={[x1 - x0, 0.02, z1 - z0]} />
        <meshStandardMaterial color="#9aa2ab" metalness={0.6} roughness={0.45} />
      </mesh>
      {/* longerons et traverses inox */}
      {[z0, z1].map((z) => (
        <mesh key={z} position={[cx, 0.1, z]} material={M.steel} castShadow>
          <boxGeometry args={[x1 - x0, 0.16, 0.12]} />
        </mesh>
      ))}
      {Array.from({ length: 9 }).map((_, i) => (
        <mesh key={i} position={[x0 + ((x1 - x0) * i) / 8, 0.1, cz]} material={M.steel}>
          <boxGeometry args={[0.12, 0.16, z1 - z0]} />
        </mesh>
      ))}
      {/* pieds réglables */}
      {[x0, cx, x1].flatMap((x) =>
        [z0, z1].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.02, z]} material={M.steelDark}>
            <cylinderGeometry args={[0.1, 0.12, 0.04, 12]} />
          </mesh>
        )),
      )}
      {/* garde-corps avant */}
      {[-18, -12, -6, 0].map((x) => (
        <mesh key={x} position={[x, 0.55, z1 + 0.05]} material={M.steelDark}>
          <boxGeometry args={[0.04, 0.9, 0.04]} />
        </mesh>
      ))}
      <mesh position={[-9, 1.0, z1 + 0.05]} material={M.steel}>
        <boxGeometry args={[18, 0.04, 0.04]} />
      </mesh>
    </group>
  );
}

/** Purgeur de vapeur + évacuation condensats */
export function SteamTrap() {
  return (
    <group position={[-13.2, 0, -6.0]} raycast={() => null}>
      <mesh position={[0, 0.17, 0]} material={M.steelDark}>
        <boxGeometry args={[0.18, 0.14, 0.14]} />
      </mesh>
      <mesh position={[0, 0.03, 0]} material={M.black}>
        <cylinderGeometry args={[0.16, 0.16, 0.04, 14]} />
      </mesh>
    </group>
  );
}

/** Armoire de commande + IHM + enregistreur de température */
export function ControlPanel() {
  const hmi = useLiveScreen(512, 320, (ctx, s, w, h) => {
    const ph = s.phys;
    const fdv = s.valves["FDV-301"];
    ctx.fillStyle = "#08131f";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "700 24px system-ui";
    ctx.fillText("Pasteurisateur HTST — IHM", 16, 32);
    ctx.font = "600 19px ui-monospace, monospace";
    const rows: [string, string, boolean][] = [
      ["Débit FT-301", `${Math.round(ph.feedFlow)} L/h`, true],
      ["Préchauffé TT-306", `${ph.regenOut.toFixed(1)} °C`, true],
      ["Chambreur TT-303", `${ph.holdEndTemp.toFixed(1)} °C`, ph.holdEndTemp >= s.rules.requiredTemp],
      ["Chambrage", `${ph.holdingTime.toFixed(1)} s`, ph.holdingTime >= s.rules.requiredHold],
      ["Eau chaude TT-310", `${ph.hwTemp.toFixed(1)} °C`, true],
      ["Sortie TT-305", `${ph.coolSectionOut.toFixed(1)} °C`, true],
    ];
    rows.forEach(([k, v, ok], i) => {
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(k, 16, 70 + i * 32);
      ctx.fillStyle = ok ? "#e2e8f0" : "#f87171";
      ctx.fillText(v, 300, 70 + i * 32);
    });
    const fwd = fdv.open && fdv.moving <= 0;
    ctx.fillStyle = fdv.moving > 0 ? "#f59e0b" : fwd ? "#22c55e" : "#ef4444";
    ctx.fillRect(16, h - 46, w - 32, 34);
    ctx.fillStyle = "#04101c";
    ctx.font = "800 20px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(`FDV-301 : ${fdv.moving > 0 ? "TRANSITION" : fwd ? "AVANT" : "DÉRIVATION"}`, w / 2, h - 22);
    ctx.textAlign = "left";
  });
  const rec = useLiveScreen(512, 320, (ctx, s, w, h) => {
    ctx.fillStyle = "#f8f5ea";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#d9cfb0";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      ctx.beginPath();
      ctx.moveTo(0, (h * i) / 10);
      ctx.lineTo(w, (h * i) / 10);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo((w * i) / 10, 0);
      ctx.lineTo((w * i) / 10, h);
      ctx.stroke();
    }
    const tmin = 0;
    const tmax = 90;
    const y = (t: number) => h - ((t - tmin) / (tmax - tmin)) * (h - 40) - 20;
    ctx.strokeStyle = "#dc2626";
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(0, y(s.rules.requiredTemp));
    ctx.lineTo(w, y(s.rules.requiredTemp));
    ctx.stroke();
    ctx.setLineDash([]);
    const pts = s.telemetry.slice(-240);
    ctx.strokeStyle = "#1d4ed8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = (i / 239) * w;
      if (i === 0) ctx.moveTo(x, y(p.holdTemp));
      else ctx.lineTo(x, y(p.holdTemp));
    });
    ctx.stroke();
    ctx.fillStyle = "#334155";
    ctx.font = "700 20px system-ui";
    ctx.fillText("Enregistreur T° pasteurisation (simulé)", 12, 26);
    ctx.font = "500 16px system-ui";
    ctx.fillStyle = "#dc2626";
    ctx.fillText(`consigne mini ${s.rules.requiredTemp} °C`, 12, 48);
  });
  return (
    <Selectable id="CP-301" position={POS.cp301}>
      <mesh position={[0, 0.1, 0]} material={M.steelDark}>
        <boxGeometry args={[1.3, 0.2, 0.55]} />
      </mesh>
      <mesh position={[0, 1.15, 0]} material={M.brushed} castShadow>
        <boxGeometry args={[1.3, 1.9, 0.5]} />
      </mesh>
      <mesh position={[0, 2.13, 0.03]} material={M.steel}>
        <boxGeometry args={[1.36, 0.06, 0.58]} />
      </mesh>
      {/* IHM */}
      <mesh position={[-0.28, 1.55, 0.252]}>
        <planeGeometry args={[0.6, 0.375]} />
        <meshBasicMaterial map={hmi} toneMapped={false} />
      </mesh>
      {/* enregistreur */}
      <mesh position={[0.33, 1.55, 0.252]}>
        <planeGeometry args={[0.52, 0.325]} />
        <meshBasicMaterial map={rec} toneMapped={false} />
      </mesh>
      {/* boutons : marche, arrêt, arrêt d'urgence */}
      {[
        [-0.4, LIGHT.green],
        [-0.2, LIGHT.red],
      ].map(([x, m], i) => (
        <mesh key={i} position={[x as number, 1.05, 0.26]} rotation={[Math.PI / 2, 0, 0]} material={m as THREE.Material}>
          <cylinderGeometry args={[0.035, 0.035, 0.03, 14]} />
        </mesh>
      ))}
      <mesh position={[0.3, 1.02, 0.27]} rotation={[Math.PI / 2, 0, 0]} material={M.paintRed}>
        <cylinderGeometry args={[0.07, 0.07, 0.05, 18]} />
      </mesh>
      <mesh position={[0.3, 1.02, 0.255]} rotation={[Math.PI / 2, 0, 0]} material={M.paintYellow}>
        <cylinderGeometry args={[0.1, 0.1, 0.01, 18]} />
      </mesh>
      <Tag position={[0, 2.45, 0]}>CP-301 Armoire pasteurisateur</Tag>
    </Selectable>
  );
}

export function Chiller() {
  const on = useSim((s) => s.sim.pumps["P-401"].running);
  const fans = useRef<THREE.Group[]>([]);
  useFrame((_, dt) => {
    if (!on || isPaused()) return;
    fans.current.forEach((f) => f && (f.rotation.y += dt * 10));
  });
  return (
    <Selectable id="CH-401" position={POS.ch401}>
      <mesh position={[0, 0.75, 0]} material={M.paintWhite} castShadow>
        <boxGeometry args={[3, 1.5, 1.8]} />
      </mesh>
      <mesh position={[0, 0.7, 0.91]} material={M.steelDark}>
        <boxGeometry args={[2.6, 1.0, 0.02]} />
      </mesh>
      {[-0.75, 0.75].map((x, i) => (
        <group key={x} position={[x, 1.52, 0]}>
          <mesh material={M.black}>
            <cylinderGeometry args={[0.6, 0.6, 0.06, 24]} />
          </mesh>
          <group ref={(g) => void (g && (fans.current[i] = g))} position={[0, 0.05, 0]}>
            {[0, 1, 2].map((k) => (
              <mesh key={k} rotation={[0, (k * Math.PI * 2) / 3, 0]} material={M.steel}>
                <boxGeometry args={[1.0, 0.02, 0.16]} />
              </mesh>
            ))}
          </group>
        </group>
      ))}
      <mesh position={[1.3, 1.2, 0.92]} material={on ? LIGHT.green : LIGHT.off}>
        <boxGeometry args={[0.1, 0.1, 0.02]} />
      </mesh>
      <Tag position={[0, 2.3, 0]} tone={on ? "info" : "default"}>
        CH-401 Groupe eau glacée {on ? "● marche" : "○ arrêt"}
      </Tag>
    </Selectable>
  );
}

// ───────────── Poste de libération ─────────────
export function ReleaseStation() {
  const screen = useLiveScreen(512, 384, (ctx, s, w, h) => {
    const b = s.batches[s.proc.batchIndex];
    ctx.fillStyle = "#06121f";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "700 26px system-ui";
    ctx.fillText("Libération du lot", 18, 36);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 22px system-ui";
    ctx.fillText(b ? b.id : "—", 18, 66);
    if (b) {
      const checks = releaseChecks(s, b);
      ctx.font = "500 17px system-ui";
      checks.forEach((c, i) => {
        ctx.fillStyle = c.ok ? "#22c55e" : "#f87171";
        ctx.fillText(`${c.ok ? "✔" : "✖"} ${c.label}`, 18, 100 + i * 28);
      });
      const st = s.proc.stage === 6 && s.proc.sub === "done" ? b.release : b.stages[6] === "pending" || b.stages[6] === "active" ? (s.proc.stage === 6 ? "CONTRÔLE…" : "—") : b.release;
      const col = st === "LIBÉRÉ" ? "#22c55e" : st === "REJETÉ" ? "#ef4444" : st === "EN_ATTENTE" ? "#f59e0b" : "#475569";
      ctx.fillStyle = col;
      ctx.fillRect(18, 262, w - 36, 64);
      ctx.fillStyle = "#04101c";
      ctx.font = "800 34px system-ui";
      ctx.textAlign = "center";
      ctx.fillText(st === "EN_ATTENTE" ? "EN ATTENTE" : st, w / 2, 306);
      ctx.textAlign = "left";
    }
    ctx.fillStyle = "#fbbf24";
    ctx.font = "600 14px system-ui";
    ctx.fillText("SIMULATION — ne constitue pas une libération réglementaire", 18, 360);
    void h;
    void finalStatus;
  });
  const release = useSim((s) => {
    const b = s.sim.batches[s.sim.proc.batchIndex];
    return s.sim.proc.stage === 6 && s.sim.proc.sub === "done" ? b.release : null;
  });
  return (
    <Selectable id="REL-701" position={POS.release}>
      <mesh position={[0, 0.45, 0]} material={M.paintGrey} castShadow>
        <boxGeometry args={[2.2, 0.9, 0.9]} />
      </mesh>
      <mesh position={[0, 0.95, 0.05]} rotation={[-0.35, 0, 0]} material={M.steelDark}>
        <boxGeometry args={[2.2, 0.08, 0.8]} />
      </mesh>
      <mesh position={[0, 1.55, -0.3]} material={M.black} castShadow>
        <boxGeometry args={[1.2, 0.92, 0.06]} />
      </mesh>
      <mesh position={[0, 1.55, -0.265]}>
        <planeGeometry args={[1.12, 0.84]} />
        <meshBasicMaterial map={screen} toneMapped={false} />
      </mesh>
      <mesh position={[0, 1.05, -0.3]} material={M.steelDark}>
        <boxGeometry args={[0.08, 0.2, 0.06]} />
      </mesh>
      <group position={[1.25, 0.9, -0.3]}>
        <mesh position={[0, 0.3, 0]} material={M.steelDark}>
          <cylinderGeometry args={[0.02, 0.02, 0.6, 8]} />
        </mesh>
        {(["green", "amber", "red"] as const).map((c, i) => {
          const on = (c === "green" && release === "LIBÉRÉ") || (c === "amber" && release === "EN_ATTENTE") || (c === "red" && release === "REJETÉ");
          return (
            <mesh key={c} position={[0, 0.66 + i * 0.1, 0]} material={on ? LIGHT[c] : LIGHT[`${c}Dim` as "greenDim"]}>
              <cylinderGeometry args={[0.05, 0.05, 0.09, 16]} />
            </mesh>
          );
        })}
      </group>
      <Tag position={[0, 2.4, 0]} tone={release === "LIBÉRÉ" ? "ok" : release === "REJETÉ" ? "alarm" : release ? "warn" : "default"}>
        REL-701 Poste de libération {release ? `· ${release}` : ""}
      </Tag>
    </Selectable>
  );
}

export function Gate() {
  const arm = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (!arm.current || useSim.getState().sim.paused) return;
    arm.current.rotation.z = damp(arm.current.rotation.z, useSim.getState().sim.phys.gateOpen * 1.35, 3, dt);
  });
  return (
    <Selectable id="GATE-701" position={POS.gate}>
      <mesh position={[0, 0.55, 0]} material={M.paintYellow} castShadow>
        <boxGeometry args={[0.4, 1.1, 0.4]} />
      </mesh>
      <group ref={arm} position={[0, 1.0, 0]}>
        {Array.from({ length: 8 }).map((_, i) => (
          <mesh key={i} position={[0.35 + i * 0.5, 0, 0]} material={i % 2 ? M.paintWhite : M.paintRed} castShadow>
            <boxGeometry args={[0.5, 0.1, 0.08]} />
          </mesh>
        ))}
      </group>
    </Selectable>
  );
}

// ───────────── Bâtiment / sol ─────────────
// Zones in neutral grey; only the active zone is highlighted, in green (running).
export const ZONES: { stages: number[]; cip?: boolean; x0: number; x1: number; label: string; color: string }[] = [
  { stages: [0, 1], x0: -60, x1: -30.5, label: "1-2 · RÉCEPTION", color: "#1e7b34" },
  { stages: [], cip: true, x0: -30.5, x1: -21.5, label: "NEP · NETTOYAGE", color: "#1e7b34" },
  { stages: [2], x0: -21.5, x1: 5.5, label: "3 · PASTEURISATION", color: "#1e7b34" },
  { stages: [3], x0: 5.5, x1: 15.5, label: "4 · REFROIDISSEMENT", color: "#1e7b34" },
  { stages: [4], x0: 15.5, x1: 34.5, label: "5 · STOCKAGE", color: "#1e7b34" },
  { stages: [5], x0: 34.5, x1: 41.5, label: "6 · MILKSCAN AI", color: "#1e7b34" },
  { stages: [6], x0: 41.5, x1: 52, label: "7 · LIBÉRATION", color: "#1e7b34" },
];

export function Building() {
  const current = useSim((s) => s.sim.proc.stage);
  const cipActive = useSim((s) => s.sim.cip.active);
  const floorRef = useRef<THREE.Mesh>(null);
  return (
    <group>
      <mesh ref={floorRef} name="floor" rotation={[-Math.PI / 2, 0, 0]} position={[-6, 0, -1]} receiveShadow material={M.concrete}>
        <planeGeometry args={[150, 44]} />
      </mesh>
      {/* voie camion */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-66, 0.005, 6]} receiveShadow raycast={() => null}>
        <planeGeometry args={[44, 5.5]} />
        <meshStandardMaterial color="#3b3f45" roughness={0.95} />
      </mesh>
      {Array.from({ length: 12 }).map((_, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[-86 + i * 3.6, 0.01, 6]} raycast={() => null}>
          <planeGeometry args={[1.6, 0.12]} />
          <meshBasicMaterial color="#e5e7eb" />
        </mesh>
      ))}
      {ZONES.map((z) => {
        const active = z.cip ? cipActive : !cipActive && z.stages.includes(current);
        const w = z.x1 - z.x0;
        return (
          <group key={z.label}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(z.x0 + z.x1) / 2, 0.008, -0.25]} receiveShadow raycast={() => null}>
              <planeGeometry args={[w - 0.4, 26]} />
              <meshStandardMaterial color={z.color} transparent opacity={active ? 0.16 : 0.06} roughness={0.9} depthWrite={false} />
            </mesh>
            {[-13.1, 12.6].map((zz) => (
              <mesh key={zz} rotation={[-Math.PI / 2, 0, 0]} position={[(z.x0 + z.x1) / 2, 0.012, zz]} raycast={() => null}>
                <planeGeometry args={[w - 0.4, 0.18]} />
                <meshBasicMaterial color={active ? z.color : "#cbd5e1"} transparent opacity={active ? 0.95 : 0.4} />
              </mesh>
            ))}
            <FloorText text={z.label} position={[(z.x0 + z.x1) / 2, 0.02, 11.2]} size={[Math.min(w - 1, 9), 1.3]} color={active ? z.color : "#cbd5e1"} />
          </group>
        );
      })}
      <FloorText text="QUAI D'EXPÉDITION" position={[49, 0.02, 7.5]} size={[6, 0.9]} color="#cbd5e1" />
      {/* mur arrière + poteaux */}
      <mesh position={[-6, 3.5, -14.6]} receiveShadow castShadow>
        <boxGeometry args={[124, 7, 0.3]} />
        <meshStandardMaterial color="#9aa3ad" roughness={0.9} />
      </mesh>
      <mesh position={[-6, 6.6, -14.4]}>
        <boxGeometry args={[124, 0.3, 0.2]} />
        <meshStandardMaterial color="#3d5a80" />
      </mesh>
      {Array.from({ length: 13 }).map((_, i) => (
        <mesh key={i} position={[-64 + i * 10, 3.6, -14.1]} castShadow material={M.paintGrey}>
          <boxGeometry args={[0.5, 7.2, 0.5]} />
        </mesh>
      ))}
    </group>
  );
}

