import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Grid, Html, Lightformer, OrbitControls, TransformControls } from '@react-three/drei';
import * as THREE from 'three';
import { actions, getState, useStore } from '../store';
import { DEF, portDef } from '../model/catalog';
import { Comp, Vec3 } from '../model/types';
import { HIGH } from '../engine/logic';
import { VIEWS, TANK_BASE, TANK_H, TANK_R, LINE_Y } from './views';
import { worldAnchor } from './anchors';
import { M } from './materials';
import { CobotPoints, LooseBoxes } from './robotViews';
import { WireMode } from './WireMode';

/** Lets the HTML library drop a component at the ground point under the cursor. */
export const groundPicker: { pick: ((x: number, y: number) => Vec3 | null) | null } = { pick: null };

function DropHelper() {
  const { camera, gl } = useThree();
  useEffect(() => {
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    groundPicker.pick = (x, y) => {
      const r = gl.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
      const hit = new THREE.Vector3();
      if (!ray.ray.intersectPlane(plane, hit)) return null;
      const snap = (v: number) => Math.round(v / 0.05) * 0.05;
      return [snap(hit.x), 0, snap(hit.z)];
    };
    return () => { groundPicker.pick = null; };
  }, [camera, gl]);
  return null;
}

/** Screen-space de-cluttering: labels that would overlap a more important one are hidden. */
const labelReg = new Map<string, { el: HTMLDivElement; prio: number }>();
let hoveredId: string | null = null;
const BIG = new Set(['plc', 'conveyor', 'tank', 'elevator', 'motor', 'traffic', 'vfd', 'pump', 'robot', 'pallet', 'cobot']);

function LabelLayout() {
  const n = useRef(0);
  useFrame(() => {
    if (++n.current % 3) return;
    const sel = getState().selected;
    const items = [...labelReg.entries()]
      .map(([id, l]) => ({ id, el: l.el, p: l.prio + (id === sel ? 10 : 0) + (id === hoveredId ? 20 : 0) }))
      .sort((a, b) => b.p - a.p || (a.id < b.id ? -1 : 1));
    const placed: DOMRect[] = [];
    for (const it of items) {
      const r = it.el.getBoundingClientRect();
      if (!r.width) continue;
      const hit = placed.some((p) => r.left < p.right + 4 && r.right > p.left - 4 && r.top < p.bottom + 2 && r.bottom > p.top - 2);
      const vis = hit ? 'hidden' : 'visible';
      if (it.el.style.visibility !== vis) it.el.style.visibility = vis;
      if (!hit) placed.push(r);
    }
  });
  return null;
}

