"use client";

import { CameraControls, Environment, Lightformer } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useRef, type ComponentRef } from "react";
import * as THREE from "three";
import { CAMERA_PRESETS } from "../../_lib/catalog";
import { useSim } from "../../_lib/store";
import { LabelProjector, SelectionHighlight, registry } from "./core";
import { Building } from "./equipment";
import { Plant } from "./Plant";

function CameraRig() {
  const ref = useRef<ComponentRef<typeof CameraControls>>(null);
  const focus = useSim((s) => s.ui.focus);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.setBoundary(new THREE.Box3(new THREE.Vector3(-70, 0, -16), new THREE.Vector3(58, 14, 16)));
    const floor = scene.getObjectByName("floor");
    if (floor) c.colliderMeshes = [floor];
  }, [scene]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (focus.kind === "preset") {
      const p = CAMERA_PRESETS.find((x) => x.key === focus.key) ?? CAMERA_PRESETS[0];
      void c.setLookAt(...p.position, ...p.target, true);
      return;
    }
    const o = registry.get(focus.key);
    if (!o) return;
    const box = new THREE.Box3().setFromObject(o);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    const dist = THREE.MathUtils.clamp(size * 2.0, 2.6, 34);
    const dir = new THREE.Vector3(0.35, 0.5, 1).normalize();
    void c.setLookAt(center.x + dir.x * dist, Math.max(0.8, center.y + dir.y * dist), center.z + dir.z * dist, center.x, center.y, center.z, true);
  }, [focus]);
  return <CameraControls ref={ref} makeDefault minDistance={1.2} maxDistance={130} maxPolarAngle={Math.PI / 2.08} smoothTime={0.55} dollySpeed={0.6} />;
}

export default function Scene() {
  const start = CAMERA_PRESETS[0];
  return (
    <Canvas
      shadows="percentage" // PCF: three r18x removed PCFSoft (the R3F default) and warned
      dpr={[1, 1.75]}
      camera={{ position: start.position, fov: 38, near: 0.1, far: 600 }}
      gl={{ antialias: true, preserveDrawingBuffer: false }}
      onPointerMissed={() => (document.body.style.cursor = "auto")}
    >
      <color attach="background" args={["#141a22"]} />
      <fog attach="fog" args={["#141a22", 90, 220]} />
      <hemisphereLight args={["#dbe7f5", "#30353c", 0.65]} />
      <ambientLight intensity={0.18} />
      <directionalLight
        position={[25, 45, 28]}
        intensity={2.1}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-75}
        shadow-camera-right={70}
        shadow-camera-top={30}
        shadow-camera-bottom={-30}
        shadow-camera-near={1}
        shadow-camera-far={140}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />
      <directionalLight position={[-30, 20, -20]} intensity={0.45} />
      <Environment resolution={128} frames={1}>
        <Lightformer intensity={2.2} position={[0, 8, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[40, 6, 1]} />
        <Lightformer intensity={1.2} position={[0, 3, 12]} scale={[30, 3, 1]} />
        <Lightformer intensity={0.8} position={[-12, 3, -10]} rotation={[0, Math.PI / 3, 0]} scale={[20, 4, 1]} color="#bcd4ff" />
      </Environment>
      <Building />
      <Plant />
      <SelectionHighlight />
      <LabelProjector />
      <CameraRig />
    </Canvas>
  );
}
