"use client";

import { POS, PIPES } from "../../_lib/layout";
import { useSim } from "../../_lib/store";
import { M, Tag } from "./core";
import { Chiller, CoolingWaterTank, Coupling, DiversionValve, Gate, HotWaterHeater, MilkScanStation, ReleaseStation, Truck } from "./equipment";
import { FlowMeter, Gauge, PlateHX, Probe, Pump, Tank, ValveBF } from "./parts";
import { FlowPipe } from "./FlowPipe";

const tx = (i: number) => POS.tanks[i][0];

function HoldingTubeFrame() {
  // Châssis support du chambreur
  return (
    <group raycast={() => null}>
      {[-11.8, -6, -1.4].map((x) => (
        <group key={x}>
          <mesh position={[x, 1.4, 3.15]} material={M.steelDark} castShadow>
            <boxGeometry args={[0.06, 2.8, 0.06]} />
          </mesh>
          <mesh position={[x, 1.4, 3.65]} material={M.steelDark} castShadow>
            <boxGeometry args={[0.06, 2.8, 0.06]} />
          </mesh>
          {[0.9, 1.3, 1.7, 2.1, 2.5].map((y) => (
            <mesh key={y} position={[x, y, 3.4]} material={M.steelDark}>
              <boxGeometry args={[0.05, 0.03, 0.56]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function HoldingTag() {
  const t = useSim((s) => s.sim.phys.holdEndTemp);
  const ht = useSim((s) => s.sim.phys.holdingTime);
  const req = useSim((s) => s.sim.rules.requiredTemp);
  const reqH = useSim((s) => s.sim.rules.requiredHold);
  const ok = t >= req && ht >= reqH;
  return (
    <Tag position={[-6, 3.25, 3.4]} tone={ht === 0 ? "default" : ok ? "ok" : "alarm"}>
      HT-301 Chambreur · {t.toFixed(1)} °C / {req} °C · {ht.toFixed(1)} s / {reqH} s
    </Tag>
  );
}

export function Plant() {
  return (
    <group>
      {PIPES.map((p) => (
        <FlowPipe key={p.id} def={p} />
      ))}

      {/* 1. Réception */}
      <Truck />
      <Coupling />
      <ValveBF id="V-101" position={[-42.2, 0.45, 6]} r={0.07} />
      <Pump id="P-101" position={POS.p101} rotY={Math.PI} />
      <FlowMeter id="FT-101" position={[-38.5, 1.6, 6]} />
      <ValveBF id="V-102" position={[-35.5, 1.6, 3.2]} axis="z" />
      <Tank id="TK-101" position={POS.tk101} radius={2} height={4.5} legH={1} />
      <ValveBF id="V-103" position={[-34.0, 0.45, -1.5]} />
      <Pump id="P-102" position={POS.p102} rotY={Math.PI} />

      {/* 2. Station MilkScan 1 + routage */}
      <MilkScanStation n={1} position={POS.station1} />
      <ValveBF id="SV-201" position={[-28.6, 1.6, -0.6]} axis="z" r={0.04} />
      <ValveBF id="V-203" position={[-22.2, 1.6, -1.5]} />
      <ValveBF id="V-204" position={[-24, 1.6, 3.5]} axis="z" />
      <Tank id="TK-205" position={POS.tk205} radius={1.5} height={3.5} legH={0.9} accent="#dc2626" />

      {/* 3. Pasteurisation */}
      <Tank id="TK-301" position={POS.tk301} radius={0.8} height={1.6} legH={0.7} />
      <ValveBF id="V-301" position={[-18.35, 0.44, -1.5]} r={0.07} />
      <Pump id="P-301" position={POS.p301} rotY={Math.PI} />
      <FlowMeter id="FT-301" position={[-15, 1.6, -1.5]} />
      <Gauge id="PI-301" position={[-13.7, 1.68, -1.5]} />
      <PlateHX
        id="E-301"
        position={POS.e301}
        half={3.0}
        column
        sections={[
          { from: -2.75, to: -0.2, a: "#f7f5ee", b: "#ff4d1a", label: "Section chauffage : lait ⇄ eau chaude" },
          { from: 0.2, to: 2.75, a: "#ffb36b", b: "#2f7bff", label: "Section refroidissement : lait ⇄ eau" },
        ]}
        ports={[
          { side: "head", y: 0.75, z: 0.4, color: "#f7f5ee" },
          { side: "head", y: 2.05, z: 0.4, color: "#ff8a2a" },
          { side: "head", y: 2.05, z: -0.4, color: "#ff4d1a" },
          { side: "head", y: 0.75, z: -0.4, color: "#ff4d1a" },
          { side: "follower", y: 2.05, z: 0.4, color: "#ff8a2a" },
          { side: "follower", y: 0.75, z: 0.4, color: "#9fdcff" },
          { side: "follower", y: 0.75, z: -0.4, color: "#2f7bff" },
          { side: "follower", y: 2.05, z: -0.4, color: "#2f7bff" },
        ]}
      />
      <Tank id="TK-310" position={POS.tk310} radius={1.1} height={2.6} legH={0.5} insulated accent="#c2410c" />
      <HotWaterHeater />
      <Probe id="TT-310" position={[-13.5, 3.3, -6.6]} tag />
      <Pump id="P-310" position={POS.p310} rotY={Math.PI / 2} color={M.paintRed} />
      <ValveBF id="TCV-310" position={[-11, 2.05, -4.5]} axis="z" r={0.06} />
      <HoldingTubeFrame />
      <HoldingTag />
      <Probe id="TT-302" position={[-11.6, 1.0, 3.4]} up={false} />
      <Probe id="TT-303" position={[-1.6, 2.6, 3.4]} tag />
      <DiversionValve />
      <ValveBF id="V-305" position={[-2.6, 1.6, -0.4]} />
      <Probe id="TT-304" position={[-1.0, 1.6, -0.4]} tag />
      <Pump id="P-320" position={POS.p320} color={M.paintGreen} />
      <CoolingWaterTank />
      <Probe id="TT-305" position={[0, 2.5, -5.6]} />

      {/* 4. Refroidissement */}
      <PlateHX
        id="E-401"
        position={POS.e401}
        half={1.6}
        sections={[{ from: -1.35, to: 1.35, a: "#9fdcff", b: "#2f7bff", label: "Lait pasteurisé ⇄ eau glacée" }]}
        ports={[
          { side: "head", y: 2.05, z: 0.4, color: "#9fdcff" },
          { side: "head", y: 0.75, z: -0.4, color: "#2f7bff" },
          { side: "follower", y: 0.75, z: 0.4, color: "#9fdcff" },
          { side: "follower", y: 2.05, z: -0.4, color: "#2f7bff" },
        ]}
        frameMat={M.paintGrey}
      />
      <Chiller />
      <Pump id="P-401" position={POS.p401} rotY={Math.PI / 2} color={M.paintGreen} />
      <Probe id="TT-402" position={[12, 2.05, -3.4]} />
      <Probe id="TT-401" position={[12.5, 1.6, -1.5]} tag />
      <ValveBF id="V-401" position={[13.6, 1.6, -1.5]} />

      {/* 5. Stockage */}
      {[0, 1, 2].map((i) => (
        <group key={i}>
          <Tank id={`T-50${i + 1}`} position={POS.tanks[i]} radius={2.2} height={6} legH={1} insulated agitator />
          <ValveBF id={`V-5${i + 1}1`} position={[tx(i), 1.6, -3.3]} axis="z" />
          <ValveBF id={`V-5${i + 1}2`} position={[tx(i), 0.55, -9.3]} axis="z" />
        </group>
      ))}

      {/* 6. Station MilkScan 2 */}
      <ValveBF id="SV-601" position={[37.0, 1.05, -9.2]} axis="z" r={0.04} />
      <MilkScanStation n={2} position={POS.station2} />

      {/* 7. Libération */}
      <ReleaseStation />
      <Gate />
    </group>
  );
}
