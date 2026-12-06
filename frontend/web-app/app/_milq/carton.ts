import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Stage } from "./content";
import { subscribeLang, translateCanvas } from "@/lib/i18n/core";

const INK = "#1E2A3A";
const PAPER = "#f6f8fb";
const RAINBOW = ["#FD855C", "#5B93BA", "#E0607A", "#F4B6CF", "#82C4EC", "#F6D867"];

/** Front label of the carton for one stage, drawn in a canvas (512 × 1244 matches the 14 × 34 face). */
function drawLabel(stage: Stage, fonts: { brand: string; ui: string }) {
  const W = 512, H = 1244;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = translateCanvas(c.getContext("2d")!);
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H);

  // doodles
  const dots: [number, number, number][] = [[60, 520, 10], [452, 560, 8], [84, 1010, 12], [440, 980, 9], [250, 470, 6], [400, 1100, 7]];
  dots.forEach(([x, y, r], i) => { g.fillStyle = RAINBOW[i % RAINBOW.length]; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); });

  g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "alphabetic";
  g.font = `800 200px ${fonts.brand}`;
  g.fillText("MilQ", W / 2, 300);

  // stage band
  g.fillStyle = stage.deep; g.fillRect(0, 350, W, 96);
  g.fillStyle = "#ffffff"; g.font = `500 46px ${fonts.ui}`;
  g.fillText(stage.short, W / 2, 414);

  // cloud with a milk drop
  g.fillStyle = stage.cloud;
  ([[256, 760, 150], [150, 800, 100], [362, 800, 100], [200, 690, 90], [320, 690, 95]] as const).forEach(([x, y, r]) => {
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  });
  g.fillStyle = "#ffffff"; g.beginPath();
  g.moveTo(256, 620); g.bezierCurveTo(256, 620, 186, 720, 186, 780); g.arc(256, 780, 70, Math.PI, 0, true);
  g.bezierCurveTo(326, 720, 256, 620, 256, 620); g.fill();

  g.fillStyle = INK; g.font = `800 64px ${fonts.brand}`;
  g.fillText("LAIT ENTIER", W / 2, 1090);
  g.font = `400 34px ${fonts.ui}`;
  g.fillText("1 L", W / 2, 1150);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function drawSide(stage: Stage, fonts: { brand: string; ui: string }) {
  const W = 256, H = 620;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = translateCanvas(c.getContext("2d")!);
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
  g.fillStyle = stage.hero; g.fillRect(0, H * 0.358, W, H * 0.079);
  g.fillStyle = INK; g.textAlign = "center";
  g.font = `700 30px ${fonts.brand}`; g.fillText("LAIT CONTRÔLÉ", W / 2, H * 0.41 - 2);
  g.font = `400 20px ${fonts.ui}`; g.fillText("Bien agiter · 1 L", W / 2, 560);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function strawTexture() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 512;
  const g = translateCanvas(c.getContext("2d")!);
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 64, 512);
  g.strokeStyle = "#5B93BA"; g.lineWidth = 18;
  for (let y = -64; y < 576; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(64, y + 40); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 3);
  return t;
}

export type CartonScene = ReturnType<typeof createCartonScene>;