/** Frames the camera on all components (on load, and from the "Enquadrar" button). */
function CameraFit() {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update: () => void } | null };
  const { fitToken, view, selected } = useStore();
  useEffect(() => {
    const comps = getState().doc.components;
    if (!controls || !comps.length) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = 1.5;
    for (const c of comps) {
      const [fw, fd] = c.type === 'conveyor' ? [Number(c.props.length), 0.8] : c.type === 'fence' ? [Number(c.props.length), 0.1] : c.type === 'robot' ? [2.4, 2.4] : DEF[c.type].footprint;
      const r = Math.max(fw, fd) / 2;
      minX = Math.min(minX, c.pos[0] - r); maxX = Math.max(maxX, c.pos[0] + r);
      minZ = Math.min(minZ, c.pos[2] - r); maxZ = Math.max(maxZ, c.pos[2] + r);
      if (c.type === 'elevator') maxY = Math.max(maxY, Number(c.props.height) + 1.2);
      if (c.type === 'traffic') maxY = Math.max(maxY, 2.6);
    }
    let size = Math.max(maxX - minX, maxZ - minZ, maxY * 1.3, 2.5);
    const target = new THREE.Vector3((minX + maxX) / 2, Math.min(1, maxY / 2.5), (minZ + maxZ) / 2);
    const focus = view === 'foco' ? comps.find((c) => c.id === selected) : undefined;
    if (focus) { target.set(focus.pos[0], 0.7, focus.pos[2]); size = 1.6; }
    const dirs: Record<string, [number, number, number]> = { fit: [0.5, 0.52, 0.85], foco: [0.5, 0.45, 0.85], frente: [0, 0.3, 1], topo: [0, 1, 0.02], iso: [1, 0.85, 1] };
    const dir = new THREE.Vector3(...dirs[view]).normalize();
    camera.position.copy(target).addScaledVector(dir, size * (view === 'topo' ? 1.15 : 1.05) + 1.2);
    controls.target.copy(target);
    controls.update();
  }, [fitToken, controls, camera]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function Label({ c, prio }: { c: Comp; prio: number }) {
  const value = useRef<HTMLSpanElement>(null);
  // Html renders its children in a separate root, so register through a callback ref.
  const box = (el: HTMLDivElement | null) => { if (el) labelReg.set(c.id, { el, prio }); else labelReg.delete(c.id); };
  const h = c.type === 'traffic' ? 2.65 : c.type === 'pedlight' ? 2.1 : c.type === 'tank' ? TANK_BASE + TANK_H + 0.25 : c.type === 'plc' ? 1.55 : c.type === 'transmitter' ? 1.85 : c.type === 'feeder' ? 1.8 : c.type === 'conveyor' ? 1.0 : c.type === 'heater' || c.type === 'pt100' ? 1.95 : c.type === 'elevator' ? Number(c.props.height) + 1.45 : c.type === 'ctrlvalve' ? 1.05 : c.type === 'flowmeter' ? 0.9 : c.type === 'motor' ? 0.75 : c.type === 'vfd' ? 1.4 : c.type === 'hmi' ? 1.35 : c.type === 'cylinder' ? 1.1 : c.type === 'robot' ? 2.05 : c.type === 'cobot' ? 1.75 : c.type === 'table' ? 1.25 : c.type === 'pallet' ? 1.15 : c.type === 'fence' ? 1.75 : 1.1;
  useFrame(() => {
    const s = getState().runner?.sim;
    if (!value.current) return;
    let text = '';
    if (s && c.type === 'tank') {
      const t = s.tanks.get(c.id);
      if (t) text = `${Math.round(t.level)} L · ${Math.round((t.level / Number(c.props.capacity)) * 100)}% · ${t.temp.toFixed(1)} °C`;
    } else if (s && c.type === 'conveyor') {
      const t = s.conveyors.get(c.id);
      if (t) text = t.running ? `${Number(c.props.speed).toFixed(2)} m/s` : 'parada';
    } else if (s && c.type === 'transmitter') {
      text = `${Math.round(Number(s.values.get(`${c.id}.out`) ?? 0))}%`;
    } else if (s && c.type === 'cylinder') {
      const k = s.cylinders.get(c.id);
      if (k) text = `${k.pos >= 0.98 ? 'avançado' : k.pos <= 0.02 ? 'recuado' : k.valve ? 'avançando' : 'recuando'}${k.ejected ? ` · ${k.ejected} desviadas` : ''}`;
    } else if (s && c.type === 'estop') {
      text = s.operator.get(c.id) ? 'ACIONADO' : 'liberado';
    } else if (s && c.type === 'hmi') {
      text = '';
    } else if (s && c.type === 'robot') {
      const r = s.robots.get(c.id);
      const n = r ? r.i : 0;
      if (r) text = r.busy ? (n <= 2 ? 'indo pegar' : n <= 4 ? 'pegando' : n <= 6 ? 'levando ao palete' : n <= 7 ? 'depositando' : 'voltando') : 'em repouso';
    } else if (s && c.type === 'cobot') {
      const k = s.cobots.get(c.id);
      if (k) text = k.running ? `passo ${k.pc + 1} · ${k.status.toLowerCase()}` : k.status.toLowerCase();
    } else if (s && c.type === 'pallet') {
      const p = s.pallets.get(c.id);
      if (p) text = `${p.count}/${p.cap} caixas${p.count >= p.cap ? ' · completo' : ''}`;
    } else if (s && c.type === 'motor') {
      const m = s.motors.get(c.id);
      if (m) text = `${m.rpm.toFixed(0)} rpm${s.isOn(c.id, 'brake') ? ' · freio aplicado' : ''}`;
    } else if (s && c.type === 'vfd') {
      const d = s.drives.get(c.id);
      if (d) text = `${d.f.toFixed(1)} Hz · ${d.dir > 0 ? 'acelerando' : d.dir < 0 ? 'desacelerando' : s.isOn(c.id, 'run') ? 'estável' : 'parado'}`;
    } else if (s && c.type === 'pot') {
      text = `referência ${Math.round(s.pots.get(c.id) ?? 0)} rpm`;
    } else if (s && c.type === 'pump') {
      const p = s.pumps.get(c.id);
      if (p) text = `${s.isOn(c.id, 'in') ? 'ligada' : 'desligada'} · ${p.q.toFixed(0)} L/min`;
    } else if (s && c.type === 'flowmeter') {
      text = `${Number(s.values.get(`${c.id}.out`) ?? 0).toFixed(1)} L/min`;
    } else if (s && c.type === 'ctrlvalve') {
      const v = s.ctrlValves.get(c.id);
      if (v) text = `${Math.round(v.open * 100)}% · ${v.dir > 0 ? 'abrindo' : v.dir < 0 ? 'fechando' : 'parada'}`;
    } else if (s && c.type === 'elevator') {
      const e = s.elevators.get(c.id);
      if (e) {
        const H = Number(c.props.height);
        const where = Math.abs(e.pos) < 0.02 ? 'térreo' : Math.abs(e.pos - H) < 0.02 ? '2º andar' : `${e.pos.toFixed(2)} m`;
        text = `${where} · ${e.conflict ? 'comando conflitante' : e.dir > 0 ? 'subindo' : e.dir < 0 ? 'descendo' : 'parada'}`;
      }
    } else if (s && c.type === 'pt100') {
      text = `${Number(s.values.get(`${c.id}.out`) ?? 0).toFixed(1)} °C`;
    } else if (s && DEF[c.type].ports.length === 1) {
      const p = DEF[c.type].ports[0];
      if (p.kind === 'digital') text = (p.dir === 'out' ? s.values.get(`${c.id}.${p.id}`) : s.read(c.id, p.id)) === HIGH ? 'ligado' : 'desligado';
    }
    if (value.current.textContent !== text) value.current.textContent = text;
    value.current.style.display = text ? '' : 'none';
  });
  return (
    <Html position={[0, h, 0]} center distanceFactor={5.5} zIndexRange={[5, 0]} pointerEvents="none">
      <div ref={box} className="tag3d"><b>{c.name}</b><span ref={value} /></div>
    </Html>
  );
}

/** Rectangular yellow outline on the floor, used to point at a component from the Ladder. */
function Frame({ w, d, t = 0.05 }: { w: number; d: number; t?: number }) {
  const sides: [number, number, number, number][] = [[0, -d / 2, w + t, t], [0, d / 2, w + t, t], [-w / 2, 0, t, d], [w / 2, 0, t, d]];
  return (
    <group position={[0, 0.006, 0]}>
      {sides.map(([x, z, sx, sz], i) => (
        <mesh key={i} position={[x, 0, z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[sx, sz]} />
          <meshBasicMaterial color="#f5b301" depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

function Placed({ c, selected, onRef }: { c: Comp; selected: boolean; onRef: (id: string, g: THREE.Group | null) => void }) {
  const highlighted = useStore().highlight.includes(c.id);
  const View = VIEWS[c.type];
  const { labels, runner } = useStore();
  const [fw, fd] = c.type === 'conveyor' ? [Number(c.props.length) + 0.3, 0.9] : c.type === 'fence' ? [Number(c.props.length), 0.15] : DEF[c.type].footprint;
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (getState().runner) return;
    e.stopPropagation();
    actions.select(c.id);
  };
  return (
    <group ref={(g) => onRef(c.id, g)} position={c.pos} rotation={[0, c.rot, 0]} onClick={click}
      onPointerOver={(e) => { e.stopPropagation(); hoveredId = c.id; actions.setHoverComp(c.id); document.body.style.cursor = runner && !DEF[c.type].interaction ? '' : 'pointer'; }}
      onPointerOut={() => { if (hoveredId === c.id) { hoveredId = null; actions.setHoverComp(null); } document.body.style.cursor = ''; }}>
      <View c={c} />
      {highlighted && <Frame w={fw + 0.24} d={fd + 0.24} />}
      {selected && !runner && (
        <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[fw + 0.12, fd + 0.12]} />
          <meshBasicMaterial color="#1f6fd1" transparent opacity={0.16} depthWrite={false} />
        </mesh>
      )}
      {labels && <Label c={c} prio={c.type === 'plc' ? 3 : BIG.has(c.type) ? 2 : 1} />}
    </group>
  );
}

/** Wires run along the floor from each device to the PLC terminal strip. */
function Cables() {
  const { doc } = useStore();
  const items = useMemo(() => doc.wires.map((w) => {
    const a = doc.components.find((x) => x.id === w.a.c), b = doc.components.find((x) => x.id === w.b.c);
    if (!a || !b) return null;
    const pa = worldAnchor(a, w.a.p), pb = worldAnchor(b, w.b.p);
    const lift = 0.03;
    const curve = new THREE.CatmullRomCurve3([
      pa, new THREE.Vector3(pa.x, lift, pa.z).lerp(pa, 0.05), new THREE.Vector3(pa.x * 0.6 + pb.x * 0.4, lift, pa.z * 0.6 + pb.z * 0.4),
      new THREE.Vector3(pb.x, lift, pb.z + 0.25), new THREE.Vector3(pb.x, lift + 0.2, pb.z + 0.2), pb,
    ], false, 'centripetal');
    const plcSide = a.type === 'plc' ? w.a : w.b;
    const kind = portDef(a.type, w.a.p)?.kind;
    const color = kind === 'analog' ? '#7c3aed' : plcSide.p.startsWith('Q') ? '#d9480f' : '#1d5fd1';
    return { id: w.id, curve, color, src: w.a };
  }).filter(Boolean) as { id: string; curve: THREE.CatmullRomCurve3; color: string; src: { c: string; p: string } }[], [doc]);
  return <>{items.map((i) => <Cable key={i.id} {...i} />)}</>;
}

function Cable({ curve, color, src }: { curve: THREE.CatmullRomCurve3; color: string; src: { c: string; p: string } }) {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.55, emissive: color, emissiveIntensity: 0 }), [color]);
  useFrame(() => {
    const s = getState().runner?.sim;
    const v = s?.values.get(`${src.c}.${src.p}`);
    mat.emissiveIntensity = v === HIGH ? 0.9 : typeof v === 'number' && v > 0 ? 0.3 + v * 0.6 : 0;
  });
  return <mesh material={mat} castShadow><tubeGeometry args={[curve, 80, 0.007, 6, false]} /></mesh>;
}

/** Pipes from pumps up into the nearest tank, and from tanks down to drain valves. */
function Pipes() {
  const { doc } = useStore();
  const tanks = doc.components.filter((c) => c.type === 'tank');
  const pumps = doc.components.filter((c) => c.type === 'pump');
  const nearestPump = (c: Comp) => pumps.map((p) => ({ p, d: Math.hypot(p.pos[0] - c.pos[0], p.pos[2] - c.pos[2]) })).filter((x) => x.d < 3).sort((a, b) => a.d - b.d)[0]?.p;
  const nearest = (c: Comp) => tanks.map((t) => ({ t, d: Math.hypot(t.pos[0] - c.pos[0], t.pos[2] - c.pos[2]) })).filter((x) => x.d < 2.6).sort((a, b) => a.d - b.d)[0]?.t;
  const motors = doc.components.filter((c) => c.type === 'motor');
  const power = doc.components.flatMap((c) => {
    if (c.type !== 'vfd') return [];
    const m = motors.map((x) => ({ x, d: Math.hypot(x.pos[0] - c.pos[0], x.pos[2] - c.pos[2]) })).filter((x) => x.d < 2.5).sort((a, b) => a.d - b.d)[0]?.x;
    if (!m) return [];
    const a = new THREE.Vector3(c.pos[0], 0.74, c.pos[2]);
    const b = new THREE.Vector3(-0.1, 0.4, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), m.rot).add(new THREE.Vector3(...m.pos));
    return [{ id: c.id, curve: new THREE.CatmullRomCurve3([a, new THREE.Vector3(a.x, 0.03, a.z + 0.1), new THREE.Vector3(b.x, 0.03, b.z - 0.25), b], false, 'centripetal') }];
  });
  const curves = doc.components.flatMap((c) => {
    if (c.type !== 'pump' && c.type !== 'valve') return [];
    const t = nearest(c);
    if (!t) return [];
    const top = TANK_BASE + TANK_H + 0.12;
    const dir = new THREE.Vector3(c.pos[0] - t.pos[0], 0, c.pos[2] - t.pos[2]).normalize();
    if (c.type === 'pump') {
      const Y = new THREE.Vector3(0, 1, 0);
      const local = (d: Comp, x: number) => new THREE.Vector3(x, LINE_Y, 0).applyAxisAngle(Y, d.rot).add(new THREE.Vector3(...d.pos));
      const out = local(c, 0.15);
      const pts = [out];
      // inline devices (flowmeters, control valves) bound to this pump, nearest first
      const inline = doc.components.filter((d) => (d.type === 'flowmeter' || d.type === 'ctrlvalve') && nearestPump(d)?.id === c.id)
        .sort((a, b) => Math.hypot(a.pos[0] - c.pos[0], a.pos[2] - c.pos[2]) - Math.hypot(b.pos[0] - c.pos[0], b.pos[2] - c.pos[2]));
      for (const d of inline) {
        const a = local(d, -0.25), b = local(d, 0.25);
        const last = pts[pts.length - 1];
        const [p, q] = a.distanceTo(last) <= b.distanceTo(last) ? [a, b] : [b, a];
        pts.push(p, q);
      }
      const last = pts[pts.length - 1];
      const edge = new THREE.Vector3(t.pos[0], top, t.pos[2]).addScaledVector(dir, TANK_R * 0.6);
      pts.push(new THREE.Vector3(last.x, top, last.z), edge, new THREE.Vector3(edge.x, top - 0.25, edge.z));
      return [{ id: c.id, pts, straight: true }];
    }
    const inlet = new THREE.Vector3(-0.08, 0.22, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), c.rot).add(new THREE.Vector3(...c.pos));
    const wall = new THREE.Vector3(t.pos[0], 0.22, t.pos[2]).addScaledVector(dir, TANK_R + 0.08);
    return [{ id: c.id, pts: [new THREE.Vector3(t.pos[0], 0.22, t.pos[2]).addScaledVector(dir, TANK_R - 0.1), wall, inlet], straight: false }];
  });
  return (
    <>
      {power.map(({ id, curve }) => (
        <mesh key={`pw-${id}`} material={M.black} castShadow><tubeGeometry args={[curve, 48, 0.016, 8, false]} /></mesh>
      ))}
      {curves.map(({ id, pts, straight }) => {
        let curve: THREE.Curve<THREE.Vector3>;
        if (straight) {
          const path = new THREE.CurvePath<THREE.Vector3>();
          for (let i = 1; i < pts.length; i++) if (pts[i].distanceTo(pts[i - 1]) > 1e-4) path.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
          curve = path;
        } else curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.05);
        return (
          <mesh key={id} material={M.pipe} castShadow>
            <tubeGeometry args={[curve, straight ? pts.length * 24 : 64, 0.026, 12, false]} />
          </mesh>
        );
      })}
    </>
  );
}

