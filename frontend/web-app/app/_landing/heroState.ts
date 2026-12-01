/**
 * Mutable state shared by the DOM overlay (Hero) and the WebGL scene, read every frame
 * without React re-renders.
 *  - scene     : which "page" of the hero is shown
 *  - sceneAt   : performance.now() when the scene last changed (drives the transition)
 *  - introAt   : performance.now() when the sphere intro (re)started
 */
export type HeroScene = "sphere" | "net";

export const heroState = {
  scene: "sphere" as HeroScene,
  sceneAt: 0,
  introAt: 0,
  reduced: false,
  ready: false,
  mx: 0,
  my: 0,
};

/** Timeline of the sphere intro, in seconds after `introAt`. */
export const INTRO = {
  points: [0, 0.7],
  title: [0.25, 1.4],
  subtitle: [0.8, 1.4],
  wire: [1.1, 2.4],
  red: [1.6, 3.6],
  alert: 1.8,
} as const;

/** Sphere → net transition duration (s). */
export const DIVE = 1.05;

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const ramp = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
