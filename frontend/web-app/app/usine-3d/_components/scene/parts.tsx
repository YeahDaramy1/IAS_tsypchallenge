"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useSim } from "../../_lib/store";
import type { V3 } from "../../_lib/layout";
import { LIGHT, M, Selectable, Tag, emissive, isPaused, useRelated } from "./core";

const damp = THREE.MathUtils.damp;
const glow = emissive("#fbbf24", 1.2);
const manualMat = emissive("#fb923c", 1.4);

// ───────────── Vanne papillon à actionneur pneumatique ─────────────
export function ValveBF({ id, position, axis = "x", r = 0.08, label = true, control = false }: { id: string; position: V3; axis?: "x" | "z"; r?: number; label?: boolean; control?: boolean }) {
  const disc = useRef<THREE.Group>(null);
  const ind = useRef<THREE.Group>(null);
  const open = useSim((s) => s.sim.valves[id]?.open ?? false);
  const manual = useSim((s) => s.sim.valves[id]?.mode === "manual");
  const opening = useSim((s) => Math.round(s.sim.valves[id]?.opening ?? 0));
  const related = useRelated(id);
  useFrame((_, dt) => {
    if (useSim.getState().sim.paused) return;
    const t = control ? (opening / 100) * (Math.PI / 2) : open ? Math.PI / 2 : 0;
    if (disc.current) disc.current.rotation.y = damp(disc.current.rotation.y, t, 5, dt);
    if (ind.current) ind.current.rotation.y = damp(ind.current.rotation.y, t, 5, dt);
  });
  const R = r * 1.9;
  return (
    <Selectable id={id} position={position} rotation={[0, axis === "z" ? Math.PI / 2 : 0, 0]}>
      <mesh rotation={[0, 0, Math.PI / 2]} material={M.steel} castShadow>
        <cylinderGeometry args={[R, R, 0.12, 20, 1, true]} />
      </mesh>
      {[-0.075, 0.075].map((x) => (
        <mesh key={x} position={[x, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={M.steel} castShadow>
          <cylinderGeometry args={[R * 1.15, R * 1.15, 0.03, 20]} />
        </mesh>
      ))}
      <group ref={disc}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={M.steelDark}>
          <cylinderGeometry args={[R * 0.92, R * 0.92, 0.02, 20]} />
        </mesh>
      </group>
      <mesh position={[0, R + 0.07, 0]} material={M.steelDark}>
        <cylinderGeometry args={[0.016, 0.016, 0.14, 8]} />
      </mesh>
      {control ? (
        <group position={[0, R + 0.34, 0]}>
          {/* actionneur à membrane + positionneur */}
          <mesh position={[0, 0.06, 0]} material={M.paintBlue} castShadow>
            <cylinderGeometry args={[0.17, 0.12, 0.14, 22]} />
          </mesh>
          <mesh position={[0, -0.06, 0]} material={M.steelDark}>
            <cylinderGeometry args={[0.02, 0.02, 0.2, 8]} />
          </mesh>
          <mesh position={[0.17, -0.04, 0]} material={M.paintGrey}>
            <boxGeometry args={[0.1, 0.12, 0.09]} />
          </mesh>
        </group>
      ) : (
        <mesh position={[0, R + 0.3, 0]} material={M.brushed} castShadow>
          <cylinderGeometry args={[0.085, 0.085, 0.32, 18]} />
        </mesh>
      )}
      <mesh position={[0, R + 0.14, 0]} material={M.steelDark}>
        <cylinderGeometry args={[0.095, 0.095, 0.03, 18]} />
      </mesh>
      <group ref={ind} position={[0, R + 0.49, 0]}>
        <mesh material={open ? LIGHT.green : LIGHT.red}>
          <cylinderGeometry args={[0.055, 0.06, 0.05, 16]} />
        </mesh>
        <mesh position={[0, 0.03, 0]} material={M.paintWhite}>
          <boxGeometry args={[0.1, 0.012, 0.018]} />
        </mesh>
      </group>
      {manual && (
        <mesh position={[0.1, R + 0.3, 0]} material={manualMat}>
          <boxGeometry args={[0.03, 0.08, 0.08]} />
        </mesh>
      )}
      {related && (
        <mesh rotation={[0, 0, Math.PI / 2]} material={glow}>
          <torusGeometry args={[R * 1.5, 0.025, 8, 24]} />
        </mesh>
      )}
      {label && (
        <Tag position={[0, R + 0.75, 0]} tone={related ? "warn" : open ? "ok" : "default"}>
          {id} {control ? `${open ? opening : 0} %` : open ? "▮ OUV" : "▯ FERM"}
          {manual ? " · M" : ""}
        </Tag>
      )}
    </Selectable>
  );
}

// ───────────── Pompe centrifuge ─────────────
export function Pump({ id, position, rotY = 0, color = M.paintBlue }: { id: string; position: V3; rotY?: number; color?: THREE.Material }) {
  const rotor = useRef<THREE.Group>(null);
  const running = useSim((s) => s.sim.pumps[id]?.running ?? false);
  const manual = useSim((s) => s.sim.pumps[id]?.mode === "manual");
  const speed = useSim((s) => s.sim.pumps[id]?.speed ?? 100);
  useFrame((_, dt) => {
    if (!rotor.current || isPaused() || !running) return;
    rotor.current.rotation.x += dt * 14 * (speed / 100);
  });
  return (
    <Selectable id={id} position={position} rotation={[0, rotY, 0]}>
      <mesh position={[0, 0.05, 0]} material={M.paintGrey} castShadow receiveShadow>
        <boxGeometry args={[1.75, 0.1, 0.6]} />
      </mesh>
      {/* Moteur */}
      <mesh position={[-0.4, 0.42, 0]} rotation={[0, 0, Math.PI / 2]} material={color} castShadow>
        <cylinderGeometry args={[0.21, 0.21, 0.72, 20]} />
      </mesh>
      {Array.from({ length: 6 }).map((_, i) => (
        <mesh key={i} position={[-0.4 + (i - 2.5) * 0.11, 0.42, 0]} rotation={[0, 0, Math.PI / 2]} material={color}>
          <cylinderGeometry args={[0.235, 0.235, 0.025, 20]} />
        </mesh>
      ))}
      <mesh position={[-0.82, 0.42, 0]} rotation={[0, 0, Math.PI / 2]} material={M.paintGrey}>
        <cylinderGeometry args={[0.2, 0.2, 0.12, 20]} />
      </mesh>
      <mesh position={[-0.4, 0.68, 0]} material={color}>
        <boxGeometry args={[0.2, 0.1, 0.18]} />
      </mesh>
      <mesh position={[-0.4, 0.75, 0.05]} material={running ? LIGHT.green : LIGHT.off}>
        <sphereGeometry args={[0.028, 10, 8]} />
      </mesh>
      {[-0.65, -0.15].map((x) => (
        <mesh key={x} position={[x, 0.17, 0]} material={color}>
          <boxGeometry args={[0.12, 0.14, 0.4]} />
        </mesh>
      ))}
      {/* Accouplement tournant (visible) */}
      <group ref={rotor} position={[0.06, 0.42, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={M.steelDark}>
          <cylinderGeometry args={[0.07, 0.07, 0.16, 12]} />
        </mesh>
        {[0, 1, 2].map((k) => (
          <mesh key={k} rotation={[(k * Math.PI) / 3, 0, 0]} material={M.paintYellow}>
            <boxGeometry args={[0.05, 0.24, 0.035]} />
          </mesh>
        ))}
      </group>
      <mesh position={[0.24, 0.43, 0]} rotation={[0, 0, Math.PI / 2]} material={M.steel}>
        <cylinderGeometry args={[0.12, 0.14, 0.16, 16]} />
      </mesh>
      {/* Volute */}
      <mesh position={[0.45, 0.45, 0]} rotation={[0, 0, Math.PI / 2]} material={M.steel} castShadow>
        <cylinderGeometry args={[0.3, 0.3, 0.2, 24]} />
      </mesh>
      <mesh position={[0.45, 0.6, 0]} material={M.steel}>
        <boxGeometry args={[0.2, 0.3, 0.26]} />
      </mesh>
      <mesh position={[0.7, 0.45, 0]} rotation={[0, 0, Math.PI / 2]} material={M.steel}>
        <cylinderGeometry args={[0.07, 0.08, 0.3, 14]} />
      </mesh>
      <mesh position={[0.84, 0.45, 0]} rotation={[0, 0, Math.PI / 2]} material={M.steel}>
        <cylinderGeometry args={[0.12, 0.12, 0.03, 16]} />
      </mesh>
      <mesh position={[0.45, 0.86, 0]} material={M.steel}>
        <cylinderGeometry args={[0.065, 0.075, 0.26, 14]} />
      </mesh>
      <mesh position={[0.45, 0.98, 0]} material={M.steel}>
        <cylinderGeometry args={[0.12, 0.12, 0.03, 16]} />
      </mesh>
      {manual && (
        <mesh position={[-0.4, 0.42, 0.24]} material={manualMat}>
          <boxGeometry args={[0.1, 0.1, 0.02]} />
        </mesh>
      )}
      <Tag position={[0, 1.25, 0]} tone={running ? "ok" : "default"}>
        {id} {running ? `● MARCHE ${speed}%` : "○ ARRÊT"}
        {manual ? " · M" : ""}
      </Tag>
    </Selectable>
  );
}

// ───────────── Débitmètre électromagnétique ─────────────
export function FlowMeter({ id, position, axis = "x", r = 0.08 }: { id: string; position: V3; axis?: "x" | "z"; r?: number }) {
  const value = useSim((s) => Math.round(s.sim.sensors[id]?.value ?? 0));
  return (
    <Selectable id={id} position={position} rotation={[0, axis === "z" ? Math.PI / 2 : 0, 0]}>
      <mesh rotation={[0, 0, Math.PI / 2]} material={M.paintBlue} castShadow>
        <cylinderGeometry args={[r * 1.7, r * 1.7, 0.3, 18]} />
      </mesh>
      {[-0.16, 0.16].map((x) => (
        <mesh key={x} position={[x, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={M.steel}>
          <cylinderGeometry args={[r * 1.95, r * 1.95, 0.03, 18]} />
        </mesh>
      ))}
      <mesh position={[0, r * 1.7 + 0.08, 0]} material={M.steelDark}>
        <cylinderGeometry args={[0.03, 0.03, 0.16, 8]} />
      </mesh>
      <mesh position={[0, r * 1.7 + 0.2, 0]} material={M.paintBlue}>
        <cylinderGeometry args={[0.1, 0.1, 0.09, 18]} />
      </mesh>
      <mesh position={[0, r * 1.7 + 0.2, 0.047]} rotation={[Math.PI / 2, 0, 0]} material={value > 0 ? LIGHT.green : LIGHT.greenDim}>
        <cylinderGeometry args={[0.07, 0.07, 0.01, 18]} />
      </mesh>
      <Tag position={[0, r * 1.7 + 0.45, 0]} tone={value > 0 ? "info" : "default"}>
        {id} {value.toLocaleString("fr-FR")} L/h
      </Tag>
    </Selectable>
  );
}

// ───────────── Manomètre ─────────────
export function Gauge({ id, position, max = 6 }: { id: string; position: V3; max?: number }) {
  const needle = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const v = useSim.getState().sim.sensors[id]?.value ?? 0;
    if (needle.current) needle.current.rotation.z = damp(needle.current.rotation.z, 2.2 - (v / max) * 4.4, 4, dt);
  });
  return (
    <Selectable id={id} position={position}>
      <mesh position={[0, 0.12, 0]} material={M.steel}>
        <cylinderGeometry args={[0.025, 0.025, 0.24, 8]} />
      </mesh>
      <group position={[0, 0.32, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={M.steel} castShadow>
          <cylinderGeometry args={[0.13, 0.13, 0.06, 24]} />
        </mesh>
        <mesh position={[0, 0, 0.031]} material={M.paintWhite}>
          <circleGeometry args={[0.115, 24]} />
        </mesh>
        <mesh ref={needle} position={[0, 0, 0.034]} material={M.paintRed}>
          <boxGeometry args={[0.01, 0.19, 0.004]} />
        </mesh>
      </group>
    </Selectable>
  );
}

// ───────────── Sonde de température ─────────────
export function Probe({ id, position, up = true, tag = false }: { id: string; position: V3; up?: boolean; tag?: boolean }) {
  const v = useSim((s) => s.sim.sensors[id]?.value ?? 0);
  const alarm = useSim((s) => s.sim.sensors[id]?.inAlarm ?? false);
  const unit = useSim((s) => s.sim.sensors[id]?.unit ?? "");
  const d = up ? 1 : -1;
  return (
    <Selectable id={id} position={position}>
      <mesh position={[0, d * 0.13, 0]} material={M.steel}>
        <cylinderGeometry args={[0.022, 0.022, 0.18, 8]} />
      </mesh>
      <mesh position={[0, d * 0.25, 0]} material={M.steel} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 0.08, 12]} />
      </mesh>
      <mesh position={[0, d * 0.3, 0]} material={alarm ? LIGHT.red : LIGHT.cyan}>
        <cylinderGeometry args={[0.035, 0.035, 0.02, 12]} />
      </mesh>
      {tag && (
        <Tag position={[0, d * 0.5, 0]} tone={alarm ? "alarm" : "info"}>
          {id} {v.toFixed(1)} {unit}
        </Tag>
      )}
    </Selectable>
  );
}

// ───────────── Cuve verticale ─────────────
/** Storage tank holding an affected batch (milk exposed to the E-301 anomaly, or rejected batch). */
const AFFECTED_TANK_MAT = new THREE.MeshStandardMaterial({ color: "#c62828", emissive: "#7f1d1d", emissiveIntensity: 0.25, roughness: 0.4, metalness: 0.45 });

export function Tank({
  id,
  position,
  radius,
  height,
  legH = 1,
  insulated = false,
  accent,
  agitator = false,
}: {
  id: string;
  position: V3;
  radius: number;
  height: number;
  legH?: number;
  insulated?: boolean;
  accent?: string;
  agitator?: boolean;
}) {
  const frac = useSim((s) => {
    const t = s.sim.tanks[id];
    return t ? Math.min(1, t.volume / t.capacity) : 0;
  });
  const batch = useSim((s) => s.sim.tanks[id]?.batchId ?? null);
  const vol = useSim((s) => Math.round(s.sim.tanks[id]?.volume ?? 0));
  const temp = useSim((s) => s.sim.tanks[id]?.temp ?? 0);
  const kind = useSim((s) => s.sim.tanks[id]?.kind);
  const release = useSim((s) => s.sim.batches.find((b) => b.id === s.sim.tanks[id]?.batchId)?.release ?? null);
  // Cuve de stockage contenant un lot affecté (lait exposé à l'anomalie E-301, ou lot rejeté) : cuve en rouge
  const affected = useSim((s) => {
    const tk = s.sim.tanks[id];
    if (!tk?.batchId || tk.kind !== "storage") return false;
    const b = s.sim.batches.find((x) => x.id === tk.batchId);
    return !!b && (b.release === "REJETÉ" || b.pasteurization.exposedVolume > 0);
  });
  const xray = useSim((s) => s.ui.xray);
  const milk = useRef<THREE.Mesh>(null);
  const gaugeMilk = useRef<THREE.Mesh>(null);
  const level = useRef(0);
  const rotor = useRef<THREE.Group>(null);
  const cone = radius * 0.35;
  const y0 = legH;
  useFrame((_, dt) => {
    if (!useSim.getState().sim.paused) level.current = damp(level.current, frac, 3, dt);
    const l = Math.max(0.001, level.current);
    if (milk.current) {
      milk.current.scale.y = l * height;
      milk.current.position.y = y0 + (l * height) / 2;
      milk.current.visible = level.current > 0.002;
    }
    if (gaugeMilk.current) {
      gaugeMilk.current.scale.y = l * (height - 0.4);
      gaugeMilk.current.position.y = y0 + 0.2 + (l * (height - 0.4)) / 2;
      gaugeMilk.current.visible = level.current > 0.002;
    }
    if (rotor.current && frac > 0.05 && !isPaused()) rotor.current.rotation.y += dt * 1.5;
  });
  const shellMat = xray ? M.steelXray : affected ? AFFECTED_TANK_MAT : insulated ? M.insulation : M.steel;
  const legs = useMemo(() => [0, 1, 2, 3].map((k) => [Math.cos(k * (Math.PI / 2) + Math.PI / 4) * radius * 0.82, Math.sin(k * (Math.PI / 2) + Math.PI / 4) * radius * 0.82]), [radius]);
  const tone = (kind === "quarantine" && batch) || affected ? "alarm" : release === "LIBÉRÉ" ? "ok" : batch ? "info" : "default";
  return (
    <Selectable id={id} position={position}>
      {legs.map(([x, z], i) => (
        <group key={i}>
          <mesh position={[x, y0 / 2, z]} material={M.steel} castShadow>
            <cylinderGeometry args={[0.07, 0.07, y0, 10]} />
          </mesh>
          <mesh position={[x, 0.02, z]} material={M.steelDark}>
            <cylinderGeometry args={[0.16, 0.16, 0.04, 12]} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, y0 + height / 2, 0]} material={shellMat} castShadow={!xray} receiveShadow>
        <cylinderGeometry args={[radius, radius, height, 40, 1, xray]} />
      </mesh>
      <mesh position={[0, y0 - cone / 2, 0]} rotation={[Math.PI, 0, 0]} material={shellMat} castShadow={!xray}>
        <coneGeometry args={[radius, cone, 40, 1, true]} />
      </mesh>
      <mesh position={[0, y0 + height, 0]} scale={[1, 0.22, 1]} material={shellMat} castShadow={!xray}>
        <sphereGeometry args={[radius, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      {/* bandes de renfort */}
      {[0.25, 0.75].map((f) => (
        <mesh key={f} position={[0, y0 + height * f, 0]} material={M.steelDark}>
          <cylinderGeometry args={[radius + 0.02, radius + 0.02, 0.06, 40, 1, true]} />
        </mesh>
      ))}
      {accent && (
        <mesh position={[0, y0 + height - 0.35, 0]}>
          <cylinderGeometry args={[radius + 0.025, radius + 0.025, 0.25, 40, 1, true]} />
          <meshStandardMaterial color={accent} roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
      )}
      {/* lait intérieur (visible en vue transparente) */}
      <mesh ref={milk} material={M.milk} scale={[1, 0.001, 1]}>
        <cylinderGeometry args={[radius * 0.96, radius * 0.96, 1, 32]} />
      </mesh>
      {/* trou d'homme */}
      <group position={[radius * 0.45, y0 + height + radius * 0.18, 0]}>
        <mesh material={M.steel} castShadow>
          <cylinderGeometry args={[0.3, 0.3, 0.2, 24]} />
        </mesh>
        <mesh position={[0, 0.12, 0]} material={M.brushed}>
          <cylinderGeometry args={[0.33, 0.33, 0.05, 24]} />
        </mesh>
        <mesh position={[0, 0.17, 0]} material={M.steelDark}>
          <boxGeometry args={[0.36, 0.04, 0.05]} />
        </mesh>
      </group>
      {/* capteur de niveau radar */}
      <group position={[-radius * 0.45, y0 + height + radius * 0.16, 0.2]}>
        <mesh material={M.paintBlue}>
          <cylinderGeometry args={[0.09, 0.09, 0.16, 14]} />
        </mesh>
        <mesh position={[0, 0.13, 0]} material={M.steelDark}>
          <sphereGeometry args={[0.1, 14, 10]} />
        </mesh>
      </group>
      {/* agitateur */}
      {agitator && (
        <group position={[0, y0 + height + radius * 0.22, 0]}>
          <mesh position={[0, 0.25, 0]} material={M.paintBlue} castShadow>
            <cylinderGeometry args={[0.18, 0.18, 0.5, 16]} />
          </mesh>
          <group ref={rotor} position={[0, 0.55, 0]}>
            <mesh material={M.paintGrey}>
              <boxGeometry args={[0.3, 0.06, 0.06]} />
            </mesh>
          </group>
        </group>
      )}
      {/* indicateur de niveau à tube transparent */}
      <group position={[0, 0, radius + 0.12]}>
        <mesh position={[0, y0 + height / 2, 0]} material={M.glass}>
          <cylinderGeometry args={[0.045, 0.045, height - 0.3, 10]} />
        </mesh>
        <mesh ref={gaugeMilk} material={M.milk} scale={[1, 0.001, 1]}>
          <cylinderGeometry args={[0.03, 0.03, 1, 8]} />
        </mesh>
        {[0.15, height - 0.15].map((h) => (
          <mesh key={h} position={[0, y0 + h, -0.06]} rotation={[Math.PI / 2, 0, 0]} material={M.steel}>
            <cylinderGeometry args={[0.025, 0.025, 0.12, 8]} />
          </mesh>
        ))}
      </group>
      {/* sonde de température */}
      <mesh position={[radius * 0.7, y0 + 0.5, radius * 0.72]} rotation={[0, -Math.PI / 4, Math.PI / 2]} material={M.steel}>
        <cylinderGeometry args={[0.04, 0.04, 0.25, 10]} />
      </mesh>
      <Tag position={[0, y0 + height + radius * 0.5 + 0.6, 0]} tone={tone}>
        <b>{id}</b> {batch ?? <span>vide</span>} · {vol.toLocaleString("fr-FR")} L · {temp.toFixed(1)} °C
        {release && kind === "storage" ? <> · <span>{release}</span></> : null}
        {affected ? <> · <span>LOT AFFECTÉ</span></> : null}
      </Tag>
    </Selectable>
  );
}

// ───────────── Échangeur à plaques (bâti, cadres de connexion, pack de plaques, piquages) ─────────────
export interface HXPort {
  p: [number, number, number];
  dir: "-x" | "+x" | "+z" | "-z";
  color: string;
}
const DIRV: Record<HXPort["dir"], [number, number, number]> = { "-x": [-1, 0, 0], "+x": [1, 0, 0], "+z": [0, 0, 1], "-z": [0, 0, -1] };

function Nozzle({ port }: { port: HXPort }) {
  const d = DIRV[port.dir];
  const alongX = port.dir.endsWith("x");
  const rot: [number, number, number] = alongX ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0];
  return (
    <group>
      <mesh position={[port.p[0] - d[0] * 0.2, port.p[1], port.p[2] - d[2] * 0.2]} rotation={rot} material={M.steel}>
        <cylinderGeometry args={[0.075, 0.075, 0.4, 14]} />
      </mesh>
      <mesh position={[port.p[0] - d[0] * 0.02, port.p[1], port.p[2] - d[2] * 0.02]} rotation={rot}>
        <cylinderGeometry args={[0.13, 0.13, 0.04, 16]} />
        <meshStandardMaterial color={port.color} roughness={0.5} />
      </mesh>
    </group>
  );
}

/** Red material for equipment in alarm. */
const ALARM_MAT = new THREE.MeshStandardMaterial({ color: "#c62828", emissive: "#b42318", emissiveIntensity: 0.45, roughness: 0.55, metalness: 0.2 });

/** Pulsing red box around equipment in alarm, visible from the full-plant view. */
function AlarmHalo({ w, h, d, y }: { w: number; h: number; d: number; y: number }) {
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (mat.current) mat.current.opacity = 0.16 + 0.14 * (0.5 + 0.5 * Math.sin(clock.elapsedTime * 4));
  });
  return (
    <mesh position={[0, y, 0]} raycast={() => null}>
      <boxGeometry args={[w, h, d]} />
      <meshBasicMaterial ref={mat} color="#e53935" transparent opacity={0.2} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

export function PlateHX({
  id,
  position,
  half,
  sections,
  frames = [],
  column = false,
  ports,
  frameMat = M.paintBlue,
  plateHeight = 1.95,
  labelKeys = [],
}: {
  id: string;
  position: V3;
  half: number;
  sections: { from: number; to: number; a: string; b: string; label: string }[];
  frames?: number[];
  column?: boolean;
  ports: HXPort[];
  frameMat?: THREE.Material;
  plateHeight?: number;
  labelKeys?: string[];
}) {
  const exploded = useSim((s) => s.ui.pheExploded && (s.ui.selectedId === id || labelKeys.includes(s.ui.focus.key)));
  const showSections = useSim((s) => s.ui.selectedId === id || labelKeys.includes(s.ui.focus.key));
  // Anomalie de l'échangeur (scénario 6) : l'appareil passe au rouge
  const alarm = useSim((s) => id === "E-301" && s.sim.exchanger === "active");
  const frame = alarm ? ALARM_MAT : frameMat;
  const plates = useRef<THREE.InstancedMesh>(null);
  const channels = useRef<THREE.InstancedMesh>(null);
  const layout = useMemo(() => {
    const p: { x: number; sec: number }[] = [];
    sections.forEach((s, si) => {
      const n = Math.max(6, Math.round((s.to - s.from) / 0.1));
      for (let i = 0; i <= n; i++) p.push({ x: s.from + ((s.to - s.from) * i) / n, sec: si });
    });
    return p;
  }, [sections]);
  const yc = 0.4 + plateHeight / 2;
  const plateW = 1.0;
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    layout.forEach((p, i) => {
      m.makeTranslation(p.x, yc, 0);
      plates.current?.setMatrixAt(i, m);
      if (i < layout.length - 1 && layout[i + 1].sec === p.sec) {
        m.makeTranslation((p.x + layout[i + 1].x) / 2, yc, 0);
        channels.current?.setMatrixAt(i, m);
        col.set(i % 2 === 0 ? sections[p.sec].a : sections[p.sec].b);
        channels.current?.setColorAt(i, col);
      } else {
        m.makeScale(0, 0, 0);
        channels.current?.setMatrixAt(i, m);
        channels.current?.setColorAt(i, col.set("#000"));
      }
    });
    if (plates.current) plates.current.instanceMatrix.needsUpdate = true;
    if (channels.current) {
      channels.current.instanceMatrix.needsUpdate = true;
      if (channels.current.instanceColor) channels.current.instanceColor.needsUpdate = true;
    }
  }, [layout, sections, yc]);
  const plateMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: alarm ? "#d23b30" : "#d7dce2",
        emissive: alarm ? "#b42318" : "#000000",
        emissiveIntensity: alarm ? 0.55 : 0,
        metalness: alarm ? 0.3 : 0.85,
        roughness: alarm ? 0.5 : 0.25,
        transparent: true,
        opacity: exploded ? 0.22 : 1,
        depthWrite: !exploded,
      }),
    [exploded, alarm],
  );
  const chanMat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, opacity: exploded ? 0.9 : 0.0, toneMapped: false, depthWrite: false }), [exploded]);
  const end = column ? half + 1.3 : half;
  const H = plateHeight + 0.55;
  const top = 0.4 + plateHeight + 0.2;
  return (
    <Selectable id={id} position={position}>
      {/* plaque de tête (fixe) */}
      <mesh position={[-half, H / 2, 0]} material={frame} castShadow receiveShadow>
        <boxGeometry args={[0.3, H, 1.45]} />
      </mesh>
      {/* plaque de serrage (mobile) */}
      <mesh position={[half, H / 2 + 0.05, 0]} material={frame} castShadow>
        <boxGeometry args={[0.24, H - 0.2, 1.35]} />
      </mesh>
      {/* cadres de connexion intermédiaires */}
      {frames.map((x) => (
        <group key={x}>
          <mesh position={[x, yc, 0]} material={frame} castShadow>
            <boxGeometry args={[0.3, plateHeight + 0.3, 1.4]} />
          </mesh>
          <mesh position={[x, top + 0.04, 0]} material={M.steelDark}>
            <boxGeometry args={[0.34, 0.08, 0.3]} />
          </mesh>
        </group>
      ))}
      {column && (
        <mesh position={[end, (top + 0.3) / 2, 0]} material={frame} castShadow>
          <boxGeometry args={[0.22, top + 0.3, 0.32]} />
        </mesh>
      )}
      {/* barre porteuse (haut) et barre de guidage (bas) */}
      <mesh position={[(end - half) / 2, top + 0.15, 0]} material={M.steel} castShadow>
        <boxGeometry args={[end + half, 0.14, 0.12]} />
      </mesh>
      <mesh position={[(end - half) / 2, 0.32, 0]} material={M.steel}>
        <boxGeometry args={[end + half, 0.1, 0.1]} />
      </mesh>
      {/* tirants de serrage + écrous */}
      {[
        [0.55, 0.78],
        [0.55, -0.78],
        [top - 0.2, 0.78],
        [top - 0.2, -0.78],
      ].map(([y, z], i) => (
        <group key={i}>
          <mesh position={[0, y, z]} rotation={[0, 0, Math.PI / 2]} material={M.steelDark}>
            <cylinderGeometry args={[0.03, 0.03, half * 2 + 0.5, 8]} />
          </mesh>
          {[-half - 0.2, half + 0.17].map((x) => (
            <mesh key={x} position={[x, y, z]} rotation={[0, 0, Math.PI / 2]} material={M.steel}>
              <cylinderGeometry args={[0.06, 0.06, 0.08, 6]} />
            </mesh>
          ))}
        </group>
      ))}
      {/* pack de plaques à joints */}
      <instancedMesh ref={plates} args={[undefined, undefined, layout.length]} material={plateMat} castShadow>
        <boxGeometry args={[0.022, plateHeight, plateW]} />
      </instancedMesh>
      <instancedMesh ref={channels} args={[undefined, undefined, layout.length]} material={chanMat} raycast={() => null}>
        <boxGeometry args={[0.05, plateHeight * 0.9, plateW * 0.9]} />
      </instancedMesh>
      {/* joints (liseré sombre) */}
      {!exploded && sections.map((sct) => (
        <mesh key={sct.label} position={[(sct.from + sct.to) / 2, yc, 0]} material={M.rubber}>
          <boxGeometry args={[sct.to - sct.from, plateHeight * 0.985, plateW * 0.985]} />
        </mesh>
      ))}
      {ports.map((p, i) => (
        <Nozzle key={i} port={p} />
      ))}
      {/* pieds */}
      <mesh position={[-half, 0.03, 0]} material={M.steelDark}>
        <boxGeometry args={[0.6, 0.06, 1.6]} />
      </mesh>
      {column && (
        <mesh position={[end, 0.03, 0]} material={M.steelDark}>
          <boxGeometry args={[0.5, 0.06, 0.6]} />
        </mesh>
      )}
      {showSections &&
        sections.map((sct) => (
          <Tag key={sct.label} position={[(sct.from + sct.to) / 2, top + 0.55, 0]} tone="info" always>
            {sct.label}
          </Tag>
        ))}
      {alarm && <AlarmHalo w={2 * end + 0.8} h={H + 0.6} d={2.1} y={H / 2} />}
    </Selectable>
  );
}