function Scene() {
  const { doc, selected, runner } = useStore();
  const refs = useRef(new Map<string, THREE.Group>());
  const [target, setTarget] = useState<THREE.Group | null>(null);
  const onRef = (id: string, g: THREE.Group | null) => { if (g) refs.current.set(id, g); else refs.current.delete(id); };
  useEffect(() => { setTarget(selected && !runner ? refs.current.get(selected) ?? null : null); }, [selected, runner, doc]);
  return (
    <>
      {doc.components.map((c) => <Placed key={c.id} c={c} selected={c.id === selected} onRef={onRef} />)}
      <LooseBoxes />
      {!runner && <WireMode />}
      {!runner && doc.components.filter((c) => c.type === 'cobot' && c.id === selected).map((c) => <CobotPoints key={c.id} c={c} />)}
      <Cables />
      <Pipes />
      {target && selected && (
        <TransformControls object={target} mode="translate" showY={false} translationSnap={0.05} size={0.8}
          onMouseUp={() => { const p = target.position; actions.move(selected, [Math.round(p.x * 100) / 100, 0, Math.round(p.z * 100) / 100]); }} />
      )}
    </>
  );
}

/** Background, fog and floor change with the chosen environment: clean workbench or factory hall. */
function Backdrop() {
  const { prefs } = useStore();
  const bg = prefs.env === 'fabrica' ? '#c9d0d6' : '#e4eaf0';
  return (<><color attach="background" args={[bg]} /><fog attach="fog" args={[bg, prefs.env === 'fabrica' ? 18 : 14, prefs.env === 'fabrica' ? 40 : 30]} /></>);
}

function concreteTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#a9adb0'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = 150 + ((i * 97) % 60);
    g.fillStyle = `rgba(${v},${v + 2},${v + 4},0.25)`;
    g.fillRect((i * 37) % 256, (i * 91) % 256, 2, 2);
  }
  g.strokeStyle = 'rgba(70,75,80,.55)'; g.lineWidth = 2; g.strokeRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(15, 15);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function Floor() {
  const { prefs } = useStore();
  const tex = useMemo(concreteTexture, []);
  if (prefs.env !== 'fabrica') {
    return (
      <>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, -0.001, 0]}>
          <planeGeometry args={[60, 60]} />
          <meshStandardMaterial color="#f3f6f9" roughness={0.95} />
        </mesh>
        <Grid args={[30, 30]} cellSize={0.25} cellThickness={0.6} cellColor="#c6d4e2" sectionSize={1} sectionThickness={1.1}
          sectionColor="#8fb0d0" fadeDistance={22} fadeStrength={1.2} infiniteGrid position={[0, 0.001, 0]} />
      </>
    );
  }
  const W = 30, D = 22, H = 7;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, -0.001, 0]}>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial map={tex} roughness={0.9} />
      </mesh>
      {/* yellow walkway lines around the work area */}
      {[[-6, 0, 0.08, 9], [6, 0, 0.08, 9], [0, -4.5, 12, 0.08], [0, 4.5, 12, 0.08]].map(([x, z, w, d], i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.002, z]}><planeGeometry args={[w, d]} /><meshBasicMaterial color="#e8b500" /></mesh>
      ))}
      {/* walls with steel columns and a band of windows */}
      {[{ p: [0, H / 2, -D / 2], r: 0, w: W }, { p: [-W / 2, H / 2, 0], r: Math.PI / 2, w: D }].map((wall, i) => (
        <group key={i} position={wall.p as [number, number, number]} rotation={[0, wall.r, 0]}>
          <mesh receiveShadow><planeGeometry args={[wall.w, H]} /><meshStandardMaterial color="#dfe3e6" roughness={0.9} /></mesh>
          <mesh position={[0, -H / 2 + 0.6, 0.01]}><planeGeometry args={[wall.w, 1.2]} /><meshStandardMaterial color="#8a949c" /></mesh>
          <mesh position={[0, H / 2 - 1.4, 0.01]}><planeGeometry args={[wall.w, 1.2]} /><meshStandardMaterial color="#b8d4ea" emissive="#9cc2e2" emissiveIntensity={0.25} /></mesh>
          {Array.from({ length: Math.floor(wall.w / 5) + 1 }, (_, k) => (
            <mesh key={k} position={[-wall.w / 2 + k * 5, 0, 0.15]} castShadow><boxGeometry args={[0.3, H, 0.3]} /><meshStandardMaterial color="#3f6f9e" metalness={0.5} roughness={0.5} /></mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function Tick() {
  useFrame((_, dt) => { getState().runner?.frame(dt * 1000); });
  return null;
}

export function Workspace() {
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ position: [4.2, 3.6, 5.6], fov: 40 }} onPointerMissed={() => { const st = getState(); if (st.wiring.from) actions.setWiringFrom(null); else if (!st.runner) actions.select(null); }}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, preserveDrawingBuffer: true }}>
      <Backdrop />
      <ambientLight intensity={0.35} />
      <directionalLight position={[5, 8, 4]} intensity={1.6} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-7} shadow-camera-right={7} shadow-camera-top={7} shadow-camera-bottom={-7} shadow-bias={-0.0004} />
      <Environment resolution={256}>
        <Lightformer intensity={2} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 12, 1]} />
        <Lightformer intensity={1.2} position={[-6, 3, 2]} rotation-y={Math.PI / 2} scale={[8, 3, 1]} />
        <Lightformer intensity={0.8} position={[6, 2, -3]} rotation-y={-Math.PI / 2} scale={[8, 3, 1]} color="#dbe8ff" />
      </Environment>
      <Floor />
      <ContactShadows position={[0, 0.002, 0]} opacity={0.35} scale={16} blur={2.5} far={2.5} />
      <Scene />
      <DropHelper />
      <LabelLayout />
      <CameraFit />
      <Tick />
      <OrbitControls makeDefault target={[0, 0.6, 0]} enableDamping minDistance={1.5} maxDistance={16} maxPolarAngle={Math.PI / 2.05} />
    </Canvas>
  );
}
