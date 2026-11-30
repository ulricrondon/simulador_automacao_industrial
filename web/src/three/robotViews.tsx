import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getState } from '../store';
import { Comp } from '../model/types';
import { ARM, BOX_H, COBOT_ARM, COBOT_PEDESTAL, PALLET_H, PER_LAYER, slotLocal, solveArm } from '../sim/robot';
import { TABLE_H, TABLE_SIZE, pointReachable, pointToWorld } from '../sim/cobot';
import { Html, Line } from '@react-three/drei';
import { M, boxMat } from './materials';

const sim = () => getState().runner?.sim ?? null;
const alpha = () => getState().runner?.alpha ?? 1;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// Arm paint: industrial blue with graphite joints (generic, not a vendor livery).
const armMat = new THREE.MeshStandardMaterial({ color: '#2d63a6', metalness: 0.35, roughness: 0.38 });
const jointMat = new THREE.MeshStandardMaterial({ color: '#3a3f45', metalness: 0.6, roughness: 0.35 });
const cupMat = new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.8 });

/** Places a unit box (length along x) between two points of the arm plane. */
function setLink(m: THREE.Object3D | null, a: [number, number], b: [number, number]) {
  if (!m) return;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0);
  m.rotation.set(0, 0, Math.atan2(dy, dx));
  m.scale.x = Math.hypot(dx, dy);
}

export function RobotView({ c }: { c: Comp }) {
  const turret = useRef<THREE.Group>(null);
  const link1 = useRef<THREE.Mesh>(null);
  const link2 = useRef<THREE.Mesh>(null);
  const rod = useRef<THREE.Mesh>(null);
  const elbow = useRef<THREE.Mesh>(null);
  const wrist = useRef<THREE.Mesh>(null);
  const tool = useRef<THREE.Group>(null);
  const carried = useRef<THREE.Group>(null);
  const flange = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const s = sim();
    const r = s?.robots.get(c.id);
    const a = alpha();
    // tool point and gripper yaw in the robot's local frame
    let lx = ARM.home[0], ly = ARM.home[1], lz = 0, yawL = 0;
    if (r) {
      const wx = lerp(r.prevTool[0], r.tool[0], a), wy = lerp(r.prevTool[1], r.tool[1], a), wz = lerp(r.prevTool[2], r.tool[2], a);
      const dx = wx - c.pos[0], dz = wz - c.pos[2];
      const co = Math.cos(c.rot), si = Math.sin(c.rot);
      lx = co * dx - si * dz; lz = si * dx + co * dz; ly = wy;
      yawL = lerp(r.prevYaw, r.yaw, a) - c.rot;
    }
    const k = solveArm(lx, ly, lz);
    if (turret.current) turret.current.rotation.y = k.yaw;
    const sh: [number, number] = [ARM.shoulderX, ARM.shoulderY];
    setLink(link1.current, sh, k.elbow);
    setLink(link2.current, k.elbow, k.wrist);
    const off: [number, number] = [-0.12, 0.12];
    setLink(rod.current, [sh[0] + off[0], sh[1] + off[1]], [k.elbow[0] + off[0], k.elbow[1] + off[1]]);
    elbow.current?.position.set(k.elbow[0], k.elbow[1], 0);
    wrist.current?.position.set(k.wrist[0], k.wrist[1], 0);
    if (tool.current) { tool.current.position.set(lx, ly, lz); tool.current.rotation.y = yawL; }
    if (flange.current) {
      // vertical flange from the wrist (turret frame) down to the gripper (robot frame)
      const fx = Math.cos(k.yaw) * k.wrist[0], fz = -Math.sin(k.yaw) * k.wrist[0];
      flange.current.position.set((fx + lx) / 2, (k.wrist[1] + ly + ARM.grip) / 2, (fz + lz) / 2);
      flange.current.scale.y = Math.max(0.01, k.wrist[1] - (ly + ARM.grip));
    }
    if (carried.current) carried.current.visible = !!r?.carrying;
  });
  return (
    <group>
      <mesh position={[0, 0.03, 0]} material={M.steel} receiveShadow castShadow><boxGeometry args={[0.7, 0.06, 0.7]} /></mesh>
      <mesh position={[0, 0.25, 0]} material={jointMat} castShadow><cylinderGeometry args={[0.26, 0.3, 0.38, 32]} /></mesh>
      <group ref={turret}>
        <mesh position={[0, 0.5, 0]} material={armMat} castShadow><cylinderGeometry args={[0.24, 0.26, 0.14, 32]} /></mesh>
        <mesh position={[0.05, 0.68, 0]} material={armMat} castShadow><boxGeometry args={[0.36, 0.26, 0.34]} /></mesh>
        <mesh position={[-0.2, 0.68, 0.19]} rotation={[Math.PI / 2, 0, 0]} material={jointMat}><cylinderGeometry args={[0.09, 0.09, 0.12, 24]} /></mesh>
        <mesh position={[ARM.shoulderX, ARM.shoulderY, 0]} rotation={[Math.PI / 2, 0, 0]} material={jointMat}><cylinderGeometry args={[0.13, 0.13, 0.38, 28]} /></mesh>
        <mesh ref={link1} material={armMat} castShadow><boxGeometry args={[1, 0.16, 0.2]} /></mesh>
        <mesh ref={rod} material={jointMat}><boxGeometry args={[1, 0.04, 0.05]} /></mesh>
        <mesh ref={elbow} rotation={[Math.PI / 2, 0, 0]} material={jointMat}><cylinderGeometry args={[0.1, 0.1, 0.26, 24]} /></mesh>
        <mesh ref={link2} material={armMat} castShadow><boxGeometry args={[1, 0.13, 0.16]} /></mesh>
        <mesh ref={wrist} rotation={[Math.PI / 2, 0, 0]} material={jointMat}><cylinderGeometry args={[0.07, 0.07, 0.2, 20]} /></mesh>
      </group>
      <mesh ref={flange} material={jointMat}><cylinderGeometry args={[0.045, 0.045, 1, 16]} /></mesh>
      <group ref={tool}>
        <mesh position={[0, ARM.grip - 0.02, 0]} material={M.alu} castShadow><boxGeometry args={[0.3, 0.03, 0.34]} /></mesh>
        <mesh position={[0, ARM.grip, 0]} material={armMat}><boxGeometry args={[0.1, 0.05, 0.1]} /></mesh>
        {[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => (
          <mesh key={`${x}${z}`} position={[x * 0.09, 0.03, z * 0.1]} material={cupMat}><cylinderGeometry args={[0.03, 0.022, 0.06, 14]} /></mesh>
        ))}
        <group ref={carried} position={[0, -BOX_H / 2, 0]} visible={false}>
          <mesh material={M.cardboard} castShadow><boxGeometry args={[0.276, BOX_H, 0.32]} /></mesh>
          <mesh position={[0, BOX_H / 2 + 0.001, 0]} material={M.tape}><boxGeometry args={[0.28, 0.002, 0.06]} /></mesh>
        </group>
      </group>
    </group>
  );
}