/** Gable-top milk carton (built in code), its camera rig and a render() to call every frame. */
export function createCartonScene(canvas: HTMLCanvasElement, size: number, wide: boolean, stages: Stage[], fonts: { brand: string; ui: string }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(size, size);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 1, 200);
  camera.position.z = wide ? 84 : 70;
  if (!wide) camera.position.y = 0.6;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.add(new THREE.AmbientLight(0xffffff, 0.45));
  const dir = new THREE.DirectionalLight(0xffffff, 0.6);
  dir.position.set(-30, 40, 60);
  scene.add(dir);

  const group = new THREE.Group();
  const groupMouse = new THREE.Group();
  const carton = new THREE.Group();
  scene.add(group); group.add(groupMouse); groupMouse.add(carton);

  const BW = 14, BH = 34, RH = 6.4;
  const yb = -21 + BH; // 13
  const yt = yb + RH; // 19.4
  const paper = () => new THREE.MeshStandardMaterial({ color: 0xf6f8fb, roughness: 0.62, metalness: 0, envMapIntensity: 0.9 });

  let labels = stages.map((s) => drawLabel(s, fonts));
  let sides = stages.map((s) => drawSide(s, fonts));
  let current = 0;
  const sideMat = new THREE.MeshStandardMaterial({ map: sides[0], roughness: 0.62, metalness: 0, envMapIntensity: 0.9, toneMapped: false });
  // labels skip the filmic tone mapping so the print colours stay saturated
  const frontMat = new THREE.MeshStandardMaterial({ map: labels[0], roughness: 0.62, metalness: 0, envMapIntensity: 0.9, toneMapped: false });
  const white = paper();
  const body = new THREE.Mesh(new THREE.BoxGeometry(BW, BH, BW), [sideMat, sideMat, white, white, frontMat, frontMat]);
  body.position.y = -4;
  carton.add(body);

  // gable roof
  const h = BW / 2;
  const v = (x: number, y: number, z: number) => [x, y, z];
  const tri = (...p: number[][]) => p.flat();
  const pos = [
    ...tri(v(-h, yb, h), v(h, yb, h), v(h, yt, 0)), ...tri(v(-h, yb, h), v(h, yt, 0), v(-h, yt, 0)),
    ...tri(v(h, yb, -h), v(-h, yb, -h), v(-h, yt, 0)), ...tri(v(h, yb, -h), v(-h, yt, 0), v(h, yt, 0)),
    ...tri(v(h, yb, h), v(h, yb, -h), v(h, yt, 0)),
    ...tri(v(-h, yb, -h), v(-h, yb, h), v(-h, yt, 0)),
  ];
  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  roofGeo.computeVertexNormals();
  carton.add(new THREE.Mesh(roofGeo, white));
  const fin = new THREE.Mesh(new THREE.BoxGeometry(14.2, 2.2, 0.7), white);
  fin.position.y = yt + 1;
  carton.add(fin);

  // cap + straw on the front slope
  const normal = new THREE.Vector3(0, 7, 6.4).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
  const at = new THREE.Vector3(0, yb + RH * 0.45, 3.85);

  const capPivot = new THREE.Group();
  capPivot.position.copy(at); capPivot.quaternion.copy(quat);
  carton.add(capPivot);
  const capMat = new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.45, transparent: true });
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.6, 2.4, 40), capMat);
  cap.position.y = 1.2;
  capPivot.add(cap);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 0.5, 40), white);
  ring.position.y = 0.2;
  capPivot.add(ring);

  const strawPivot = new THREE.Group();
  strawPivot.position.copy(at); strawPivot.quaternion.copy(quat);
  carton.add(strawPivot);
  const strawTilt = new THREE.Group();
  strawTilt.rotation.z = -0.32;
  strawPivot.add(strawTilt);
  const straw = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.62, 18, 24),
    new THREE.MeshStandardMaterial({ map: strawTexture(), roughness: 0.5 }),
  );
  straw.position.y = 6;
  strawTilt.add(straw);
  strawTilt.visible = false;

  const open = { p: 0 };
  const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

  // Langue changée : les étiquettes imprimées sont redessinées
  const unsubscribeLang = subscribeLang(() => {
    [...labels, ...sides].forEach((x) => x.dispose());
    labels = stages.map((s) => drawLabel(s, fonts));
    sides = stages.map((s) => drawSide(s, fonts));
    setStage(current);
  });

  function setStage(i: number) {
    current = i;
    frontMat.map = labels[i];
    sideMat.map = sides[i];
  }

  function render() {
    const p = open.p;
    cap.position.y = 1.2 + 9 * p;
    cap.rotation.y = 1.2 * Math.PI * p;
    capMat.opacity = clamp01(1 - 1.6 * p);
    cap.visible = capMat.opacity >= 0.01;
    strawTilt.visible = p > 0.02;
    strawTilt.scale.y = Math.max(0.001, p);
    renderer.render(scene, camera);
  }

  /** Screen position (viewport px) of the spout tip, for the bubbles. */
  function spoutOnScreen() {
    carton.updateMatrixWorld(true);
    const p = capPivot.localToWorld(new THREE.Vector3(0, 4, 0)).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
  }

  function dispose() {
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    unsubscribeLang();
    [...labels, ...sides].forEach((t) => t.dispose());
    [sideMat, frontMat, white, capMat].forEach((m) => m.dispose());
    env.dispose(); pmrem.dispose(); renderer.dispose();
  }

  return { renderer, camera, group, groupMouse, carton, open, setStage, render, spoutOnScreen, dispose };
}
