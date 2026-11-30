import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { getState, actions } from '../store';
import { HIGH } from '../engine/logic';
import { BOX, LIMIT_TRIP } from '../sim/engine';
import { Comp } from '../model/types';
import { M, LAMP, lensMaterial, boxMat } from './materials';
import { RobotView, PalletView, FenceView, CobotView, TableView } from './robotViews';

const sim = () => getState().runner?.sim ?? null;
const alpha = () => getState().runner?.alpha ?? 1;
const on = (c: string, p: string) => sim()?.isOn(c, p) ?? false;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Shared bits ------------------------------------------------------------------------------ */
function Post({ h, r = 0.022 }: { h: number; r?: number }) {
  return (
    <group>
      <mesh position={[0, 0.01, 0]} material={M.steel} castShadow receiveShadow>
        <cylinderGeometry args={[0.09, 0.1, 0.02, 24]} />
      </mesh>
      <mesh position={[0, h / 2, 0]} material={M.alu} castShadow>
        <cylinderGeometry args={[r, r, h, 16]} />
      </mesh>
    </group>
  );
}

function Lens({ color, active, r = 0.05, pos }: { color: string; active: () => boolean; r?: number; pos: [number, number, number] }) {
  const mat = useMemo(() => lensMaterial(color), [color]);
  const light = useRef<THREE.PointLight>(null);
  useFrame(() => {
    const a = active();
    mat.emissiveIntensity = a ? 2.4 : 0.02;
    mat.opacity = a ? 1 : 0.75;
    if (light.current) light.current.intensity = a ? 1.2 : 0;
  });
  return (
    <group position={pos}>
      <mesh material={mat}><sphereGeometry args={[r, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      <pointLight ref={light} color={color} distance={1.2} intensity={0} position={[0, 0.05, 0.05]} />
    </group>
  );
}

/** CLP: RAL 7035 cabinet on a stand with HMI and I/O LEDs ---------------------------------- */
export function PlcView() {
  const leds = useRef<THREE.Group>(null);
  const mats = useMemo(() => Array.from({ length: 16 }, (_, i) => new THREE.MeshStandardMaterial({ color: i < 8 ? '#14532d' : '#7c2d12', emissive: i < 8 ? '#22c55e' : '#f97316', emissiveIntensity: 0 })), []);
  useFrame(() => {
    const p = sim()?.plc;
    mats.forEach((m, i) => { m.emissiveIntensity = p && (i < 8 ? p.I[i] : p.Q[i - 8]) === HIGH ? 3 : 0; });
  });
  return (
    <group>
      {[-0.28, 0.28].map((x) => (
        <mesh key={x} position={[x, 0.3, 0]} material={M.steel} castShadow><boxGeometry args={[0.05, 0.6, 0.05]} /></mesh>
      ))}
      <mesh position={[0, 0.02, 0]} material={M.steel} receiveShadow><boxGeometry args={[0.7, 0.04, 0.35]} /></mesh>
      <RoundedBox args={[0.7, 0.8, 0.3]} radius={0.015} position={[0, 1.0, 0]} material={M.cabinet} castShadow receiveShadow />
      <mesh position={[0, 1.0, 0.151]} material={M.cabinetDark}><boxGeometry args={[0.64, 0.74, 0.004]} /></mesh>
      <mesh position={[0, 1.18, 0.155]} material={M.screen}><boxGeometry args={[0.3, 0.2, 0.01]} /></mesh>
      <mesh position={[0.27, 1.0, 0.165]} material={M.black}><boxGeometry args={[0.02, 0.1, 0.02]} /></mesh>
      <group ref={leds}>
        {mats.map((m, i) => (
          <mesh key={i} position={[-0.21 + (i % 8) * 0.06, i < 8 ? 0.98 : 0.92, 0.158]} material={m}>
            <cylinderGeometry args={[0.012, 0.012, 0.01, 12]} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, 0.66, 0.12]} material={M.black}><boxGeometry args={[0.66, 0.04, 0.08]} /></mesh>
    </group>
  );
}

/** Control station with mushroom button or rotary selector -------------------------------- */
export function ButtonView({ c }: { c: Comp }) {
  const cap = useRef<THREE.Mesh>(null);
  const knob = useRef<THREE.Mesh>(null);
  const color = LAMP[String(c.props.color)] ?? LAMP.green;
  const capMat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.05 }), [color]);
  useFrame(() => {
    const s = sim();
    const pressed = s ? (c.type === 'pushbutton' ? s.values.get(`${c.id}.out`) === (c.props.contact === 'NF' ? 0 : 1) : !!s.operator.get(c.id)) : false;
    if (cap.current) cap.current.position.z = pressed ? 0.075 : 0.09;
    if (knob.current) knob.current.rotation.z = pressed ? -Math.PI / 4 : Math.PI / 4;
  });
  const interact = c.type === 'pushbutton'
    ? {
      onPointerDown: () => { const s = sim(); if (s) { s.setOperator(c.id, true); } },
      onPointerUp: () => { const s = sim(); if (s) s.setOperator(c.id, false); },
      onPointerLeave: () => { const s = sim(); if (s && s.operator.get(c.id)) s.setOperator(c.id, false); },
    }
    : { onPointerDown: () => { const s = sim(); if (s) { s.toggleOperator(c.id); actions.touch(); } } };
  return (
    <group {...interact}>
      <Post h={0.72} />
      <RoundedBox args={[0.14, 0.14, 0.12]} radius={0.01} position={[0, 0.8, 0]} material={M.yellowBox} castShadow />
      <group position={[0, 0.8, 0]}>
        {c.type === 'pushbutton' ? (
          <>
            <mesh position={[0, 0, 0.065]} rotation={[Math.PI / 2, 0, 0]} material={M.black}><cylinderGeometry args={[0.035, 0.035, 0.02, 24]} /></mesh>
            <mesh ref={cap} position={[0, 0, 0.09]} rotation={[Math.PI / 2, 0, 0]} material={capMat} castShadow>
              <cylinderGeometry args={[0.045, 0.04, 0.03, 32]} />
            </mesh>
          </>
        ) : (
          <>
            <mesh position={[0, 0, 0.065]} rotation={[Math.PI / 2, 0, 0]} material={M.black}><cylinderGeometry args={[0.04, 0.04, 0.02, 24]} /></mesh>
            <mesh ref={knob} position={[0, 0, 0.085]} material={M.black} castShadow><boxGeometry args={[0.016, 0.07, 0.03]} /></mesh>
          </>
        )}
      </group>
    </group>
  );
}

export function LampView({ c }: { c: Comp }) {
  const color = LAMP[String(c.props.color)] ?? LAMP.green;
  return (
    <group>
      <Post h={0.9} r={0.018} />
      <mesh position={[0, 0.93, 0]} material={M.black} castShadow><cylinderGeometry args={[0.045, 0.045, 0.06, 24]} /></mesh>
      <Lens color={color} r={0.044} pos={[0, 0.96, 0]} active={() => on(c.id, 'in')} />
    </group>
  );
}

