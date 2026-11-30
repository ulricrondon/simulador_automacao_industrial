// Point-taught collaborative robot: program interpreter and loose-box physics.
// Deterministic: fixed dt, fixed iteration order, no wall clock.
import { CobotPoint, CobotProgram, Comp, Vec3 } from '../model/types';
import { BOX_H, COBOT_ARM, PALLET_H, solveArm } from './robot';

export const TABLE_H = 0.75;
export const TABLE_SIZE: [number, number] = [1.2, 0.8];
export const BELT_TOP = 0.72;
const G = 9.81;
const MAX_SPEED = 1.0; // m/s at 100 %
const GRIP_DWELL = 0.3;

export interface LooseBox { id: number; pos: Vec3; prevPos: Vec3; yaw: number; vy: number; resting: boolean; kind?: 'parda' | 'azul' | 'metal' }
export interface CobotState {
  running: boolean;
  pc: number; // current step index
  t: number; // time spent in the current step
  from: Vec3; fromYaw: number; to: Vec3 | null; toYaw: number; dur: number;
  tool: Vec3; prevTool: Vec3; yaw: number; prevYaw: number;
  carrying: { yaw: number; kind?: LooseBox['kind'] } | null; // box yaw relative to the tool
  out1: boolean;
  doneUntil: number;
  prevStart: boolean;
  status: string; // last message shown to the user
  fault: boolean; // program error: the robot ignores INICIAR until the simulation restarts
  cycles: number;
}

/** Robot base frame (X forward, Y left, Z up) -> world. */
export function pointToWorld(c: Comp, p: { x: number; y: number; z: number }): Vec3 {
  const lx = p.x, lz = -p.y;
  const co = Math.cos(c.rot), si = Math.sin(c.rot);
  return [c.pos[0] + co * lx + si * lz, p.z, c.pos[2] - si * lx + co * lz];
}
/** World -> robot base frame. */
export function worldToPoint(c: Comp, w: Vec3) {
  const dx = w[0] - c.pos[0], dz = w[2] - c.pos[2];
  const co = Math.cos(c.rot), si = Math.sin(c.rot);
  return { x: co * dx - si * dz, y: -(si * dx + co * dz), z: w[1] };
}
export function pointReachable(p: { x: number; y: number; z: number }) {
  return solveArm(p.x, p.z, -p.y, COBOT_ARM).reachable && p.z > 0.05;
}
export const cobotHome = (c: Comp): Vec3 => pointToWorld(c, { x: COBOT_ARM.home[0], y: 0, z: COBOT_ARM.home[1] });

export function newCobotState(c: Comp): CobotState {
  const home = cobotHome(c);
  return {
    running: false, pc: 0, t: 0, from: home, fromYaw: c.rot, to: null, toYaw: c.rot, dur: 0,
    tool: home, prevTool: home, yaw: c.rot, prevYaw: c.rot, carrying: null, out1: false,
    doneUntil: -1, prevStart: false, status: 'Aguardando o sinal INICIAR', cycles: 0, fault: false,
  };
}

/** Everything the interpreter needs from the rest of the world. */
export interface CobotWorld {
  tick: number;
  dt: number;
  input(port: 'start' | 'in1'): boolean;
  /** remove the box whose top centre is at p (world) and return its world yaw and kind, or null */
  takeBoxAt(p: Vec3): { yaw: number; kind?: LooseBox['kind'] } | null;
  dropBox(center: Vec3, yaw: number, kind?: LooseBox['kind']): void;
}

const smooth = (x: number) => x * x * (3 - 2 * x);
const pointByName = (prog: CobotProgram, name: string): CobotPoint | undefined => prog.points.find((p) => p.name === name);