const wood = new THREE.MeshStandardMaterial({ color: '#c49a63', roughness: 0.85 });

export function PalletView({ c }: { c: Comp }) {
  const cap = Number(c.props.layers) * PER_LAYER;
  const boxes = useRef<THREE.Group>(null);
  useFrame(() => {
    const n = sim()?.pallets.get(c.id)?.count ?? 0;
    boxes.current?.children.forEach((b, i) => { b.visible = i < n; });
  });
  const slots = useMemo(() => Array.from({ length: cap }, (_, i) => slotLocal(i)), [cap]);
  return (
    <group>
      {[-0.42, 0, 0.42].map((z) => <mesh key={z} position={[0, 0.05, z]} material={wood} castShadow receiveShadow><boxGeometry args={[1.0, 0.1, 0.1]} /></mesh>)}
      {Array.from({ length: 7 }, (_, i) => (
        <mesh key={i} position={[-0.45 + i * 0.15, PALLET_H - 0.01, 0]} material={wood} castShadow receiveShadow><boxGeometry args={[0.12, 0.02, 0.94]} /></mesh>
      ))}
      <group ref={boxes}>
        {slots.map((s, i) => (
          <group key={i} position={[s[0], s[1] - BOX_H / 2, s[2]]} visible={false}>
            <mesh material={M.cardboard} castShadow receiveShadow><boxGeometry args={[0.276, BOX_H, 0.32]} /></mesh>
            <mesh position={[0, BOX_H / 2 + 0.001, 0]} material={M.tape}><boxGeometry args={[0.28, 0.002, 0.06]} /></mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

function meshTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 64;
  const g = cv.getContext('2d')!;
  g.strokeStyle = '#2b2f33';
  g.lineWidth = 3;
  for (let i = 0; i <= 64; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 64); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(64, i); g.stroke(); }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function FenceView({ c }: { c: Comp }) {
  const L = Number(c.props.length);
  const H = 1.5;
  const mat = useMemo(() => {
    const t = meshTexture();
    t.repeat.set(L * 12, H * 12);
    return new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, metalness: 0.4, roughness: 0.6 });
  }, [L]);
  const posts = Math.max(2, Math.round(L / 1.0) + 1);
  return (
    <group>
      <mesh position={[0, H / 2 + 0.05, 0]} material={mat}><planeGeometry args={[L, H]} /></mesh>
      {Array.from({ length: posts }, (_, i) => {
        const x = -L / 2 + (i * L) / (posts - 1);
        return (
          <group key={i} position={[x, 0, 0]}>
            <mesh position={[0, (H + 0.1) / 2, 0]} material={M.yellowBox} castShadow><boxGeometry args={[0.05, H + 0.1, 0.05]} /></mesh>
            <mesh position={[0, 0.01, 0]} material={M.steel}><boxGeometry args={[0.14, 0.02, 0.14]} /></mesh>
          </group>
        );
      })}
      {[0.06, H + 0.05].map((y) => <mesh key={y} position={[0, y, 0]} material={M.yellowBox}><boxGeometry args={[L, 0.03, 0.03]} /></mesh>)}
    </group>
  );
}


// ---------------------------------------------------------------------------------------------
// Collaborative robot: light-grey tubes, dark-blue joint caps (generic look), vacuum gripper.
const cobotLink = new THREE.MeshStandardMaterial({ color: '#e7e9ec', metalness: 0.25, roughness: 0.35 });
const cobotCap = new THREE.MeshStandardMaterial({ color: '#1f3b5c', metalness: 0.3, roughness: 0.4 });
const cobotRing = new THREE.MeshStandardMaterial({ color: '#8fa1b3', metalness: 0.6, roughness: 0.3 });

/** Cylinder (axis along local Y, unit length) placed between two points of the arm plane. */
function setTube(m: THREE.Object3D | null, a: [number, number], b: [number, number]) {
  if (!m) return;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, m.position.z);
  m.rotation.set(0, 0, Math.atan2(dy, dx) - Math.PI / 2);
  m.scale.y = Math.hypot(dx, dy);
}

function Joint({ r, len, pos, z = 0 }: { r: number; len: number; pos?: [number, number]; z?: number }) {
  return (
    <group position={[pos?.[0] ?? 0, pos?.[1] ?? 0, z]} rotation={[Math.PI / 2, 0, 0]}>
      <mesh material={cobotLink} castShadow><cylinderGeometry args={[r, r, len, 28]} /></mesh>
      <mesh position={[0, len / 2 + 0.004, 0]} material={cobotCap}><cylinderGeometry args={[r * 0.92, r * 0.92, 0.01, 28]} /></mesh>
      <mesh position={[0, -len / 2 - 0.004, 0]} material={cobotCap}><cylinderGeometry args={[r * 0.92, r * 0.92, 0.01, 28]} /></mesh>
    </group>
  );
}

/** Pose of the tool in the robot local frame: from the simulation, the teach pendant, or home. */
function cobotPose(c: Comp) {
  const s = sim();
  const k = s?.cobots.get(c.id);
  if (k) {
    const a = alpha();
    const wx = lerp(k.prevTool[0], k.tool[0], a), wy = lerp(k.prevTool[1], k.tool[1], a), wz = lerp(k.prevTool[2], k.tool[2], a);
    const dx = wx - c.pos[0], dz = wz - c.pos[2];
    const co = Math.cos(c.rot), si = Math.sin(c.rot);
    return { lx: co * dx - si * dz, ly: wy, lz: si * dx + co * dz, yaw: lerp(k.prevYaw, k.yaw, a) - c.rot, carrying: k.carrying };
  }
  const t = getState().teach[c.id];
  if (t) return { lx: t.x, ly: t.z, lz: -t.y, yaw: (t.rz * Math.PI) / 180, carrying: null };
  return { lx: COBOT_ARM.home[0], ly: COBOT_ARM.home[1], lz: 0, yaw: 0, carrying: null };
}

export function CobotView({ c }: { c: Comp }) {
  const turret = useRef<THREE.Group>(null);
  const upper = useRef<THREE.Mesh>(null);
  const fore = useRef<THREE.Mesh>(null);
  const elbow = useRef<THREE.Group>(null);
  const wrist = useRef<THREE.Group>(null);
  const flange = useRef<THREE.Mesh>(null);
  const tool = useRef<THREE.Group>(null);
  const box = useRef<THREE.Group>(null);
  const SH: [number, number] = [COBOT_ARM.shoulderX, COBOT_ARM.shoulderY];
  useFrame(() => {
    const p = cobotPose(c);
    const k = solveArm(p.lx, p.ly, p.lz, COBOT_ARM);
    if (turret.current) turret.current.rotation.y = k.yaw;
    setTube(upper.current, SH, k.elbow);
    setTube(fore.current, k.elbow, k.wrist);
    elbow.current?.position.set(k.elbow[0], k.elbow[1], 0);
    wrist.current?.position.set(k.wrist[0], k.wrist[1], 0);
    const fx = Math.cos(k.yaw) * k.wrist[0], fz = -Math.sin(k.yaw) * k.wrist[0];
    if (flange.current) {
      flange.current.position.set((fx + p.lx) / 2, (k.wrist[1] + p.ly + COBOT_ARM.grip) / 2, (fz + p.lz) / 2);
      flange.current.scale.y = Math.max(0.01, k.wrist[1] - (p.ly + COBOT_ARM.grip));
    }
    if (tool.current) { tool.current.position.set(p.lx, p.ly, p.lz); tool.current.rotation.y = p.yaw; }
    if (box.current) {
      box.current.visible = !!p.carrying;
      if (p.carrying) { box.current.rotation.y = p.carrying.yaw; (box.current.children[0] as THREE.Mesh).material = boxMat((p.carrying as { kind?: string }).kind); }
    }
  });
  return (
    <group>
      {/* pedestal */}
      <mesh position={[0, 0.015, 0]} material={M.steel} receiveShadow castShadow><boxGeometry args={[0.5, 0.03, 0.5]} /></mesh>
      <mesh position={[0, COBOT_PEDESTAL / 2, 0]} material={M.aluDark} castShadow><cylinderGeometry args={[0.09, 0.11, COBOT_PEDESTAL, 24]} /></mesh>
      <mesh position={[0, COBOT_PEDESTAL - 0.01, 0]} material={M.steel}><cylinderGeometry args={[0.13, 0.13, 0.02, 32]} /></mesh>
      {/* base joint */}
      <mesh position={[0, COBOT_PEDESTAL + 0.05, 0]} material={cobotLink} castShadow><cylinderGeometry args={[0.085, 0.085, 0.08, 32]} /></mesh>
      <mesh position={[0, COBOT_PEDESTAL + 0.095, 0]} material={cobotRing}><cylinderGeometry args={[0.087, 0.087, 0.012, 32]} /></mesh>
      <group ref={turret}>
        <mesh position={[0, COBOT_PEDESTAL + 0.14, 0]} material={cobotLink} castShadow><cylinderGeometry args={[0.075, 0.075, 0.08, 28]} /></mesh>
        <Joint r={0.075} len={0.2} pos={SH} z={0.04} />
        <mesh ref={upper} position={[0, 0, 0.12]} material={cobotLink} castShadow><cylinderGeometry args={[0.055, 0.055, 1, 24]} /></mesh>
        <group ref={elbow}><Joint r={0.06} len={0.2} z={0.06} /></group>
        <mesh ref={fore} material={cobotLink} castShadow><cylinderGeometry args={[0.042, 0.042, 1, 24]} /></mesh>
        <group ref={wrist}>
          <Joint r={0.045} len={0.11} />
          <mesh position={[0, -0.05, 0]} material={cobotLink}><cylinderGeometry args={[0.042, 0.042, 0.08, 20]} /></mesh>
        </group>
      </group>
      <mesh ref={flange} material={cobotLink}><cylinderGeometry args={[0.038, 0.038, 1, 20]} /></mesh>
      <group ref={tool}>
        <mesh position={[0, COBOT_ARM.grip - 0.015, 0]} material={cobotCap}><cylinderGeometry args={[0.04, 0.04, 0.03, 20]} /></mesh>
        <mesh position={[0, 0.045, 0]} material={M.alu} castShadow><boxGeometry args={[0.2, 0.02, 0.08]} /></mesh>
        {[-0.07, 0.07].map((x) => <mesh key={x} position={[x, 0.018, 0]} material={cupMat}><cylinderGeometry args={[0.028, 0.02, 0.036, 14]} /></mesh>)}
        <group ref={box} position={[0, -BOX_H / 2, 0]} visible={false}>
          <mesh material={M.cardboard} castShadow><boxGeometry args={[0.276, BOX_H, 0.32]} /></mesh>
          <mesh position={[0, BOX_H / 2 + 0.001, 0]} material={M.tape}><boxGeometry args={[0.28, 0.002, 0.06]} /></mesh>
        </group>
      </group>
    </group>
  );
}

/** Taught points and the path of the program, shown while the cobot is selected in the editor. */
export function CobotPoints({ c }: { c: Comp }) {
  const prog = c.program;
  if (!prog) return null;
  const pts = prog.points.map((p) => ({ p, w: pointToWorld(c, p), ok: pointReachable(p) }));
  const path = prog.steps.filter((s): s is { op: 'move'; point: string; speed: number } => s.op === 'move')
    .map((s) => pts.find((x) => x.p.name === s.point)?.w).filter(Boolean) as [number, number, number][];
  return (
    <group>
      {path.length > 1 && <Line points={path} color="#1f6fd1" lineWidth={1.5} dashed dashSize={0.05} gapSize={0.03} />}
      {pts.map(({ p, w, ok }) => (
        <group key={p.name} position={w}>
          <mesh><sphereGeometry args={[0.025, 16, 12]} /><meshBasicMaterial color={ok ? '#1f6fd1' : '#d33a3a'} /></mesh>
          <Html center position={[0, 0.07, 0]} distanceFactor={5} zIndexRange={[6, 0]} pointerEvents="none">
            <div className={`pt-tag ${ok ? '' : 'bad'}`}>{p.name}</div>
          </Html>
        </group>
      ))}
    </group>
  );
}

const tableTop = new THREE.MeshStandardMaterial({ color: '#d8dcd6', roughness: 0.6 });
const SLOT_X = [-0.45, -0.15, 0.15, 0.45];

export function TableView({ c }: { c: Comp }) {
  const n = Math.min(4, Math.max(0, Math.round(Number(c.props.boxes))));
  const preview = useRef<THREE.Group>(null);
  useFrame(() => { if (preview.current) preview.current.visible = !sim(); });
  const [W, D] = TABLE_SIZE;
  return (
    <group>
      <mesh position={[0, TABLE_H - 0.02, 0]} material={tableTop} castShadow receiveShadow><boxGeometry args={[W, 0.04, D]} /></mesh>
      <mesh position={[0, TABLE_H - 0.06, 0]} material={M.alu}><boxGeometry args={[W - 0.04, 0.05, D - 0.04]} /></mesh>
      {[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x * (W / 2 - 0.05), (TABLE_H - 0.06) / 2, z * (D / 2 - 0.05)]} material={M.alu} castShadow><boxGeometry args={[0.045, TABLE_H - 0.06, 0.045]} /></mesh>
      ))}
      <mesh position={[0, 0.12, 0]} material={M.aluDark}><boxGeometry args={[W - 0.1, 0.03, D - 0.1]} /></mesh>
      <group ref={preview}>
        {SLOT_X.slice(0, n).map((x) => (
          <group key={x} position={[x, TABLE_H + BOX_H / 2, 0]}>
            <mesh material={M.cardboard} castShadow><boxGeometry args={[0.276, BOX_H, 0.32]} /></mesh>
            <mesh position={[0, BOX_H / 2 + 0.001, 0]} material={M.tape}><boxGeometry args={[0.28, 0.002, 0.06]} /></mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

/** Free boxes in the world (on tables, pallets, the floor, or falling), drawn from the simulation. */
export function LooseBoxes() {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    const boxes = sim()?.looseBoxes ?? [];
    const a = alpha();
    g.current?.children.forEach((m, i) => {
      const b = boxes[i];
      if (!b) { m.visible = false; return; }
      m.visible = true;
      m.position.set(lerp(b.prevPos[0], b.pos[0], a), lerp(b.prevPos[1], b.pos[1], a), lerp(b.prevPos[2], b.pos[2], a));
      m.rotation.y = b.yaw;
      const body = (m as THREE.Group).children[0] as THREE.Mesh; const mat = boxMat(b.kind); if (body.material !== mat) body.material = mat;
    });
  });
  return (
    <group ref={g}>
      {Array.from({ length: 40 }, (_, i) => (
        <group key={i} visible={false}>
          <mesh material={M.cardboard} castShadow receiveShadow><boxGeometry args={[0.276, BOX_H, 0.32]} /></mesh>
          <mesh position={[0, BOX_H / 2 + 0.001, 0]} material={M.tape}><boxGeometry args={[0.28, 0.002, 0.06]} /></mesh>
        </group>
      ))}
    </group>
  );
}
