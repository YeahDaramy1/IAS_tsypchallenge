"use client";

import { POS, PIPES } from "../../_lib/layout";
import { useSim } from "../../_lib/store";
import { M, Tag } from "./core";
import { Chiller, ControlPanel, Coupling, DiversionValve, Gate, MilkScanStation, PasteurizerSkid, ReleaseStation, SteamTrap, Truck } from "./equipment";
import { FlowMeter, Gauge, PlateHX, Probe, Pump, Tank, ValveBF } from "./parts";
import { FlowPipe } from "./FlowPipe";

const tx = (i: number) => POS.tanks[i][0];

function HoldingTubeFrame() {
  // Châssis support du chambreur (pente montante)
  return (
    <group raycast={() => null}>
      {[-10.2, -7.3, -4.4, -1.2].map((x) => (
        <group key={x}>
          {[3.15, 3.65].map((z) => (
            <mesh key={z} position={[x, 1.25, z]} material={M.steelDark} castShadow>
              <boxGeometry args={[0.06, 2.5, 0.06]} />
            </mesh>
          ))}
          {[0.95, 1.35, 1.75, 2.15].map((y, i) => (
            <mesh key={y} position={[x, y + ((x + 10.2) / 8.6) * 0.08 * (i % 2 === 0 ? -1 : 1) + 0.04, 3.4]} material={M.steelDark}>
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
    <Tag position={[-5.7, 2.9, 3.4]} tone={ht === 0 ? "default" : ok ? "ok" : "alarm"}>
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

      {/* 3. Pasteurisation — skid HTST */}
      <PasteurizerSkid />
      <Tank id="TK-301" position={POS.tk301} radius={0.8} height={1.6} legH={0.7} />
      <ValveBF id="V-301" position={[-18.35, 0.44, -1.5]} r={0.07} />
      <Pump id="P-301" position={POS.p301} rotY={Math.PI} />
      <FlowMeter id="FT-301" position={[-15.5, 1.6, -1.5]} />
      <ValveBF id="FCV-301" position={[-14.3, 1.6, -1.5]} control />
      <Gauge id="PI-301" position={[-13.4, 1.68, -1.5]} />
      <PlateHX
        id="E-301"
        position={POS.e301}
        half={5.0}
        frames={[-0.2, 2.2]}
        column
        labelKeys={["echangeur", "pasteurisateur"]}
        sections={[
          { from: -4.75, to: -0.45, a: "#f7f5ee", b: "#ffc266", label: "RÉGÉNÉRATION : lait cru ⇄ lait pasteurisé" },
          { from: 0.05, to: 1.95, a: "#ffd59a", b: "#ff4d1a", label: "CHAUFFAGE : lait ⇄ eau chaude" },
          { from: 2.45, to: 4.75, a: "#ffc266", b: "#2f7bff", label: "REFROIDISSEMENT : lait ⇄ eau glacée" },
        ]}
        ports={[
          { p: [-5.55, 0.75, 0.4], dir: "-x", color: "#f7f5ee" },
          { p: [-5.55, 2.05, -0.4], dir: "-x", color: "#ffc266" },
          { p: [-0.2, 0.75, 0.95], dir: "+z", color: "#ff8a2a" },
          { p: [-0.2, 2.05, -0.95], dir: "-z", color: "#ff4d1a" },
          { p: [2.2, 2.05, 0.95], dir: "+z", color: "#ff8a2a" },
          { p: [2.2, 0.75, 0.95], dir: "+z", color: "#9fdcff" },
          { p: [2.2, 0.75, -0.95], dir: "-z", color: "#ff4d1a" },
          { p: [5.52, 2.05, 0.4], dir: "+x", color: "#ffc266" },
          { p: [5.52, 0.75, -0.4], dir: "+x", color: "#2f7bff" },
          { p: [5.52, 2.05, -0.4], dir: "+x", color: "#2f7bff" },
        ]}
      />
      <Probe id="TT-306" position={[-6.7, 2.45, -1.9]} tag />
      <Probe id="TT-304" position={[-6.5, 3.1, -2.3]} tag />
      <ControlPanel />
      {/* Groupe eau chaude (vapeur → eau chaude) */}
      <PlateHX
        id="E-310"
        position={POS.e310}
        half={0.6}
        plateHeight={1.95}
        frameMat={M.paintRed}
        sections={[{ from: -0.4, to: 0.4, a: "#d9dee4", b: "#ff4d1a", label: "Vapeur ⇄ eau chaude" }]}
        ports={[
          { p: [1.12, 0.75, 0.4], dir: "+x", color: "#ff4d1a" },
          { p: [1.12, 2.05, 0.4], dir: "+x", color: "#ff4d1a" },
          { p: [-1.15, 2.05, -0.4], dir: "-x", color: "#d9dee4" },
          { p: [-1.15, 0.75, -0.4], dir: "-x", color: "#64748b" },
        ]}
      />
      <Tank id="TK-310" position={POS.tk310} radius={0.45} height={1.2} legH={0.5} insulated accent="#c2410c" />
      <Pump id="P-310" position={POS.p310} color={M.paintRed} />
      <ValveBF id="TCV-310" position={[-13.2, 4.2, -9.5]} axis="z" r={0.06} control />
      <SteamTrap />
      <Probe id="TT-310" position={[-7.2, 2.6, -3.6]} tag />
      <HoldingTubeFrame />
      <HoldingTag />
      <Probe id="TT-302" position={[-1.4, 1.0, 2.3]} up={false} />
      <Probe id="TT-303" position={[-1.15, 2.28, 3.4]} tag />
      <DiversionValve />
      <ValveBF id="V-305" position={[-2.8, 1.6, -0.4]} />
      <Probe id="TT-305" position={[-1.8, 1.6, -0.4]} tag />

      {/* 4. Refroidissement — eau glacée + tank tampon */}
      <Chiller />
      <Pump id="P-401" position={POS.p401} rotY={Math.PI / 2} color={M.paintGreen} />
      <Probe id="TT-402" position={[6, 1.25, -4.65]} />
      <Tank id="TK-401" position={POS.tk401} radius={1.6} height={3.4} legH={0.9} insulated />
      <ValveBF id="V-401" position={[10.4, 0.45, -2.5]} r={0.07} />
      <Pump id="P-402" position={POS.p402} rotY={Math.PI} />
      <Probe id="TT-401" position={[12.6, 1.6, -2.5]} tag />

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
