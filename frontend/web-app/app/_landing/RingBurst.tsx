"use client";

import { useEffect, useRef } from "react";

/**
 * Glowing, wobbling closed loop that bursts out of the sphere and expands past the screen
 * edges when the visitor dives to the next page. Replays each time `trigger` changes.
 */
export default function RingBurst({ trigger, duration = 1100 }: { trigger: number; duration?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!trigger) return;
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const start = performance.now();
    const seed = trigger * 1.37;
    let raf = 0;

    const frame = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr)) cv.width = Math.round(w * dpr);
      if (cv.height !== Math.round(h * dpr)) cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const k = Math.min(1, (performance.now() - start) / duration);
      const grow = Math.pow(k, 1.35);
      const base = Math.min(w, h) * 0.1 + grow * Math.hypot(w, h) * 0.62;
      const alpha = Math.min(1, k / 0.12) * (1 - Math.max(0, (k - 0.55) / 0.45));
      const time = k * 6;

      ctx.beginPath();
      const N = 260;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        // layered harmonics → irregular, "electric" outline that keeps morphing
        const wob =
          0.16 * Math.sin(3 * a + seed + time * 0.9) +
          0.09 * Math.sin(5 * a - seed * 0.7 + time * 1.4) +
          0.05 * Math.sin(9 * a + seed * 1.9 - time * 2.1) +
          0.025 * Math.sin(17 * a + time * 3.3);
        const r = base * (1 + wob);
        const x = w / 2 + Math.cos(a) * r;
        const y = h * 0.46 + Math.sin(a) * r * 0.92;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.lineJoin = "round";
      ctx.globalAlpha = alpha;
      ctx.shadowColor = "rgba(120,150,255,1)";
      ctx.shadowBlur = 38;
      ctx.strokeStyle = "rgba(150,175,255,0.9)";
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.shadowBlur = 14;
      ctx.strokeStyle = "rgba(225,232,255,1)";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.globalAlpha = 1;

      if (k < 1) raf = requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [trigger, duration]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />;
}
