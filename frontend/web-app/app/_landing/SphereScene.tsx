"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { DIVE, INTRO, easeInOut, heroState, ramp } from "./heroState";

/* ───────────────────────── shaders ───────────────────────── */

// Red "contamination" fronts that travel over the shell (object space, so they ride the rotation too).
const HEAT = /* glsl */ `
  float heatAt(vec3 n, float t) {
    vec3 c1 = normalize(vec3(sin(t * 0.33), -0.45 + 0.55 * sin(t * 0.19), cos(t * 0.33)));
    vec3 c2 = normalize(vec3(cos(t * 0.26 + 2.0), 0.5 * sin(t * 0.31 + 1.0), sin(t * 0.26 + 2.0)));
    vec3 c3 = normalize(vec3(sin(t * 0.41 + 4.0), 0.7 * cos(t * 0.23), cos(t * 0.41 + 4.0)));
    float h = smoothstep(0.62, 0.92, dot(n, c1));
    h += 0.85 * smoothstep(0.80, 0.97, dot(n, c2));
    h += 0.55 * smoothstep(0.80, 0.99, dot(n, c3));
    // streaky break-up so it reads as a spreading front, not a blob
    h *= 0.7 + 0.3 * sin(dot(n, vec3(13.0, 7.0, 9.0)) + t * 1.7);
    h = smoothstep(0.15, 0.75, h);
    return clamp(h, 0.0, 1.0);
  }
`;

const pointsVertex = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform float uIntro;     // 0 → 1 : sphere appears
  uniform float uRed;       // 0 → 1 : red fronts enabled
  uniform float uDisperse;  // 0 → 1 : dive transition (points fly outward and fade)
  uniform float uFlow;      // 1 → particles stream over the surface, 0 → fixed
  attribute float aSeed;
  varying float vHeat;
  varying float vAlpha;
  ${HEAT}

  vec3 rotateAround(vec3 v, vec3 k, float a) {
    float c = cos(a), s = sin(a);
    return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
  }

  void main() {
    // Each particle orbits the centre on its own great circle, at its own speed:
    // the shell keeps its round shape but its grains swirl in crossing streams.
    float band = floor(aSeed * 5.0);
    vec3 axis = normalize(vec3(sin(band * 2.1 + 0.4), cos(band * 1.3), sin(band * 0.7 + 2.0)));
    float speed = (0.08 + fract(aSeed * 37.0) * 0.22) * (mod(band, 2.0) < 1.0 ? 1.0 : -1.0);
    vec3 q = rotateAround(position, axis, uTime * speed * uFlow);
    // drifting radial ripples so the surface never looks rigid
    float ripple = sin(dot(normalize(q), vec3(3.1, 4.3, 2.7)) * 3.0 + uTime * 1.1 + aSeed * 6.2831);
    q *= 1.0 + uFlow * (0.022 * ripple + 0.01 * sin(uTime * 0.7 + aSeed * 50.0));
    vec3 n = normalize(q);
    vHeat = heatAt(n, uTime) * uRed;
    float tw = 0.55 + 0.45 * sin(uTime * (1.4 + aSeed * 2.6) + aSeed * 40.0);
    float grow = mix(0.82, 1.0, uIntro);
    vec3 p = q * grow * (1.0 + uDisperse * (0.35 + aSeed * 1.6));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float facing = clamp((normalMatrix * n).z * 0.5 + 0.5, 0.0, 1.0);
    // staggered appearance: each point pops in at its own time
    float appear = smoothstep(aSeed * 0.7, aSeed * 0.7 + 0.3, uIntro);
    vAlpha = tw * (0.3 + 0.7 * facing) * appear * (1.0 - uDisperse);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * uPixelRatio * (0.55 + aSeed * 0.9) * (1.0 + vHeat * 0.7) / -mv.z;
  }
`;

const pointsFragment = /* glsl */ `
  uniform vec3 uColor;
  varying float vHeat;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float core = smoothstep(0.5, 0.0, d);
    vec3 col = mix(uColor, vec3(1.0, 0.22, 0.3), vHeat);
    gl_FragColor = vec4(col * (1.15 + vHeat * 1.6), core * core * vAlpha * (1.0 + vHeat * 1.2));
  }