function SignalHead({ lights, w = 0.16 }: { lights: { color: string; port: string; c: string }[]; w?: number }) {
  const h = lights.length * 0.15 + 0.04;
  return (
    <group>
      <RoundedBox args={[w, h, 0.12]} radius={0.015} material={M.black} castShadow />
      {lights.map((l, i) => (
        <group key={l.port} position={[0, h / 2 - 0.095 - i * 0.15, 0.06]} rotation={[Math.PI / 2, 0, 0]}>
          <Lens color={l.color} r={0.05} pos={[0, 0, 0]} active={() => on(l.c, l.port)} />
          <mesh position={[0, -0.02, -0.04]} material={M.black}><boxGeometry args={[0.13, 0.008, 0.06]} /></mesh>
        </group>
      ))}
    </group>
  );
}

export function TrafficView({ c }: { c: Comp }) {
  const ped = c.type === 'pedlight';
  const lights = ped
    ? [{ color: LAMP.red, port: 'red', c: c.id }, { color: LAMP.green, port: 'green', c: c.id }]
    : [{ color: LAMP.red, port: 'red', c: c.id }, { color: LAMP.yellow, port: 'yellow', c: c.id }, { color: LAMP.green, port: 'green', c: c.id }];
  const top = ped ? 1.6 : 2.0;
  return (
    <group>
      <Post h={top} r={0.035} />
      <group position={[0, top + lights.length * 0.075 - 0.05, 0.08]}><SignalHead lights={lights} /></group>
    </group>
  );
}

/** Conveyor: aluminium profile frame, rubber belt, rollers and blue gear motor ------------- */
function beltTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 64;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#26292c'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#303438';
  for (let i = 0; i < 64; i += 8) g.fillRect(i, 0, 3, 64);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function ConveyorView({ c }: { c: Comp }) {
  const L = Number(c.props.length);
  const tex = useMemo(() => { const t = beltTexture(); t.repeat.set(L * 12, 1); return t; }, [L]);
  const beltMat = useMemo(() => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), [tex]);
  const rollers = useRef<THREE.Group>(null);
  const boxes = useRef<THREE.Group>(null);
  const fan = useRef<THREE.Mesh>(null);
  const H = 0.72; // belt top height
  useFrame(() => {
    const s = sim();
    const st = s?.conveyors.get(c.id);
    const a = alpha();
    const travel = st ? lerp(st.prevTravel, st.travel, a) : 0;
    tex.offset.x = -travel * 12 / 1;
    rollers.current?.children.forEach((r) => { r.rotation.y = -travel / 0.04; });
    if (fan.current) fan.current.rotation.x = -travel * 40;
    const g = boxes.current;
    if (!g) return;
    const prev = new Map((st?.prevItems ?? []).map((i) => [i.id, i.s]));
    g.children.forEach((m, i) => {
      const it = st?.items[i];
      if (it) { const body = (m as THREE.Group).children[0] as THREE.Mesh; const mat = boxMat(it.kind); if (body.material !== mat) body.material = mat; }
      if (!it) { m.visible = false; return; }
      m.visible = true;
      const sPos = lerp(prev.get(it.id) ?? it.s, it.s, a);
      const over = Math.max(0, sPos - L);
      const age = (s!.tick - it.born) * s!.dt;
      const drop = Math.max(0, 0.25 - age) * 2.4;
      m.position.set(sPos - L / 2 + over * 0.3, H + BOX * 0.4 + drop * drop - over * over * 14, 0);
      m.rotation.z = -over * 4;
    });
  });
  const nLegs = Math.max(2, Math.round(L / 1.2) + 1);
  const legs: number[] = Array.from({ length: nLegs }, (_, i) => -L / 2 + 0.1 + (i * (L - 0.2)) / (nLegs - 1));
  return (
    <group>
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[0, H - 0.04, sd * 0.29]} material={M.alu} castShadow receiveShadow><boxGeometry args={[L + 0.1, 0.1, 0.04]} /></mesh>
      ))}
      <mesh position={[0, H + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} material={beltMat} receiveShadow><planeGeometry args={[L, 0.52]} /></mesh>
      <group ref={rollers}>
        {[-L / 2, L / 2].map((x) => (
          <mesh key={x} position={[x, H - 0.04, 0]} rotation={[Math.PI / 2, 0, 0]} material={M.rubber}><cylinderGeometry args={[0.045, 0.045, 0.53, 20]} /></mesh>
        ))}
      </group>
      <mesh position={[0, H - 0.07, 0]} material={M.aluDark}><boxGeometry args={[L, 0.04, 0.5]} /></mesh>
      {legs.map((x) => [-1, 1].map((sd) => (
        <mesh key={`${x}${sd}`} position={[x, (H - 0.08) / 2, sd * 0.26]} material={M.alu} castShadow><boxGeometry args={[0.045, H - 0.08, 0.045]} /></mesh>
      )))}
      {legs.map((x) => <mesh key={x} position={[x, 0.15, 0]} material={M.alu}><boxGeometry args={[0.04, 0.04, 0.52]} /></mesh>)}
      {/* gear motor at the tail end */}
      <group position={[-L / 2, H - 0.04, -0.42]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={M.motorBlue} castShadow><cylinderGeometry args={[0.085, 0.085, 0.2, 28]} /></mesh>
        <mesh position={[0, 0, 0.11]} rotation={[Math.PI / 2, 0, 0]} material={M.motorBlue}><cylinderGeometry args={[0.07, 0.07, 0.04, 24]} /></mesh>
        <mesh position={[0, 0, -0.12]} material={M.motorBlue} castShadow><boxGeometry args={[0.15, 0.15, 0.08]} /></mesh>
        <mesh ref={fan} position={[0, 0, 0.13]} rotation={[0, 0, 0]} material={M.black}><boxGeometry args={[0.01, 0.1, 0.01]} /></mesh>
        <mesh position={[0, 0.095, 0]} material={M.steel}><boxGeometry args={[0.07, 0.04, 0.09]} /></mesh>
      </group>
      <group ref={boxes}>
        {Array.from({ length: 16 }, (_, i) => (
          <group key={i} visible={false}>
            <mesh material={M.cardboard} castShadow><boxGeometry args={[BOX * 0.92, BOX * 0.8, 0.32]} /></mesh>
            <mesh position={[0, BOX * 0.4 + 0.001, 0]} material={M.tape}><boxGeometry args={[BOX * 0.93, 0.002, 0.06]} /></mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

export function FeederView() {
  return (
    <group>
      {[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x * 0.2, 1.2, z * 0.27]} material={M.alu} castShadow><boxGeometry args={[0.03, 0.8, 0.03]} /></mesh>
      ))}
      <mesh position={[0, 1.62, 0]} material={M.alu}><boxGeometry args={[0.46, 0.03, 0.58]} /></mesh>
      {[0, 1].map((i) => (
        <mesh key={i} position={[0, 1.0 + i * 0.25, 0]} material={M.cardboard} castShadow><boxGeometry args={[BOX * 0.92, BOX * 0.8, 0.32]} /></mesh>
      ))}
      {[-1, 1].map((x) => (
        <mesh key={x} position={[x * 0.2, 0.42, 0.36]} material={M.alu}><boxGeometry args={[0.03, 0.84, 0.03]} /></mesh>
      ))}
    </group>
  );
}

export function PhotoView({ c }: { c: Comp }) {
  const beam = useRef<THREE.Mesh>(null);
  const led = useMemo(() => new THREE.MeshStandardMaterial({ color: '#552', emissive: '#ffb000', emissiveIntensity: 0 }), []);
  const beamMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: 0.55 }), []);
  useFrame(() => {
    const s = sim();
    const hit = on(c.id, 'out');
    led.emissiveIntensity = hit ? 3 : 0;
    if (beam.current) beam.current.visible = !!s;
    beamMat.opacity = hit ? 0.25 : 0.6;
  });
  return (
    <group>
      <Post h={0.72} r={0.016} />
      <RoundedBox args={[0.05, 0.08, 0.06]} radius={0.008} position={[0, 0.78, 0]} material={M.motorBlue} castShadow />
      <mesh position={[0, 0.78, 0.032]} rotation={[Math.PI / 2, 0, 0]} material={M.black}><cylinderGeometry args={[0.014, 0.014, 0.008, 16]} /></mesh>
      <mesh position={[0, 0.83, 0]} material={led}><boxGeometry args={[0.02, 0.008, 0.02]} /></mesh>
      <mesh ref={beam} position={[0, 0.78, 0.56]} rotation={[Math.PI / 2, 0, 0]} material={beamMat} visible={false}>
        <cylinderGeometry args={[0.003, 0.003, 1.05, 6]} />
      </mesh>
      <group position={[0, 0, 1.1]}>
        <Post h={0.72} r={0.016} />
        <mesh position={[0, 0.78, -0.01]} material={M.black}><boxGeometry args={[0.06, 0.06, 0.01]} /></mesh>
      </group>
    </group>
  );
}

