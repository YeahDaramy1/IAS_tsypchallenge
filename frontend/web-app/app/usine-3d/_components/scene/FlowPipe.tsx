"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { FLUID_COLORS, type PipeDef } from "../../_lib/layout";
import { useSim } from "../../_lib/store";
import { M, Selectable, cachedPipeStates, isPaused } from "./core";

const UP = new THREE.Vector3(0, 1, 0);
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpS = new THREE.Vector3();

const ringActive = new THREE.MeshStandardMaterial({ color: "#22c55e", emissive: "#22c55e", emissiveIntensity: 0.9 });
const ringIdle = new THREE.MeshStandardMaterial({ color: "#5b6470", metalness: 0.4, roughness: 0.5 });
const geoCyl = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
const geoCylClosed = new THREE.CylinderGeometry(1, 1, 1, 14);
const geoSphere = new THREE.SphereGeometry(1, 12, 10);
const geoBox = new THREE.BoxGeometry(1, 1, 1);

/** Tuyauterie transparente avec particules de flux, brides, coudes, bagues d'état et supports. */
export function FlowPipe({ def }: { def: PipeDef }) {
  const r = def.radius ?? 0.08;
  const state = useSim((s) => {
    const p = cachedPipeStates(s.sim)[def.id];
    return p && p.active ? p.fluid : "off";
  });
  const active = state !== "off";
  const color = active ? FLUID_COLORS[state] : FLUID_COLORS[def.fluid];

  const data = useMemo(() => {
    const raw = def.points.map((p) => new THREE.Vector3(...p));
    const pts = def.curve ? new THREE.CatmullRomCurve3(raw).getPoints(36) : raw;
    const segs: { a: THREE.Vector3; b: THREE.Vector3; len: number; start: number }[] = [];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const len = pts[i].distanceTo(pts[i + 1]);
      if (len < 1e-4) continue;
      segs.push({ a: pts[i], b: pts[i + 1], len, start: total });
      total += len;
    }
    const supports: THREE.Vector3[] = [];
    if (def.supports !== false && !def.curve) {
      segs.forEach((s) => {
        if (Math.abs(s.a.y - s.b.y) > 0.01 || s.a.y < 0.8) return;
        const n = Math.floor(s.len / 2.6);
        for (let k = 1; k <= n; k++) supports.push(new THREE.Vector3().lerpVectors(s.a, s.b, k / (n + 1)));
      });
    }
    return { pts, segs, total, supports };
  }, [def]);

  const segRef = useRef<THREE.InstancedMesh>(null);
  const elbowRef = useRef<THREE.InstancedMesh>(null);
  const flangeRef = useRef<THREE.InstancedMesh>(null);
  const ringRef = useRef<THREE.InstancedMesh>(null);
  const postRef = useRef<THREE.InstancedMesh>(null);
  const markerRef = useRef<THREE.InstancedMesh>(null);
  const markerCount = Math.min(140, Math.max(4, Math.round(data.total / 0.42)));
  const offset = useRef(0);

  useLayoutEffect(() => {
    if (!def.curve && segRef.current) {
      data.segs.forEach((s, i) => {
        tmpV.subVectors(s.b, s.a).normalize();
        tmpQ.setFromUnitVectors(UP, tmpV);
        tmpS.set(r, s.len, r);
        tmpM.compose(new THREE.Vector3().addVectors(s.a, s.b).multiplyScalar(0.5), tmpQ, tmpS);
        segRef.current!.setMatrixAt(i, tmpM);
        // bague d'état au milieu du tronçon
        tmpS.set(r * 1.18, Math.min(0.12, s.len * 0.3), r * 1.18);
        tmpM.compose(new THREE.Vector3().addVectors(s.a, s.b).multiplyScalar(0.5), tmpQ, tmpS);
        ringRef.current?.setMatrixAt(i, tmpM);
        // brides aux extrémités
        [0.05, s.len - 0.05].forEach((d, k) => {
          if (s.len < 0.25) return;
          const p = new THREE.Vector3().copy(s.a).addScaledVector(tmpV, d);
          tmpS.set(r * 1.65, 0.035, r * 1.65);
          tmpM.compose(p, tmpQ, tmpS);
          flangeRef.current?.setMatrixAt(i * 2 + k, tmpM);
        });
      });
      segRef.current.instanceMatrix.needsUpdate = true;
      if (ringRef.current) ringRef.current.instanceMatrix.needsUpdate = true;
      if (flangeRef.current) flangeRef.current.instanceMatrix.needsUpdate = true;
      if (elbowRef.current) {
        for (let i = 1; i < data.pts.length - 1; i++) {
          tmpM.compose(data.pts[i], tmpQ.identity(), tmpS.set(r * 1.12, r * 1.12, r * 1.12));
          elbowRef.current.setMatrixAt(i - 1, tmpM);
        }
        elbowRef.current.instanceMatrix.needsUpdate = true;
      }
    }
    if (postRef.current) {
      data.supports.forEach((p, i) => {
        const h = p.y - r - 0.02;
        tmpM.compose(new THREE.Vector3(p.x, h / 2, p.z), tmpQ.identity(), tmpS.set(0.07, h, 0.07));
        postRef.current!.setMatrixAt(i * 3, tmpM);
        tmpM.compose(new THREE.Vector3(p.x, h - 0.02, p.z), tmpQ.identity(), tmpS.set(0.34, 0.04, 0.34));
        postRef.current!.setMatrixAt(i * 3 + 1, tmpM);
        tmpM.compose(new THREE.Vector3(p.x, 0.015, p.z), tmpQ.identity(), tmpS.set(0.3, 0.03, 0.3));
        postRef.current!.setMatrixAt(i * 3 + 2, tmpM);
      });
      postRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [data, r, def.curve]);

  const tube = useMemo(() => (def.curve ? new THREE.TubeGeometry(new THREE.CatmullRomCurve3(def.points.map((p) => new THREE.Vector3(...p))), 40, r, 10) : null), [def, r]);

  useFrame((_, dt) => {
    const mk = markerRef.current;
    if (!mk) return;
    if (!active) {
      mk.visible = false;
      return;
    }
    mk.visible = true;
    if (!isPaused()) offset.current = (offset.current + dt * 1.4) % 0.42;
    const spacing = data.total / markerCount;
    let si = 0;
    for (let i = 0; i < markerCount; i++) {
      const d = (i * spacing + offset.current * (spacing / 0.42)) % data.total;
      while (si < data.segs.length - 1 && d > data.segs[si].start + data.segs[si].len) si++;
      while (si > 0 && d < data.segs[si].start) si--;
      const s = data.segs[si];
      tmpV.lerpVectors(s.a, s.b, (d - s.start) / s.len);
      tmpM.compose(tmpV, tmpQ.identity(), tmpS.set(r * 0.55, r * 0.55, r * 0.55));
      mk.setMatrixAt(i, tmpM);
    }
    mk.instanceMatrix.needsUpdate = true;
  });

  const body = (
    <group>
      {def.curve && tube ? (
        <mesh geometry={tube} material={def.hose ? M.hose : M.glass} />
      ) : (
        <>
          <instancedMesh ref={segRef} args={[geoCyl, M.glass, data.segs.length]} frustumCulled={false} />
          {data.pts.length > 2 && <instancedMesh ref={elbowRef} args={[geoSphere, M.steel, data.pts.length - 2]} castShadow frustumCulled={false} />}
          <instancedMesh ref={flangeRef} args={[geoCylClosed, M.steel, data.segs.length * 2]} castShadow frustumCulled={false} />
          <instancedMesh ref={ringRef} args={[geoCylClosed, active ? ringActive : ringIdle, data.segs.length]} frustumCulled={false} />
        </>
      )}
      {data.supports.length > 0 && <instancedMesh ref={postRef} args={[geoBox, M.paintYellow, data.supports.length * 3]} castShadow frustumCulled={false} raycast={() => null} />}
      <instancedMesh ref={markerRef} args={[geoSphere, undefined, markerCount]} frustumCulled={false} raycast={() => null}>
        <meshBasicMaterial color={color} toneMapped={false} />
      </instancedMesh>
    </group>
  );

  if (def.selectable) return <Selectable id={def.id}>{body}</Selectable>;
  return <group raycast={() => null}>{body}</group>;
}