`;

const wireVertex = /* glsl */ `
  uniform float uTime;
  uniform float uRed;
  varying float vHeat;
  varying float vFacing;
  ${HEAT}
  void main() {
    vec3 n = normalize(position);
    vHeat = heatAt(n, uTime) * uRed;
    vFacing = clamp((normalMatrix * n).z * 0.5 + 0.5, 0.0, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const wireFragment = /* glsl */ `
  uniform float uAlpha;
  uniform vec3 uColor;
  varying float vHeat;
  varying float vFacing;
  void main() {
    vec3 col = mix(uColor, vec3(1.0, 0.45, 0.55), vHeat);
    float a = uAlpha * (0.25 + 0.75 * vFacing) * (1.0 + vHeat * 1.5);
    gl_FragColor = vec4(col, a);
  }
`;

/* ───────────────────────── geometry helpers ───────────────────────── */

function lcg(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function fibonacciSphere(n: number, r: number) {
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const rnd = lcg(1234567);
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const rad = Math.sqrt(1 - y * y);
    const th = golden * i;
    const j = r * (1 + (rnd() - 0.5) * 0.06);
    pos[i * 3] = Math.cos(th) * rad * j;
    pos[i * 3 + 1] = y * j;
    pos[i * 3 + 2] = Math.sin(th) * rad * j;
    seed[i] = rnd();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  return g;
}

/** Icosphere with slightly jittered vertices; returns its edges and a share of its vertices as nodes. */
function jitteredIco(radius: number, detail: number, jitter: number, seed: number, nodeShare: number) {
  const ico = new THREE.IcosahedronGeometry(radius, detail);
  const p = ico.attributes.position;
  const v = new THREE.Vector3();
  const rnd = lcg(seed);
  const cache = new Map<string, THREE.Vector3>();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const key = `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
    let w = cache.get(key);
    if (!w) {
      w = v.clone().multiplyScalar(1 + (rnd() - 0.5) * jitter);
      cache.set(key, w);
    }
    p.setXYZ(i, w.x, w.y, w.z);
  }
  const edges = new THREE.EdgesGeometry(ico, 1);
  const verts = [...cache.values()].filter(() => rnd() < nodeShare);
  const pos = new Float32Array(verts.length * 3);
  const sd = new Float32Array(verts.length);
  verts.forEach((w, i) => {
    pos.set([w.x, w.y, w.z], i * 3);
    sd[i] = rnd();
  });
  const nodes = new THREE.BufferGeometry();
  nodes.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  nodes.setAttribute("aSeed", new THREE.BufferAttribute(sd, 1));
  return { edges, nodes };
}

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.15, "rgba(200,215,255,0.65)");
  grd.addColorStop(0.45, "rgba(90,120,255,0.18)");
  grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const pointsUniforms = (size: number, color: string) => ({
  uTime: { value: 0 },
  uSize: { value: size },
  uPixelRatio: { value: 1 },
  uIntro: { value: 0 },
  uRed: { value: 0 },
  uDisperse: { value: 0 },
  uFlow: { value: 0 },
  uColor: { value: new THREE.Color(color) },
});
const wireUniforms = (color: string) => ({
  uTime: { value: 0 },
  uRed: { value: 0 },
  uAlpha: { value: 0 },
  uColor: { value: new THREE.Color(color) },
});

/* ───────────────────────── scene ───────────────────────── */

const SPHERE_DIST = 4.6; // full sphere ≈ half the viewport height
const NET_DIST = 1.1; // camera grazing the fine shell → triangulated net fills the screen

function Scene() {
  const group = useRef<THREE.Group>(null);
  const netGroup = useRef<THREE.Group>(null);
  const dots = useRef<THREE.ShaderMaterial>(null);
  const netWire = useRef<THREE.ShaderMaterial>(null);
  const netNodes = useRef<THREE.ShaderMaterial>(null);
  const glow = useRef<THREE.Sprite>(null);
  const glowMat = useRef<THREE.SpriteMaterial>(null);

  const geo = useMemo(() => {
    const fine = jitteredIco(1.0, 4, 0.05, 7, 0.05); // fine net seen up close
    return { dots: fibonacciSphere(4600, 1), fine };
  }, []);
  const tex = useMemo(() => glowTexture(), []);
  const u = useMemo(
    () => ({
      dots: pointsUniforms(20, "#c6d2ff"),
      netWire: wireUniforms("#c3cbea"),
      netNodes: pointsUniforms(9, "#ffffff"),
    }),
    [],
  );

  useFrame((state) => {
    const now = performance.now();
    const t = state.clock.elapsedTime;
    const pr = state.gl.getPixelRatio();
    const hs = heroState;
    if (!hs.ready) {
      // first rendered frame: start the intro now so text and 3D stay in sync
      hs.ready = true;
      hs.introAt = now;
      window.dispatchEvent(new Event("landing:ready"));
    }
    const intro = hs.reduced ? 99 : (now - hs.introAt) / 1000;
    const since = hs.reduced ? 99 : (now - hs.sceneAt) / 1000;
    // dive: 0 = sphere page, 1 = net page
    const dive = hs.scene === "net" ? easeInOut(ramp(since, 0, DIVE)) : 0;

    const dist = THREE.MathUtils.lerp(SPHERE_DIST, NET_DIST, dive);
    state.camera.position.set(hs.mx * 0.18 * (1 - dive), -hs.my * 0.12 * (1 - dive), dist);
    state.camera.lookAt(0, 0, 0);

    if (group.current) {
      group.current.rotation.y = t * 0.09;
      group.current.rotation.x = 0.28 + hs.my * 0.12;
      group.current.rotation.z = hs.mx * 0.05;
    }
    if (netGroup.current) netGroup.current.rotation.y = t * 0.025;

    const introK = ramp(intro, INTRO.points[0], INTRO.points[1]);
    const wireK = ramp(intro, INTRO.wire[0], INTRO.wire[1]);
    const redK = ramp(intro, INTRO.red[0], INTRO.red[1]);
    const sphereVis = 1 - ramp(dive, 0.08, 0.6);
    const disperse = ramp(dive, 0.05, 0.85);

    const d = dots.current;
    if (d) {
      d.uniforms.uTime.value = t;
      d.uniforms.uPixelRatio.value = pr;
      d.uniforms.uIntro.value = introK;
      d.uniforms.uRed.value = redK;
      d.uniforms.uDisperse.value = disperse;
      d.uniforms.uFlow.value = 1;
    }
    // Core light: blooms once after the shell has formed, then breathes softly.
    if (glow.current && glowMat.current) {
      const flash = Math.exp(-Math.pow((intro - INTRO.wire[0] - 0.55) / 0.35, 2));
      const pulse = 0.4 + 0.12 * Math.sin(t * 2.2);
      glowMat.current.opacity = (pulse * wireK + flash * 0.9) * sphereVis;
      const s = 1.1 + flash * 1.4 + 0.08 * Math.sin(t * 2.2);
      glow.current.scale.set(s, s, 1);
    }
    const netK = ramp(dive, 0.45, 1);
    const nw = netWire.current;
    if (nw) {
      nw.uniforms.uTime.value = t;
      nw.uniforms.uAlpha.value = 0.95 * netK;
    }
    const nn = netNodes.current;
    if (nn) {
      nn.uniforms.uTime.value = t;
      nn.uniforms.uPixelRatio.value = pr;
      nn.uniforms.uIntro.value = netK;
    }
  });

  return (
    <>
      <group ref={group}>
        <points geometry={geo.dots}>
          <shaderMaterial ref={dots} vertexShader={pointsVertex} fragmentShader={pointsFragment} uniforms={u.dots} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </points>
        <sprite ref={glow}>
          <spriteMaterial ref={glowMat} map={tex} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0} />
        </sprite>
      </group>
      <group ref={netGroup}>
        <lineSegments geometry={geo.fine.edges}>
          <shaderMaterial ref={netWire} vertexShader={wireVertex} fragmentShader={wireFragment} uniforms={u.netWire} transparent depthWrite={false} />
        </lineSegments>
        <points geometry={geo.fine.nodes}>
          <shaderMaterial ref={netNodes} vertexShader={pointsVertex} fragmentShader={pointsFragment} uniforms={u.netNodes} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </points>
      </group>
    </>
  );
}

export default function SphereScene() {
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ fov: 50, near: 0.01, far: 50, position: [0, 0, SPHERE_DIST] }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      style={{ position: "absolute", inset: 0 }}
    >
      <Scene />
    </Canvas>
  );
}