/** Water tank: acrylic shell with steel rings, water column driven by the simulation ------- */
export const TANK_R = 0.55;
export const TANK_H = 1.2;
export const TANK_BASE = 0.3;
export function TankView({ c }: { c: Comp }) {
  const water = useRef<THREE.Mesh>(null);
  const surface = useRef<THREE.Mesh>(null);
  useFrame((st) => {
    const s = sim();
    const t = s?.tanks.get(c.id);
    const cap = Number(c.props.capacity);
    const f = t ? lerp(t.prevLevel, t.level, alpha()) / cap : Number(c.props.initial) / 100;
    const h = Math.max(0.002, f * TANK_H);
    if (water.current) { water.current.scale.y = h; water.current.position.y = TANK_BASE + h / 2; }
    if (surface.current) {
      surface.current.position.y = TANK_BASE + h + 0.001;
      surface.current.visible = f > 0.002;
      surface.current.rotation.z = st.clock.elapsedTime * 0.2;
    }
  });
  return (
    <group>
      <mesh position={[0, TANK_BASE / 2, 0]} material={M.concrete} castShadow receiveShadow><cylinderGeometry args={[TANK_R + 0.08, TANK_R + 0.1, TANK_BASE, 40]} /></mesh>
      <mesh ref={water} material={M.water}><cylinderGeometry args={[TANK_R - 0.015, TANK_R - 0.015, 1, 48]} /></mesh>
      <mesh ref={surface} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[TANK_R - 0.016, 48]} />
        <meshPhysicalMaterial color="#6fb6ee" roughness={0.05} clearcoat={1} transparent opacity={0.85} />
      </mesh>
      <mesh position={[0, TANK_BASE + TANK_H / 2, 0]} material={M.acrylic}><cylinderGeometry args={[TANK_R, TANK_R, TANK_H, 48, 1, true]} /></mesh>
      {[0, 0.5, 1].map((f) => (
        <mesh key={f} position={[0, TANK_BASE + f * TANK_H, 0]} rotation={[Math.PI / 2, 0, 0]} material={M.steel}><torusGeometry args={[TANK_R + 0.005, 0.012, 8, 48]} /></mesh>
      ))}
      <mesh position={[0, TANK_BASE + TANK_H + 0.01, 0]} material={M.steel}><cylinderGeometry args={[TANK_R + 0.02, TANK_R + 0.02, 0.02, 48]} /></mesh>
      {[0.25, 0.5, 0.75].map((f) => (
        <mesh key={f} position={[TANK_R + 0.001, TANK_BASE + f * TANK_H, 0]} rotation={[0, Math.PI / 2, 0]} material={M.black}><planeGeometry args={[0.06, 0.004]} /></mesh>
      ))}
    </group>
  );
}

export function PumpView({ c }: { c: Comp }) {
  const shaft = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => { if (shaft.current && on(c.id, 'in')) shaft.current.rotation.x += dt * 25; });
  return (
    <group>
      <mesh position={[0, 0.03, 0]} material={M.steel} receiveShadow castShadow><boxGeometry args={[0.6, 0.06, 0.3]} /></mesh>
      <mesh position={[-0.1, 0.19, 0]} rotation={[0, 0, Math.PI / 2]} material={M.motorBlue} castShadow><cylinderGeometry args={[0.11, 0.11, 0.3, 32]} /></mesh>
      {Array.from({ length: 6 }, (_, i) => (
        <mesh key={i} position={[-0.22 + i * 0.045, 0.19, 0]} rotation={[0, 0, Math.PI / 2]} material={M.motorBlue}><cylinderGeometry args={[0.118, 0.118, 0.012, 32]} /></mesh>
      ))}
      <mesh ref={shaft} position={[-0.27, 0.19, 0]} rotation={[0, 0, Math.PI / 2]} material={M.black}><cylinderGeometry args={[0.07, 0.07, 0.04, 6]} /></mesh>
      <mesh position={[0.15, 0.19, 0]} rotation={[0, 0, Math.PI / 2]} material={M.motorBlue} castShadow><cylinderGeometry args={[0.12, 0.12, 0.1, 32]} /></mesh>
      <mesh position={[0.25, 0.19, 0]} rotation={[0, 0, Math.PI / 2]} material={M.pipe}><cylinderGeometry args={[0.035, 0.035, 0.12, 16]} /></mesh>
      <mesh position={[0.15, 0.36, 0]} material={M.pipe}><cylinderGeometry args={[0.03, 0.03, 0.16, 16]} /></mesh>
      <mesh position={[-0.1, 0.33, 0]} material={M.black}><boxGeometry args={[0.1, 0.05, 0.1]} /></mesh>
    </group>
  );
}

