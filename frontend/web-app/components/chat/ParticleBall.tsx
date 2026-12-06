"use client";

import { useEffect, useRef } from "react";

/**
 * The landing page's particle sphere (app/_landing/SphereScene.tsx), drawn on a 2D canvas so it costs no extra
 * WebGL context or three.js on dashboard pages. Same recipe: points on a Fibonacci sphere, each orbiting on its
 * own great circle at its own speed, drifting radial ripples, twinkling, brighter on the side that faces us,
 * red "contamination" fronts crossing the shell, a breathing light at the core. Drawn in milk-carton blue on a
 * milk-white disc (normal blending: additive light disappears on a light page).
 */
type Props = {
  /** 0 = idle · 1 = the assistant is working (the shell swirls faster and glows) */
  energy?: number;
  /** extra speed while hovered or focused */
  hover?: boolean;
  className?: string;
};

const N = 520;
const DIST = 4.6; // camera distance, as in the landing scene
const TILT = 0.28; // group rotation.x of the landing scene

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function lcg(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Static data of every particle: position on the shell, seed, orbit axis and speed. */
function buildShell() {
  const pos = new Float32Array(N * 3);
  const seed = new Float32Array(N);
  const axis = new Float32Array(N * 3);
  const speed = new Float32Array(N);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const rnd = lcg(1234567);
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2;
    const rad = Math.sqrt(1 - y * y);
    const th = golden * i;
    const j = 1 + (rnd() - 0.5) * 0.06;
    pos[i * 3] = Math.cos(th) * rad * j;
    pos[i * 3 + 1] = y * j;
    pos[i * 3 + 2] = Math.sin(th) * rad * j;
    const s = rnd();
    seed[i] = s;
    const band = Math.floor(s * 5);
    const ax = Math.sin(band * 2.1 + 0.4), ay = Math.cos(band * 1.3), az = Math.sin(band * 0.7 + 2.0);
    const l = Math.hypot(ax, ay, az);
    axis.set([ax / l, ay / l, az / l], i * 3);
    speed[i] = (0.08 + ((s * 37) % 1) * 0.22) * (band % 2 < 1 ? 1 : -1);
  }
  return { pos, seed, axis, speed };
}

function sprite(r: number, g: number, b: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const x = c.getContext("2d")!;
  const grd = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grd.addColorStop(0.3, `rgba(${r},${g},${b},0.5)`);
  grd.addColorStop(0.65, `rgba(${r},${g},${b},0.12)`);
  grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grd;
  x.fillRect(0, 0, 32, 32);
  return c;
}

const norm = (x: number, y: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};

