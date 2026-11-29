// Palletizing robot: cycle planning, motion profile and kinematics shared by the engine and the 3D view.
import { Vec3 } from '../model/types';

/** Box as carried on the belt (see ConveyorView): footprint along belt x 0.276, height 0.24, depth 0.32. */
export const BOX_H = 0.24;
export const PALLET_H = 0.15;
export const PER_LAYER = 4; // 2 x 2 pattern

/** Arm geometry, metres, in the robot's local frame (x forward, y up). */
export interface ArmGeom { shoulderY: number; shoulderX: number; l1: number; l2: number; wristDrop: number; grip: number; home: [number, number] }
export const ARM: ArmGeom = {
  shoulderY: 0.78,
  shoulderX: 0.12,
  l1: 1.0,
  l2: 1.1,
  wristDrop: 0.18, // wrist joint to tool flange
  grip: 0.1, // flange to suction face
  home: [1.0, 1.45], // tool point: forward, height
};
/** Collaborative 6-axis arm on a 0.7 m pedestal (UR10-class reach, about 1.2 m). */
export const COBOT_PEDESTAL = 0.7;
export const COBOT_ARM: ArmGeom = {
  shoulderY: COBOT_PEDESTAL + 0.18,
  shoulderX: 0,
  l1: 0.61,
  l2: 0.57,
  wristDrop: 0.12,
  grip: 0.09,
  home: [0.35, 1.25],
};

export type RobotAction = 'grip' | 'release';
export interface RobotStep { to: Vec3; yaw: number; dur: number; action?: RobotAction }
export interface RobotState {
  busy: boolean;
  steps: RobotStep[];
  i: number;
  t: number;
  from: Vec3;
  fromYaw: number;
  tool: Vec3; // suction-face centre, world
  prevTool: Vec3;
  yaw: number; // gripper yaw, world
  prevYaw: number;
  carrying: boolean;
  pickItem: number | null;
  placedUntil: number;
  cycles: number;
}
export interface PalletState { count: number; cap: number }

const SPEED = 1.1; // m/s Cartesian
const smooth = (x: number) => x * x * (3 - 2 * x);

export function travel(a: Vec3, b: Vec3, min = 0.35) {
  return Math.max(min, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / SPEED);
}

/** Linear Cartesian path with smoothstep velocity profile per segment. */
export function advance(r: RobotState, dt: number, onAction: (a: RobotAction) => void) {
  r.prevTool = [...r.tool];
  r.prevYaw = r.yaw;
  if (!r.busy) return;
  r.t += dt;
  while (r.busy && r.t >= r.steps[r.i].dur) {
    const s = r.steps[r.i];
    r.t -= s.dur;
    r.tool = [...s.to];
    r.yaw = s.yaw;
    if (s.action) onAction(s.action);
    r.from = [...s.to];
    r.fromYaw = s.yaw;
    r.i++;
    if (r.i >= r.steps.length) { r.busy = false; r.t = 0; }
  }
  if (!r.busy) return;
  const s = r.steps[r.i];
  const k = s.action ? 0 : smooth(Math.min(1, r.t / s.dur));
  r.tool = [0, 1, 2].map((j) => r.from[j] + (s.to[j] - r.from[j]) * k) as Vec3;
  r.yaw = r.fromYaw + (s.yaw - r.fromYaw) * k;
}

/** Joint positions for a tool point in the robot's local frame (elbow-up, tool kept vertical). */
export function solveArm(lx: number, ly: number, lz: number, arm: ArmGeom = ARM) {
  const ARM = arm;
  const yaw = Math.atan2(-lz, lx);
  const r = Math.hypot(lx, lz) - ARM.shoulderX;
  const wy = ly + ARM.grip + ARM.wristDrop;
  const h = wy - ARM.shoulderY;
  let d = Math.hypot(r, h);
  const max = ARM.l1 + ARM.l2 - 1e-3, min = Math.abs(ARM.l1 - ARM.l2) + 1e-3;
  const reachable = d <= max && d >= min;
  d = Math.min(max, Math.max(min, d));
  const a = Math.atan2(h, r) + Math.acos((ARM.l1 ** 2 + d ** 2 - ARM.l2 ** 2) / (2 * ARM.l1 * d));
  const elbow: [number, number] = [ARM.shoulderX + ARM.l1 * Math.cos(a), ARM.shoulderY + ARM.l1 * Math.sin(a)];
  const dir = Math.atan2(h, r);
  const wrist: [number, number] = [ARM.shoulderX + d * Math.cos(dir), ARM.shoulderY + d * Math.sin(dir)];
  return { yaw, elbow, wrist, reachable };
}

/** Slot n on a pallet, in the pallet's local frame: box top centre. */
export function slotLocal(n: number): Vec3 {
  const layer = Math.floor(n / PER_LAYER), idx = n % PER_LAYER;
  const col = idx % 2, row = Math.floor(idx / 2);
  return [(col - 0.5) * 0.3, PALLET_H + (layer + 1) * BOX_H, (row - 0.5) * 0.36];
}