export function ValveView({ c }: { c: Comp }) {
  const stream = useRef<THREE.Mesh>(null);
  useFrame(() => { if (stream.current) stream.current.visible = on(c.id, 'in'); });
  return (
    <group>
      <mesh position={[0, 0.22, 0]} rotation={[0, 0, Math.PI / 2]} material={M.brass} castShadow><cylinderGeometry args={[0.04, 0.04, 0.16, 16]} /></mesh>
      <mesh position={[0, 0.31, 0]} material={M.black} castShadow><boxGeometry args={[0.07, 0.1, 0.07]} /></mesh>
      <mesh position={[0.09, 0.2, 0]} material={M.pipe}><cylinderGeometry args={[0.025, 0.025, 0.08, 12]} /></mesh>
      <mesh ref={stream} position={[0.09, 0.08, 0]} material={M.water} visible={false}><cylinderGeometry args={[0.014, 0.02, 0.16, 12]} /></mesh>
      <mesh position={[0.09, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} material={M.steel}><circleGeometry args={[0.08, 24]} /></mesh>
    </group>
  );
}

export function LevelView({ c }: { c: Comp }) {
  const float = useRef<THREE.Mesh>(null);
  const led = useMemo(() => new THREE.MeshStandardMaterial({ color: '#552', emissive: '#22c55e', emissiveIntensity: 0 }), []);
  const y = TANK_BASE + (Number(c.props.setpoint) / 100) * TANK_H;
  useFrame(() => {
    const a = on(c.id, 'out');
    led.emissiveIntensity = a ? 3 : 0;
    if (float.current) { float.current.rotation.z = a ? 0.6 : -0.6; }
  });
  return (
    <group>
      <mesh position={[0, (TANK_BASE + TANK_H) / 2 + 0.05, 0]} material={M.alu} castShadow><cylinderGeometry args={[0.012, 0.012, TANK_BASE + TANK_H + 0.1, 10]} /></mesh>
      <mesh position={[0, y, 0]} material={M.steel}><boxGeometry args={[0.05, 0.03, 0.05]} /></mesh>
      <mesh ref={float} position={[0, y, 0]} material={M.yellowBox} castShadow>
        <capsuleGeometry args={[0.025, 0.07, 6, 12]} />
      </mesh>
      <mesh position={[0, y + 0.03, 0]} material={led}><sphereGeometry args={[0.012, 10, 10]} /></mesh>
    </group>
  );
}

export function TransmitterView({ c }: { c: Comp }) {
  const bar = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const s = sim();
    const f = s ? Number(s.values.get(`${c.id}.out`) ?? 0) / 100 : 0;
    if (bar.current) { bar.current.scale.x = Math.max(0.01, f); bar.current.position.x = -0.04 + 0.04 * f; }
  });
  return (
    <group>
      <Post h={1.55} r={0.016} />
      <RoundedBox args={[0.12, 0.12, 0.08]} radius={0.01} position={[0, 1.6, 0]} material={M.cabinet} castShadow />
      <mesh position={[0, 1.6, 0.041]} material={M.screen}><boxGeometry args={[0.09, 0.05, 0.002]} /></mesh>
      <mesh ref={bar} position={[0, 1.6, 0.043]}><boxGeometry args={[0.08, 0.02, 0.002]} /><meshBasicMaterial color="#4ade80" /></mesh>
    </group>
  );
}

/** Immersion heater: terminal head on the tank lid, U-shaped element down into the water. */
export function HeaterView({ c }: { c: Comp }) {
  const glow = useMemo(() => new THREE.MeshStandardMaterial({ color: '#7a6f66', metalness: 0.7, roughness: 0.35, emissive: '#ff4a12', emissiveIntensity: 0 }), []);
  const light = useRef<THREE.PointLight>(null);
  useFrame((_, dt) => {
    const target = on(c.id, 'in') ? 1.6 : 0;
    glow.emissiveIntensity += (target - glow.emissiveIntensity) * Math.min(1, dt * 1.5); // element warms and cools gradually
    if (light.current) light.current.intensity = glow.emissiveIntensity * 0.6;
  });
  const top = TANK_BASE + TANK_H;
  const len = TANK_H - 0.15;
  return (
    <group>
      <mesh position={[0, top + 0.09, 0]} material={M.cabinet} castShadow><cylinderGeometry args={[0.07, 0.07, 0.12, 24]} /></mesh>
      <mesh position={[0, top + 0.02, 0]} material={M.steel}><cylinderGeometry args={[0.09, 0.09, 0.025, 24]} /></mesh>
      {[-0.035, 0.035].map((x) => (
        <mesh key={x} position={[x, top - len / 2, 0]} material={glow}><cylinderGeometry args={[0.011, 0.011, len, 10]} /></mesh>
      ))}
      <mesh position={[0, top - len, 0]} rotation={[0, 0, Math.PI / 2]} material={glow}><torusGeometry args={[0.035, 0.011, 8, 16, Math.PI]} /></mesh>
      <pointLight ref={light} position={[0, top - len / 2, 0]} color="#ff6a2a" distance={0.9} intensity={0} />
    </group>
  );
}

/** Axial fan on a stand, facing +Z. */
export function FanView({ c }: { c: Comp }) {
  const rotor = useRef<THREE.Group>(null);
  const speed = useRef(0);
  useFrame((_, dt) => {
    speed.current += ((on(c.id, 'in') ? 30 : 0) - speed.current) * Math.min(1, dt * 1.2);
    if (rotor.current) rotor.current.rotation.z += speed.current * dt;
  });
  const hub = 0.75;
  return (
    <group>
      <mesh position={[0, 0.02, 0]} material={M.steel} receiveShadow><boxGeometry args={[0.45, 0.04, 0.3]} /></mesh>
      {[-0.17, 0.17].map((x) => <mesh key={x} position={[x, hub / 2, 0]} material={M.steel}><boxGeometry args={[0.03, hub, 0.03]} /></mesh>)}
      <mesh position={[0, hub, 0]} material={M.cabinetDark} castShadow><torusGeometry args={[0.24, 0.025, 12, 48]} /></mesh>
      <mesh position={[0, hub, -0.05]} material={M.motorBlue}><cylinderGeometry args={[0.07, 0.07, 0.12, 24]} /></mesh>
      <group ref={rotor} position={[0, hub, 0.02]}>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh key={i} rotation={[0.35, 0, (i * Math.PI * 2) / 5]} position={[Math.cos((i * Math.PI * 2) / 5) * 0.11, Math.sin((i * Math.PI * 2) / 5) * 0.11, 0]} material={M.aluDark}>
            <boxGeometry args={[0.17, 0.07, 0.006]} />
          </mesh>
        ))}
        <mesh rotation={[Math.PI / 2, 0, 0]} material={M.black}><cylinderGeometry args={[0.04, 0.04, 0.05, 16]} /></mesh>
      </group>
      {[0.08, 0.16, 0.24].map((r) => (
        <mesh key={r} position={[0, hub, 0.05]} material={M.steel}><torusGeometry args={[r, 0.003, 6, 40]} /></mesh>
      ))}
    </group>
  );
}

/** PT100 probe with head transmitter on the tank lid. */
export function Pt100View() {
  const top = TANK_BASE + TANK_H;
  const len = TANK_H * 0.8;
  return (
    <group>
      <mesh position={[0, top - len / 2, 0]} material={M.alu}><cylinderGeometry args={[0.008, 0.008, len, 10]} /></mesh>
      <mesh position={[0, top + 0.02, 0]} material={M.steel}><cylinderGeometry args={[0.03, 0.03, 0.03, 16]} /></mesh>
      <mesh position={[0, top + 0.09, 0]} material={M.cabinet} castShadow><cylinderGeometry args={[0.045, 0.045, 0.09, 20]} /></mesh>
      <mesh position={[0, top + 0.14, 0]} material={M.steel}><cylinderGeometry args={[0.047, 0.047, 0.015, 20]} /></mesh>
    </group>
  );
}