export function ParticleBall({ energy = 0, hover = false, className }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ energy, hover });
  useEffect(() => {
    live.current = { energy, hover }; // read every frame by the drawing loop, without restarting it
  }, [energy, hover]);

  useEffect(() => {
    const el = host.current;
    const cv = canvas.current;
    const ctx = cv?.getContext("2d");
    if (!el || !cv || !ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const shell = buildShell();
    const blue = sprite(47, 95, 179); // milk-carton blue droplets on a milk-white disc
    const red = sprite(196, 55, 61);
    const core = sprite(214, 226, 246);
    let size = 0;
    let dpr = 1;
    const fit = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      size = el.clientWidth;
      cv.width = Math.round(size * dpr);
      cv.height = Math.round(size * dpr);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);

    let raf = 0;
    let last = performance.now();
    const born = last;
    let t = 0; // animation time, sped up smoothly by energy / hover
    let drive = 0; // smoothed 0..1+ speed boost

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const target = live.current.energy + (live.current.hover ? 0.45 : 0);
      drive += (target - drive) * Math.min(1, dt * 4);
      t += dt * (1 + drive * 1.6);
      const intro = reduced ? 99 : (now - born) / 1000 / 1.3; // points pop in one after another

      const W = cv.width;
      const c = W / 2;
      const R = c * 0.7;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, W);

      // a drop of milk: white disc with a soft cream edge, so the ball reads over the page
      ctx.globalCompositeOperation = "source-over";
      const back = ctx.createRadialGradient(c, c, 0, c, c, c);
      back.addColorStop(0, "rgba(255,255,255,0.98)");
      back.addColorStop(0.74, "rgba(255,253,248,0.94)");
      back.addColorStop(0.86, "rgba(243,237,225,0.55)");
      back.addColorStop(1, "rgba(243,237,225,0)");
      ctx.fillStyle = back;
      ctx.fillRect(0, 0, W, W);

      // core light breathing
      const pulse = 0.34 + 0.1 * Math.sin(t * 2.2) + drive * 0.25;
      ctx.globalAlpha = Math.min(pulse, 0.9);
      const gs = R * 1.15;
      ctx.drawImage(core, c - gs, c - gs, gs * 2, gs * 2);

      // red fronts: three travelling caps (same formula as the landing shader)
      const c1 = norm(Math.sin(t * 0.33), -0.45 + 0.55 * Math.sin(t * 0.19), Math.cos(t * 0.33));
      const c2 = norm(Math.cos(t * 0.26 + 2), 0.5 * Math.sin(t * 0.31 + 1), Math.sin(t * 0.26 + 2));
      const c3 = norm(Math.sin(t * 0.41 + 4), 0.7 * Math.cos(t * 0.23), Math.cos(t * 0.41 + 4));
      const ry = t * 0.09, cy = Math.cos(ry), sy = Math.sin(ry);
      const cx = Math.cos(TILT), sx = Math.sin(TILT);
      const { pos, seed, axis, speed } = shell;
      const px = R / 44; // point sizes are tuned for a 44 px radius

      for (let i = 0; i < N; i++) {
        const s = seed[i];
        const appear = smooth(s * 0.7, s * 0.7 + 0.3, intro);
        if (appear <= 0) continue;
        const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
        const kx = axis[i * 3], ky = axis[i * 3 + 1], kz = axis[i * 3 + 2];
        // orbit on this particle's own great circle (Rodrigues)
        const a = t * speed[i];
        const ca = Math.cos(a), sa = Math.sin(a), kd = (kx * x + ky * y + kz * z) * (1 - ca);
        let qx = x * ca + (ky * z - kz * y) * sa + kx * kd;
        let qy = y * ca + (kz * x - kx * z) * sa + ky * kd;
        let qz = z * ca + (kx * y - ky * x) * sa + kz * kd;
        // drifting ripples
        const [nx0, ny0, nz0] = norm(qx, qy, qz);
        const ripple = Math.sin((nx0 * 3.1 + ny0 * 4.3 + nz0 * 2.7) * 3 + t * 1.1 + s * 6.2831);
        const k = 1 + 0.022 * ripple + 0.01 * Math.sin(t * 0.7 + s * 50);
        qx *= k; qy *= k; qz *= k;
        const [nx, ny, nz] = norm(qx, qy, qz);

        // heat (red front) at this point of the shell
        let h = smooth(0.62, 0.92, nx * c1[0] + ny * c1[1] + nz * c1[2]);
        h += 0.85 * smooth(0.8, 0.97, nx * c2[0] + ny * c2[1] + nz * c2[2]);
        h += 0.55 * smooth(0.8, 0.99, nx * c3[0] + ny * c3[1] + nz * c3[2]);
        h *= 0.7 + 0.3 * Math.sin(nx * 13 + ny * 7 + nz * 9 + t * 1.7);
        h = clamp01(smooth(0.15, 0.75, h));

        // group rotation (Y then X), then perspective
        const rx = qx * cy + qz * sy, rz0 = -qx * sy + qz * cy;
        const ry2 = qy * cx - rz0 * sx, rz = qy * sx + rz0 * cx;
        const f = DIST / (DIST - rz);
        const sxp = c + rx * f * R, syp = c - ry2 * f * R;

        // facing side is brighter; twinkle
        const nzv = (-nx * sy + nz * cy) * cx + ny * sx; // rotated normal z
        const facing = clamp01(nzv * 0.5 + 0.5);
        const tw = 0.55 + 0.45 * Math.sin(t * (1.4 + s * 2.6) + s * 40);
        const alpha = tw * (0.3 + 0.7 * facing) * appear;
        const rad = (0.85 + s * 1.15) * (1 + h * 0.7) * f * px * 1.5;

        ctx.globalAlpha = Math.min(alpha * (1 - h * 0.85) * 1.25, 1);
        ctx.drawImage(blue, sxp - rad, syp - rad, rad * 2, rad * 2);
        if (h > 0.05) {
          ctx.globalAlpha = Math.min(alpha * h * 2.2, 1);
          ctx.drawImage(red, sxp - rad, syp - rad, rad * 2, rad * 2);
        }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      if (!reduced) raf = requestAnimationFrame(frame);
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduced) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    if (reduced) {
      t = 6; // a still, fully formed frame
      frame(performance.now());
    } else {
      raf = requestAnimationFrame(frame);
    }
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
      ro.disconnect();
    };
  }, []);

  return (
    <div ref={host} className={className} aria-hidden="true">
      <canvas ref={canvas} className="block size-full" />
    </div>
  );
}

export default ParticleBall;