export function stepCobot(c: Comp, s: CobotState, w: CobotWorld) {
  const prog = c.program;
  s.prevTool = [...s.tool];
  s.prevYaw = s.yaw;
  const start = w.input('start');
  if (!s.running && !s.fault && start && (!s.prevStart || prog?.loop) && prog && prog.steps.length) {
    s.running = true; s.pc = 0; s.t = 0; s.to = null;
    s.status = 'Executando';
  }
  s.prevStart = start;
  if (!s.running || !prog) return;

  let budget = 32; // instantaneous steps allowed per scan (avoids infinite zero-time loops)
  while (s.running && budget-- > 0) {
    if (s.pc >= prog.steps.length) {
      s.running = false; s.cycles++;
      s.doneUntil = w.tick + Math.ceil(0.1 / w.dt);
      s.status = 'Programa concluído';
      return;
    }
    const st = prog.steps[s.pc];
    if (st.op === 'move') {
      if (!s.to) {
        const p = pointByName(prog, st.point);
        if (!p) { s.status = `Falha no passo ${s.pc + 1}: o ponto "${st.point}" não existe`; s.running = false; s.fault = true; return; }
        if (!pointReachable(p)) { s.status = `Falha no passo ${s.pc + 1}: o ponto "${p.name}" está fora do alcance`; s.running = false; s.fault = true; return; }
        s.from = [...s.tool]; s.fromYaw = s.yaw;
        s.to = pointToWorld(c, p);
        s.toYaw = c.rot + (p.rz * Math.PI) / 180;
        const dist = Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1], s.to[2] - s.from[2]);
        const v = MAX_SPEED * Math.max(5, Math.min(100, st.speed)) / 100;
        s.dur = Math.max(0.15, dist / v, Math.abs(s.toYaw - s.fromYaw) / 2.5);
        s.t = 0;
      }
      s.t += w.dt;
      const k = smooth(Math.min(1, s.t / s.dur));
      s.tool = [0, 1, 2].map((j) => s.from[j] + (s.to![j] - s.from[j]) * k) as Vec3;
      s.yaw = s.fromYaw + (s.toYaw - s.fromYaw) * k;
      if (s.t >= s.dur) { s.tool = [...s.to!]; s.yaw = s.toYaw; s.to = null; s.pc++; s.t = 0; continue; }
      return;
    }
    if (st.op === 'grip' || st.op === 'release' || st.op === 'wait') {
      if (s.t === 0) {
        if (st.op === 'grip' && !s.carrying) {
          const got = w.takeBoxAt(s.tool);
          s.carrying = got === null ? null : { yaw: got.yaw - s.yaw, kind: got.kind };
          s.status = s.carrying ? 'Caixa presa na ventosa' : `Passo ${s.pc + 1}: não havia caixa sob a ventosa`;
        }
        if (st.op === 'release' && s.carrying) {
          w.dropBox([s.tool[0], s.tool[1] - BOX_H / 2, s.tool[2]], s.yaw + s.carrying.yaw, s.carrying.kind);
          s.carrying = null;
          s.status = 'Caixa solta';
        }
      }
      s.t += w.dt;
      const hold = st.op === 'wait' ? Math.max(0, st.seconds) : GRIP_DWELL;
      if (s.t >= hold - 1e-9) { s.pc++; s.t = 0; continue; }
      return;
    }
    if (st.op === 'waitInput') {
      if (w.input('in1') === st.value) { s.pc++; s.t = 0; continue; }
      s.status = `Aguardando IN1 ${st.value ? 'ligar' : 'desligar'}`;
      return;
    }
    if (st.op === 'output') { s.out1 = st.value; s.pc++; s.t = 0; continue; }
  }
}

/** Support surfaces a falling box can land on. */
export interface Support { top: number; conveyor?: string }

export function fallBoxes(boxes: LooseBox[], dt: number, supportAt: (b: LooseBox) => Support, onConveyor: (b: LooseBox, conveyor: string) => void) {
  for (const b of boxes) {
    b.prevPos = [...b.pos];
    const sup = supportAt(b);
    const bottom = b.pos[1] - BOX_H / 2;
    if (b.resting && bottom > sup.top + 1e-3) b.resting = false; // what was under it is gone
    if (b.resting) continue;
    b.vy -= G * dt;
    b.pos[1] += b.vy * dt;
    if (b.pos[1] - BOX_H / 2 <= sup.top) {
      b.pos[1] = sup.top + BOX_H / 2;
      b.vy = 0;
      b.resting = true;
      if (sup.conveyor) onConveyor(b, sup.conveyor);
    }
  }
}

export { PALLET_H };