/** Two-floor elevator: open aluminium tower, cabin, hoist with cable and counterweight. */
function SensorLed({ c, port, pos }: { c: Comp; port: string; pos: [number, number, number] }) {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2a2a20', emissive: '#22c55e', emissiveIntensity: 0 }), []);
  useFrame(() => { mat.emissiveIntensity = sim()?.values.get(`${c.id}.${port}`) === HIGH ? 3 : 0; });
  return (
    <group position={pos}>
      <mesh material={M.motorBlue}><boxGeometry args={[0.05, 0.07, 0.05]} /></mesh>
      <mesh position={[0, 0.045, 0]} material={mat}><boxGeometry args={[0.02, 0.01, 0.02]} /></mesh>
    </group>
  );
}

export function ElevatorView({ c }: { c: Comp }) {
  const H = Number(c.props.height);
  const cabin = useRef<THREE.Group>(null);
  const cable = useRef<THREE.Mesh>(null);
  const weight = useRef<THREE.Mesh>(null);
  const drum = useRef<THREE.Mesh>(null);
  const SLAB = 0.08; // ground pit slab
  const top = H + 1.05;
  const W = 0.9;
  useFrame(() => {
    const e = sim()?.elevators.get(c.id);
    const y = e ? lerp(e.prevPos, e.pos, alpha()) : 0;
    if (cabin.current) cabin.current.position.y = SLAB + y;
    const cabTop = SLAB + y + 0.9;
    if (cable.current) { const l = top - 0.1 - cabTop; cable.current.scale.y = Math.max(0.01, l); cable.current.position.y = cabTop + l / 2; }
    if (weight.current) weight.current.position.y = SLAB + 0.35 + (H - y);
    if (drum.current) drum.current.rotation.z = -y / 0.06;
  });
  const posts: [number, number][] = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  return (
    <group>
      <mesh position={[0, SLAB / 2, 0]} material={M.concrete} receiveShadow castShadow><boxGeometry args={[W + 0.2, SLAB, W + 0.2]} /></mesh>
      {posts.map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x * W / 2, top / 2, z * W / 2]} material={M.alu} castShadow><boxGeometry args={[0.045, top, 0.045]} /></mesh>
      ))}
      {[SLAB + 0.02, H + SLAB, top].map((y) => [-1, 1].map((sd) => (
        <group key={`${y}${sd}`}>
          <mesh position={[0, y, sd * W / 2]} material={M.alu}><boxGeometry args={[W, 0.04, 0.04]} /></mesh>
          <mesh position={[sd * W / 2, y, 0]} material={M.alu}><boxGeometry args={[0.04, 0.04, W]} /></mesh>
        </group>
      )))}
      {/* 2nd-floor landing in front of the door, with railing */}
      <group position={[0, H + SLAB, W / 2 + 0.35]}>
        <mesh position={[0, -0.03, 0]} material={M.cabinetDark} castShadow receiveShadow><boxGeometry args={[W + 0.2, 0.06, 0.66]} /></mesh>
        {[-1, 1].map((sd) => <mesh key={sd} position={[sd * (W / 2 + 0.08), -H / 2 - SLAB / 2, 0.28]} material={M.steel}><boxGeometry args={[0.04, H + SLAB, 0.04]} /></mesh>)}
        {[-1, 1].map((sd) => <mesh key={sd} position={[sd * (W / 2 + 0.08), 0.45, 0]} material={M.yellowBox}><boxGeometry args={[0.03, 0.03, 0.66]} /></mesh>)}
        {[-1, 1].map((sd) => <mesh key={sd} position={[sd * (W / 2 + 0.08), 0.22, 0.31]} material={M.yellowBox}><boxGeometry args={[0.03, 0.45, 0.03]} /></mesh>)}
      </group>
      {/* hoist: motor and drum on the top frame */}
      <group position={[0, top + 0.08, 0]}>
        <mesh position={[0.18, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={M.motorBlue} castShadow><cylinderGeometry args={[0.08, 0.08, 0.22, 24]} /></mesh>
        <mesh ref={drum} position={[-0.06, 0, 0]} rotation={[Math.PI / 2, 0, 0]} material={M.steel}><cylinderGeometry args={[0.06, 0.06, 0.18, 16]} /></mesh>
        <mesh position={[0, -0.07, 0]} material={M.steel}><boxGeometry args={[0.5, 0.03, 0.25]} /></mesh>
      </group>
      <mesh ref={cable} material={M.black}><cylinderGeometry args={[0.005, 0.005, 1, 6]} /></mesh>
      {/* counterweight on the back rail */}
      <mesh ref={weight} position={[0, 0, -W / 2 + 0.07]} material={M.steel} castShadow><boxGeometry args={[0.3, 0.4, 0.08]} /></mesh>
      {/* cabin */}
      <group ref={cabin}>
        <mesh position={[0, 0.02, 0]} material={M.steel} castShadow><boxGeometry args={[0.74, 0.04, 0.7]} /></mesh>
        <mesh position={[0, 0.88, 0]} material={M.steel} castShadow><boxGeometry args={[0.74, 0.04, 0.7]} /></mesh>
        <mesh position={[0, 0.45, -0.33]} material={M.cabinet} castShadow><boxGeometry args={[0.74, 0.84, 0.03]} /></mesh>
        {[-1, 1].map((sd) => <mesh key={sd} position={[sd * 0.355, 0.45, 0]} material={M.cabinet} castShadow><boxGeometry args={[0.03, 0.84, 0.7]} /></mesh>)}
        {[-1, 1].map((sd) => <mesh key={sd} position={[sd * 0.25, 0.45, 0.345]} material={M.aluDark}><boxGeometry args={[0.24, 0.84, 0.02]} /></mesh>)}
        <mesh position={[0, 0.95, 0]} material={M.yellowBox}><boxGeometry args={[0.2, 0.08, 0.2]} /></mesh>
      </group>
      {/* floor sensors (at the floor levels) and limit switches (past them) on the left back post */}
      <SensorLed c={c} port="floor1" pos={[-W / 2 - 0.05, SLAB + 0.45, -W / 2 + 0.1]} />
      <SensorLed c={c} port="floor2" pos={[-W / 2 - 0.05, SLAB + H + 0.45, -W / 2 + 0.1]} />
      <SensorLed c={c} port="limitBottom" pos={[-W / 2 - 0.05, SLAB + 0.45 - LIMIT_TRIP - 0.1, -W / 2 + 0.25]} />
      <SensorLed c={c} port="limitTop" pos={[-W / 2 - 0.05, SLAB + H + 0.45 + LIMIT_TRIP + 0.1, -W / 2 + 0.25]} />
    </group>
  );
}

/** Straight pipe section along local X at the pump discharge height, with flanges and a support. */
export const LINE_Y = 0.44;
function InlinePipe({ len = 0.5 }: { len?: number }) {
  return (
    <group>
      <mesh position={[0, LINE_Y, 0]} rotation={[0, 0, Math.PI / 2]} material={M.pipe}><cylinderGeometry args={[0.026, 0.026, len, 14]} /></mesh>
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[sd * (len / 2 - 0.01), LINE_Y, 0]} rotation={[0, 0, Math.PI / 2]} material={M.steel}><cylinderGeometry args={[0.05, 0.05, 0.02, 16]} /></mesh>
      ))}
      <mesh position={[0, LINE_Y / 2, 0]} material={M.steel}><boxGeometry args={[0.03, LINE_Y, 0.03]} /></mesh>
      <mesh position={[0, 0.01, 0]} material={M.steel}><boxGeometry args={[0.16, 0.02, 0.16]} /></mesh>
    </group>
  );
}

export function FlowmeterView({ c }: { c: Comp }) {
  const led = useMemo(() => new THREE.MeshStandardMaterial({ color: '#332', emissive: '#22c55e', emissiveIntensity: 0 }), []);
  const bar = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const s = sim();
    led.emissiveIntensity = s?.values.get(`${c.id}.pulse`) === HIGH ? 3 : 0;
    const q = s ? Number(s.values.get(`${c.id}.out`) ?? 0) / 150 : 0;
    if (bar.current) { bar.current.scale.x = Math.max(0.01, q); bar.current.position.x = -0.035 + 0.035 * q; }
  });
  return (
    <group>
      <InlinePipe />
      <mesh position={[0, LINE_Y, 0]} rotation={[0, 0, Math.PI / 2]} material={M.motorBlue} castShadow><cylinderGeometry args={[0.065, 0.065, 0.2, 24]} /></mesh>
      <mesh position={[0, LINE_Y + 0.1, 0]} material={M.steel}><cylinderGeometry args={[0.015, 0.015, 0.06, 10]} /></mesh>
      <RoundedBox args={[0.12, 0.09, 0.08]} radius={0.01} position={[0, LINE_Y + 0.17, 0]} material={M.cabinet} castShadow />
      <mesh position={[0, LINE_Y + 0.17, 0.041]} material={M.screen}><boxGeometry args={[0.09, 0.05, 0.002]} /></mesh>
      <mesh ref={bar} position={[0, LINE_Y + 0.17, 0.043]}><boxGeometry args={[0.07, 0.015, 0.002]} /><meshBasicMaterial color="#4ade80" /></mesh>
      <mesh position={[0.045, LINE_Y + 0.22, 0]} material={led}><boxGeometry args={[0.015, 0.008, 0.015]} /></mesh>
    </group>
  );
}

export function CtrlValveView({ c }: { c: Comp }) {
  const stem = useRef<THREE.Mesh>(null);
  const gauge = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const v = sim()?.ctrlValves.get(c.id);
    const o = v ? lerp(v.prevOpen, v.open, alpha()) : Number(c.props.initial) / 100;
    if (stem.current) stem.current.position.y = LINE_Y + 0.17 + o * 0.06;
    if (gauge.current) { gauge.current.scale.y = Math.max(0.01, o); gauge.current.position.y = LINE_Y + 0.33 + 0.05 * o; }
  });
  return (
    <group>
      <InlinePipe />
      <mesh position={[0, LINE_Y, 0]} material={M.brass} castShadow><sphereGeometry args={[0.075, 24, 16]} /></mesh>
      <mesh position={[0, LINE_Y + 0.1, 0]} material={M.steel}><cylinderGeometry args={[0.04, 0.05, 0.06, 16]} /></mesh>
      <mesh ref={stem} position={[0, LINE_Y + 0.17, 0]} material={M.alu}><cylinderGeometry args={[0.01, 0.01, 0.12, 8]} /></mesh>
      {[-1, 1].map((sd) => <mesh key={sd} position={[sd * 0.05, LINE_Y + 0.2, 0]} material={M.steel}><boxGeometry args={[0.012, 0.14, 0.012]} /></mesh>)}
      <RoundedBox args={[0.16, 0.14, 0.14]} radius={0.015} position={[0, LINE_Y + 0.34, 0]} material={M.motorBlue} castShadow />
      <mesh position={[0, LINE_Y + 0.38, 0.071]} material={M.black}><boxGeometry args={[0.02, 0.1, 0.002]} /></mesh>
      <mesh ref={gauge} position={[0, LINE_Y + 0.33, 0.073]}><boxGeometry args={[0.014, 0.1, 0.002]} /><meshBasicMaterial color="#f5b301" /></mesh>
    </group>
  );
}

/** Induction motor on a base, coupled to a load flywheel; encoder at the rear, brake caliper on the disc. */
export function MotorView({ c }: { c: Comp }) {
  const rotor = useRef<THREE.Group>(null);
  const caliper = useRef<THREE.Mesh>(null);
  const VISUAL = 0.06; // shown in slow motion so the rotation stays readable
  useFrame((_, dt) => {
    const s = sim();
    const m = s?.motors.get(c.id);
    const rpm = m ? lerp(m.prevRpm, m.rpm, alpha()) : 0;
    if (rotor.current) rotor.current.rotation.x -= (rpm / 60) * Math.PI * 2 * dt * VISUAL;
    if (caliper.current) caliper.current.position.y = 0.36 + (s?.isOn(c.id, 'brake') ? -0.035 : 0);
  });
  const H = 0.24;
  return (
    <group>
      <mesh position={[0, 0.03, 0]} material={M.steel} receiveShadow castShadow><boxGeometry args={[0.9, 0.06, 0.34]} /></mesh>
      <mesh position={[-0.1, 0.09, 0]} material={M.motorBlue}><boxGeometry args={[0.3, 0.06, 0.26]} /></mesh>
      <mesh position={[-0.1, H, 0]} rotation={[0, 0, Math.PI / 2]} material={M.motorBlue} castShadow><cylinderGeometry args={[0.13, 0.13, 0.36, 32]} /></mesh>
      {Array.from({ length: 8 }, (_, i) => (
        <mesh key={i} position={[-0.25 + i * 0.042, H, 0]} rotation={[0, 0, Math.PI / 2]} material={M.motorBlue}><cylinderGeometry args={[0.138, 0.138, 0.012, 32]} /></mesh>
      ))}
      <mesh position={[-0.1, H + 0.15, 0]} material={M.motorBlue}><boxGeometry args={[0.12, 0.07, 0.12]} /></mesh>
      <mesh position={[-0.31, H, 0]} rotation={[0, 0, Math.PI / 2]} material={M.black}><cylinderGeometry args={[0.1, 0.12, 0.06, 24]} /></mesh>
      {/* encoder */}
      <mesh position={[-0.37, H, 0]} rotation={[0, 0, Math.PI / 2]} material={M.black}><cylinderGeometry args={[0.04, 0.04, 0.06, 16]} /></mesh>
      <mesh position={[-0.37, H + 0.05, 0]} material={M.steel}><boxGeometry args={[0.02, 0.04, 0.02]} /></mesh>
      <group ref={rotor} position={[0.18, H, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={M.alu}><cylinderGeometry args={[0.022, 0.022, 0.2, 12]} /></mesh>
        <mesh position={[0.15, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={M.steel} castShadow><cylinderGeometry args={[0.18, 0.18, 0.05, 40]} /></mesh>
        <mesh position={[0.176, 0.11, 0]} material={M.yellowBox}><boxGeometry args={[0.004, 0.1, 0.03]} /></mesh>
        <mesh position={[0.05, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={M.black}><cylinderGeometry args={[0.04, 0.04, 0.05, 16]} /></mesh>
      </group>
      <mesh position={[0.33, 0.1, 0]} material={M.steel}><boxGeometry args={[0.06, 0.1, 0.2]} /></mesh>
      <mesh ref={caliper} position={[0.33, 0.36, 0]} material={M.yellowBox} castShadow><boxGeometry args={[0.08, 0.06, 0.07]} /></mesh>
    </group>
  );
}

export function VfdView({ c }: { c: Comp }) {
  const bar = useRef<THREE.Mesh>(null);
  const led = useMemo(() => new THREE.MeshStandardMaterial({ color: '#232', emissive: '#22c55e', emissiveIntensity: 0 }), []);
  useFrame(() => {
    const s = sim();
    const d = s?.drives.get(c.id);
    const f = d ? lerp(d.prevF, d.f, alpha()) / Number(c.props.fmax) : 0;
    if (bar.current) { bar.current.scale.x = Math.max(0.01, f); bar.current.position.x = -0.05 + 0.05 * f; }
    led.emissiveIntensity = s?.isOn(c.id, 'run') ? 3 : 0;
  });
  return (
    <group>
      {[-0.12, 0.12].map((x) => <mesh key={x} position={[x, 0.4, -0.08]} material={M.steel}><boxGeometry args={[0.035, 0.8, 0.035]} /></mesh>)}
      <mesh position={[0, 0.02, -0.08]} material={M.steel}><boxGeometry args={[0.34, 0.04, 0.24]} /></mesh>
      <RoundedBox args={[0.26, 0.42, 0.16]} radius={0.015} position={[0, 0.95, 0]} material={M.black} castShadow />
      <mesh position={[0, 1.04, 0.081]} material={M.screen}><boxGeometry args={[0.14, 0.07, 0.002]} /></mesh>
      <mesh ref={bar} position={[0, 1.04, 0.083]}><boxGeometry args={[0.1, 0.02, 0.002]} /><meshBasicMaterial color="#4ade80" /></mesh>
      {[0, 1, 2].map((i) => <mesh key={i} position={[-0.05 + i * 0.05, 0.94, 0.082]} material={M.cabinetDark}><boxGeometry args={[0.03, 0.025, 0.006]} /></mesh>)}
      <mesh position={[0.09, 1.1, 0.082]} material={led}><boxGeometry args={[0.015, 0.01, 0.006]} /></mesh>
      {Array.from({ length: 5 }, (_, i) => <mesh key={i} position={[0, 0.8 + i * 0.012, 0.081]} material={M.steel}><boxGeometry args={[0.18, 0.004, 0.002]} /></mesh>)}
    </group>
  );
}

export function PotView({ c }: { c: Comp }) {
  const knob = useRef<THREE.Mesh>(null);
  const bar = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const s = sim();
    const v = s ? (s.pots.get(c.id) ?? 0) : Number(c.props.initial);
    const f = v / 1800;
    if (knob.current) knob.current.rotation.z = (0.75 - f * 1.5) * Math.PI;
    if (bar.current) { bar.current.scale.x = Math.max(0.01, f); bar.current.position.x = -0.04 + 0.04 * f; }
  });
  const interact = { onPointerDown: () => { const s = sim(); if (s) { s.bumpPot(c.id); actions.touch(); } } };
  return (
    <group {...interact}>
      <Post h={0.72} />
      <RoundedBox args={[0.14, 0.18, 0.12]} radius={0.01} position={[0, 0.82, 0]} material={M.cabinet} castShadow />
      <mesh position={[0, 0.8, 0.065]} rotation={[Math.PI / 2, 0, 0]} material={M.black}><cylinderGeometry args={[0.035, 0.038, 0.03, 24]} /></mesh>
      <mesh ref={knob} position={[0, 0.8, 0.082]} material={M.alu}><boxGeometry args={[0.008, 0.05, 0.006]} /></mesh>
      <mesh position={[0, 0.885, 0.061]} material={M.screen}><boxGeometry args={[0.1, 0.03, 0.002]} /></mesh>
      <mesh ref={bar} position={[0, 0.885, 0.063]}><boxGeometry args={[0.08, 0.012, 0.002]} /><meshBasicMaterial color="#4ade80" /></mesh>
    </group>
  );
}

/** Double-acting pneumatic cylinder on a stand at belt height, rod along local +Z, 5/2 valve on top. */
export function CylinderView({ c }: { c: Comp }) {
  const rod = useRef<THREE.Mesh>(null);
  const plate = useRef<THREE.Mesh>(null);
  const y1 = useMemo(() => new THREE.MeshStandardMaterial({ color: '#333', emissive: '#f59e0b', emissiveIntensity: 0 }), []);
  const y2 = useMemo(() => new THREE.MeshStandardMaterial({ color: '#333', emissive: '#f59e0b', emissiveIntensity: 0 }), []);
  const ledR = useMemo(() => new THREE.MeshStandardMaterial({ color: '#331', emissive: '#22c55e', emissiveIntensity: 0 }), []);
  const ledE = useMemo(() => new THREE.MeshStandardMaterial({ color: '#331', emissive: '#22c55e', emissiveIntensity: 0 }), []);
  const STROKE = 0.42, H = 0.84, BODY = 0.34;
  useFrame(() => {
    const s = sim();
    const k = s?.cylinders.get(c.id);
    const p = k ? lerp(k.prevPos, k.pos, alpha()) : 0;
    const len = 0.04 + p * STROKE;
    if (rod.current) { rod.current.scale.y = len; rod.current.position.z = BODY / 2 + len / 2; }
    if (plate.current) plate.current.position.z = BODY / 2 + len + 0.01;
    y1.emissiveIntensity = s?.isOn(c.id, 'extend') ? 2.5 : 0;
    y2.emissiveIntensity = s?.isOn(c.id, 'retract') ? 2.5 : 0;
    ledR.emissiveIntensity = s?.values.get(`${c.id}.endRet`) === HIGH ? 3 : 0;
    ledE.emissiveIntensity = s?.values.get(`${c.id}.endExt`) === HIGH ? 3 : 0;
  });
  return (
    <group>
      <mesh position={[0, 0.02, 0]} material={M.steel} receiveShadow><boxGeometry args={[0.2, 0.04, 0.4]} /></mesh>
      <mesh position={[0, (H - 0.05) / 2, -0.05]} material={M.alu} castShadow><boxGeometry args={[0.05, H - 0.05, 0.05]} /></mesh>
      <group position={[0, H, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={M.alu} castShadow><cylinderGeometry args={[0.04, 0.04, BODY, 24]} /></mesh>
        {[-1, 1].map((sd) => <mesh key={sd} position={[0, 0, sd * BODY / 2]} material={M.aluDark}><boxGeometry args={[0.09, 0.09, 0.03]} /></mesh>)}
        <mesh ref={rod} rotation={[Math.PI / 2, 0, 0]} material={M.pipe}><cylinderGeometry args={[0.012, 0.012, 1, 12]} /></mesh>
        <mesh ref={plate} material={M.yellowBox} castShadow><boxGeometry args={[0.16, 0.12, 0.02]} /></mesh>
        {/* 5/2 valve with the two solenoids */}
        <mesh position={[0, 0.085, 0]} material={M.black}><boxGeometry args={[0.05, 0.03, 0.16]} /></mesh>
        <mesh position={[0, 0.085, -0.1]} material={y1}><boxGeometry args={[0.04, 0.035, 0.04]} /></mesh>
        <mesh position={[0, 0.085, 0.1]} material={y2}><boxGeometry args={[0.04, 0.035, 0.04]} /></mesh>
        {/* reed switches at both ends */}
        <mesh position={[0.045, 0.02, -BODY / 2 + 0.04]} material={ledR}><boxGeometry args={[0.012, 0.012, 0.03]} /></mesh>
        <mesh position={[0.045, 0.02, BODY / 2 - 0.04]} material={ledE}><boxGeometry args={[0.012, 0.012, 0.03]} /></mesh>
      </group>
    </group>
  );
}

export function SmartSensorView({ c }: { c: Comp }) {
  const led = useMemo(() => new THREE.MeshStandardMaterial({ color: '#331', emissive: c.type === 'inductive' ? '#f59e0b' : '#22c55e', emissiveIntensity: 0 }), [c.type]);
  useFrame(() => { led.emissiveIntensity = on(c.id, 'out') ? 3 : 0; });
  const colorDot = c.type === 'colorsensor' ? (c.props.color === 'azul' ? '#2c6fd1' : '#b98c5a') : null;
  return (
    <group>
      <Post h={0.72} r={0.016} />
      {c.type === 'inductive' ? (
        <group position={[0, 0.8, 0.03]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={M.brass}><cylinderGeometry args={[0.02, 0.02, 0.1, 18]} /></mesh>
          <mesh position={[0, 0, 0.052]} rotation={[Math.PI / 2, 0, 0]} material={M.black}><cylinderGeometry args={[0.018, 0.018, 0.006, 18]} /></mesh>
          <mesh position={[0, 0.022, -0.03]} material={led}><boxGeometry args={[0.012, 0.006, 0.012]} /></mesh>
        </group>
      ) : (
        <group position={[0, 0.8, 0]}>
          <RoundedBox args={[0.06, 0.08, 0.06]} radius={0.008} material={M.cabinet} castShadow />
          <mesh position={[0, 0, 0.032]} rotation={[Math.PI / 2, 0, 0]} material={M.black}><cylinderGeometry args={[0.016, 0.016, 0.006, 16]} /></mesh>
          {colorDot && <mesh position={[0, -0.025, 0.031]}><circleGeometry args={[0.008, 12]} /><meshBasicMaterial color={colorDot} /></mesh>}
          <mesh position={[0, 0.045, 0]} material={led}><boxGeometry args={[0.02, 0.008, 0.02]} /></mesh>
        </group>
      )}
    </group>
  );
}

export function EstopView({ c }: { c: Comp }) {
  const cap = useRef<THREE.Mesh>(null);
  const red = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d61f1f', roughness: 0.35 }), []);
  useFrame(() => { if (cap.current) cap.current.position.z = sim()?.operator.get(c.id) ? 0.085 : 0.1; });
  const interact = { onPointerDown: () => { const s = sim(); if (s) { s.toggleOperator(c.id); actions.touch(); } } };
  return (
    <group {...interact}>
      <Post h={0.72} />
      <RoundedBox args={[0.16, 0.16, 0.12]} radius={0.01} position={[0, 0.8, 0]} material={M.yellowBox} castShadow />
      <mesh position={[0, 0.8, 0.066]} rotation={[Math.PI / 2, 0, 0]} material={M.yellowBox}><cylinderGeometry args={[0.06, 0.06, 0.01, 32]} /></mesh>
      <mesh ref={cap} position={[0, 0.8, 0.1]} rotation={[-Math.PI / 2, 0, 0]} material={red} castShadow>
        <sphereGeometry args={[0.055, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
    </group>
  );
}

/** Operator panel: a real HTML screen mapped onto the 3D panel, clickable during the simulation. */
export function HmiView({ c }: { c: Comp }) {
  const [, setT] = useState(0);
  const frames = useRef(0);
  useFrame(() => { if (sim() && ++frames.current % 6 === 0) setT((x) => (x + 1) % 1000); });
  const s = sim();
  const press = (n: number, v: boolean) => { if (s) s.setOperator(`${c.id}:b${n}`, v); };
  return (
    <group>
      <mesh position={[0, 0.45, -0.05]} material={M.steel} castShadow><boxGeometry args={[0.06, 0.9, 0.06]} /></mesh>
      <mesh position={[0, 0.015, -0.05]} material={M.steel}><boxGeometry args={[0.35, 0.03, 0.3]} /></mesh>
      <group position={[0, 1.02, 0]} rotation={[-0.35, 0, 0]}>
        <RoundedBox args={[0.46, 0.32, 0.05]} radius={0.015} material={M.black} castShadow />
        <Html transform position={[0, 0, 0.027]} distanceFactor={0.36} zIndexRange={[4, 0]}>
          <div className={`hmi-screen ${s ? 'live' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
            <div className="hmi-title">{c.name}</div>
            <div className="hmi-lamps">
              {[1, 2, 3, 4].map((n) => (
                <span key={n} className={`hmi-lamp ${s?.isOn(c.id, `l${n}`) ? 'on' : ''}`}><i />{String(c.props[`l${n}`] ?? '')}</span>
              ))}
            </div>
            <div className="hmi-buttons">
              {[1, 2, 3, 4].map((n) => (
                <button key={n} className={s?.values.get(`${c.id}.b${n}`) === HIGH ? 'down' : ''} disabled={!s}
                  onPointerDown={() => press(n, true)} onPointerUp={() => press(n, false)} onPointerLeave={() => press(n, false)}>
                  {String(c.props[`b${n}`] ?? '')}
                </button>
              ))}
            </div>
          </div>
        </Html>
      </group>
    </group>
  );
}

export const VIEWS: Record<string, (p: { c: Comp }) => JSX.Element> = {
  cylinder: CylinderView, colorsensor: SmartSensorView, inductive: SmartSensorView, estop: EstopView, hmi: HmiView,
  robot: RobotView, pallet: PalletView, fence: FenceView, cobot: CobotView, table: TableView,
  motor: MotorView, vfd: VfdView, pot: PotView,
  flowmeter: FlowmeterView, ctrlvalve: CtrlValveView,
  elevator: ElevatorView,
  heater: HeaterView, fan: FanView, pt100: Pt100View,
  plc: PlcView, pushbutton: ButtonView, selector: ButtonView, lamp: LampView, traffic: TrafficView, pedlight: TrafficView,
  conveyor: ConveyorView, feeder: FeederView, photo: PhotoView, tank: TankView, pump: PumpView, valve: ValveView,
  level: LevelView, transmitter: TransmitterView,
};
