// Component-based deterministic simulation of a whole project document.
// Fixed time step, fixed phase order, no wall clock, no randomness.
//   1. operator      buttons/switches publish what the operator is doing now
//   2. PLC           sample I/AI image, scan Ladder, publish Q image
//   3. actuators     motors, pumps, valves, lamps read Q through wires; physics integrates
//   4. sensors       publish after physics (seen by the PLC on the next scan)
import { DS, HIGH, LOW, newCounter, newTimer, scanLadder, validateProgram, RungTrace, TimerState, CounterState } from '../engine/logic';
import { DEF, portDef } from '../model/catalog';
import { Comp, ProjectDoc, PLC_IO, Vec3 } from '../model/types';
import { ARM, BOX_H, PALLET_H, PER_LAYER, PalletState, RobotState, RobotStep, advance, slotLocal, travel } from './robot';
import { CobotState, LooseBox, Support, TABLE_H, TABLE_SIZE, fallBoxes, newCobotState, stepCobot } from './cobot';

export type Value = DS | number;
export const BOX = 0.3; // box length along the belt, m
const key = (c: string, p: string) => `${c}.${p}`;

export type BoxKind = 'parda' | 'azul' | 'metal';
export interface Item { id: number; s: number; born: number; kind?: BoxKind }
/** Deterministic mix produced by a feeder set to "mista". */
export const MIX: BoxKind[] = ['parda', 'azul', 'parda', 'metal', 'azul', 'parda', 'metal'];
export interface CylinderState { pos: number; prevPos: number; valve: boolean; ejected: number }
export interface ConveyorState { items: Item[]; travel: number; running: boolean; delivered: number; prevItems: Item[]; prevTravel: number }
export interface TankState {
  level: number; prevLevel: number; inflow: number; outflow: number; overflow: number;
  temp: number; prevTemp: number; heatW: number; fanUA: number;
}
export interface ElevatorState { pos: number; prevPos: number; dir: -1 | 0 | 1; conflict: boolean }
/** Floor sensors see the cabin within ±1 cm; limit switches trip 2.5 cm past a floor; hard stops at 5 cm. */
export const FLOOR_WINDOW = 0.01, LIMIT_TRIP = 0.025, HARD_STOP = 0.05;
export interface PumpState { q: number; prevQ: number; target: number } // flow, L/min
export interface ValveState { open: number; prevOpen: number; dir: -1 | 0 | 1 } // 0..1
export interface MeterState { volume: number } // litres measured, drives the pulse output
const PUMP_TAU_S = 0.8;
export interface DriveState { f: number; prevF: number; dir: -1 | 0 | 1 } // inverter output, Hz
export interface MotorState { rpm: number; prevRpm: number; slip: number }
const MOTOR_TAU_S = 0.15;
const RPM_PER_HZ = 30; // 4-pole induction motor: 60 Hz -> 1800 rpm synchronous
const SLIP_NO_LOAD = 0.01, SLIP_BRAKE = 0.06;
export const AMBIENT_C = 25;
const UA_NATURAL = 15; // W/°C lost by an insulated tank without forced air
const WATER_J_PER_L_C = 4186;
const PT100_TAU_S = 4; // first-order sensor lag
export interface Sample { t: number; I: DS[]; Q: DS[]; AI: number[] }
export interface Issue { comp: string; text: string }

const num = (c: Comp, k: string) => Number(c.props[k] ?? DEF[c.type]?.defaults[k] ?? 0);

/** Local coordinates of a world point in a component's frame (rotation about Y). */
function toLocal(origin: Comp, x: number, z: number) {
  const dx = x - origin.pos[0], dz = z - origin.pos[2];
  const c = Math.cos(origin.rot), s = Math.sin(origin.rot);
  return { lx: c * dx - s * dz, lz: s * dx + c * dz };
}
/** World point of a component-local point (inverse of toLocal). */
export function toWorld(origin: Comp, lx: number, y: number, lz: number): Vec3 {
  const c = Math.cos(origin.rot), s = Math.sin(origin.rot);
  return [origin.pos[0] + c * lx + s * lz, y, origin.pos[2] - s * lx + c * lz];
}
const BELT_TOP = 0.72;
const TABLE_SLOTS = [-0.45, -0.15, 0.15, 0.45];

export class Simulation {
  readonly doc: ProjectDoc;
  readonly dt: number;
  tick = 0;
  values = new Map<string, Value>();
  operator = new Map<string, boolean>(); // pressed / toggled state per control
  conveyors = new Map<string, ConveyorState>();
  tanks = new Map<string, TankState>();
  elevators = new Map<string, ElevatorState>();
  pumps = new Map<string, PumpState>();
  ctrlValves = new Map<string, ValveState>();
  meters = new Map<string, MeterState>();
  drives = new Map<string, DriveState>();
  motors = new Map<string, MotorState>();
  pots = new Map<string, number>();
  cylinders = new Map<string, CylinderState>();
  private feederCount = new Map<string, number>();
  robots = new Map<string, RobotState>();
  pallets = new Map<string, PalletState>();
  cobots = new Map<string, CobotState>();
  looseBoxes: LooseBox[] = [];
  private nextLoose = 0;
  private refillPrev = new Map<string, boolean>();
  /** sensor/feeder/pump/valve -> conveyor or tank it acts on, with belt coordinate when relevant */
  bind = new Map<string, { target: string; s?: number }>();
  plc: { id: string; I: DS[]; Q: DS[]; AI: number[]; timers: TimerState[]; counters: CounterState[]; rungs: RungTrace[] } | null = null;
  feederClock = new Map<string, number>();
  issues: Issue[] = [];
  history: Sample[] = [];
  readonly historyCap: number;
  /** one history sample every N scans, so long processes fit in ~1000 points */
  readonly historyEvery: number;
  private nextItem = 0;
  private measured = new Map<string, number>();
  robotPallet = new Map<string, string>();
  /** PLC inputs forced by the user for debugging (overrides the wired value) */
  forced = new Map<number, DS>();
  force(input: number, value: DS | null) { if (value === null) this.forced.delete(input); else this.forced.set(input, value); }
  private wireOf = new Map<string, string>(); // port key -> port key at the other end

  constructor(doc: ProjectDoc, opts: { dtMs?: number; historySeconds?: number } = {}) {
    this.doc = structuredClone(doc);
    this.dt = (opts.dtMs ?? 20) / 1000;
    const span = opts.historySeconds ?? 20;
    this.historyEvery = Math.max(1, Math.round(span / this.dt / 1000));
    this.historyCap = Math.round(span / this.dt / this.historyEvery);
    validateProgram(this.doc.program);
    for (const w of this.doc.wires) {
      this.wireOf.set(key(w.a.c, w.a.p), key(w.b.c, w.b.p));
      this.wireOf.set(key(w.b.c, w.b.p), key(w.a.c, w.a.p));
    }
    const plc = this.doc.components.find((c) => c.type === 'plc');
    if (plc) {
      this.plc = {
        id: plc.id, I: new Array(PLC_IO).fill(LOW), Q: new Array(PLC_IO).fill(LOW), AI: [0, 0],
        timers: Array.from({ length: PLC_IO }, newTimer), counters: Array.from({ length: PLC_IO }, newCounter), rungs: [],
      };
    } else if (this.doc.program.rungs.length) this.issues.push({ comp: '', text: 'O projeto tem programa Ladder, mas nenhum CLP foi colocado.' });
    for (const c of this.sorted()) {
      if (c.type === 'conveyor') this.conveyors.set(c.id, { items: [], travel: 0, running: false, delivered: 0, prevItems: [], prevTravel: 0 });
      if (c.type === 'elevator') this.elevators.set(c.id, { pos: 0, prevPos: 0, dir: 0, conflict: false });
      if (c.type === 'pump') this.pumps.set(c.id, { q: 0, prevQ: 0, target: 0 });
      if (c.type === 'ctrlvalve') { const o = num(c, 'initial') / 100; this.ctrlValves.set(c.id, { open: o, prevOpen: o, dir: 0 }); }
      if (c.type === 'flowmeter') this.meters.set(c.id, { volume: 0 });
      if (c.type === 'vfd') this.drives.set(c.id, { f: 0, prevF: 0, dir: 0 });
      if (c.type === 'motor') this.motors.set(c.id, { rpm: 0, prevRpm: 0, slip: SLIP_NO_LOAD });
      if (c.type === 'pot') this.pots.set(c.id, num(c, 'initial'));
      if (c.type === 'cobot') this.cobots.set(c.id, newCobotState(c));
      if (c.type === 'cylinder') this.cylinders.set(c.id, { pos: 0, prevPos: 0, valve: false, ejected: 0 });
      if (c.type === 'table') this.fillTable(c);
      if (c.type === 'pallet') this.pallets.set(c.id, { count: 0, cap: num(c, 'layers') * PER_LAYER });
      if (c.type === 'robot') {
        const home = toWorld(c, ARM.home[0], ARM.home[1], 0);
        this.robots.set(c.id, { busy: false, steps: [], i: 0, t: 0, from: home, fromYaw: c.rot, tool: home, prevTool: home, yaw: c.rot, prevYaw: c.rot, carrying: false, pickItem: null, placedUntil: -1, cycles: 0 });
      }
      if (c.type === 'tank') {
        const level = (num(c, 'capacity') * num(c, 'initial')) / 100;
        const temp = num(c, 'temp0') || AMBIENT_C;
        this.tanks.set(c.id, { level, prevLevel: level, inflow: 0, outflow: 0, overflow: 0, temp, prevTemp: temp, heatW: 0, fanUA: 0 });
      }
    }
    this.bindTargets();
    this.publishSensors();
    this.initOperator();
  }

  private sorted() { return [...this.doc.components].sort((a, b) => (a.id < b.id ? -1 : 1)); }
  comp(id: string) { return this.doc.components.find((c) => c.id === id); }

  /** Proximity binding, so placing a sensor next to a belt or tank is all the user does. */
  private bindTargets() {
    const convs = this.doc.components.filter((c) => c.type === 'conveyor');
    const tanks = this.doc.components.filter((c) => c.type === 'tank');
    for (const c of this.sorted()) {
      if (c.type === 'photo' || c.type === 'feeder' || c.type === 'colorsensor' || c.type === 'inductive' || c.type === 'cylinder') {
        let best: { target: string; s: number; d: number } | null = null;
        for (const cv of convs) {
          const L = num(cv, 'length');
          const { lx, lz } = toLocal(cv, c.pos[0], c.pos[2]);
          if (Math.abs(lx) > L / 2 + 0.05 || Math.abs(lz) > 0.9) continue;
          if (!best || Math.abs(lz) < best.d) best = { target: cv.id, s: lx + L / 2, d: Math.abs(lz) };
        }
        if (best) this.bind.set(c.id, { target: best.target, s: best.s });
        else if (c.type !== 'cylinder') this.issues.push({ comp: c.id, text: `${c.name} não está junto de nenhuma esteira.` });
      }
      if (['pump', 'valve', 'level', 'transmitter', 'heater', 'fan', 'pt100'].includes(c.type)) {
        let best: { target: string; d: number } | null = null;
        for (const t of tanks) {
          const d = Math.hypot(t.pos[0] - c.pos[0], t.pos[2] - c.pos[2]);
          if (d < 2.6 && (!best || d < best.d)) best = { target: t.id, d };
        }
        if (best) this.bind.set(c.id, { target: best.target });
        else this.issues.push({ comp: c.id, text: `${c.name} não está perto de nenhum reservatório.` });
      }
      if (c.type === 'robot') {
        // picks at the discharge end of the nearest conveyor, places on the nearest pallet
        const near = (type: string, max: number) => this.doc.components.filter((x) => x.type === type)
          .map((x) => ({ x, d: Math.hypot(x.pos[0] - c.pos[0], x.pos[2] - c.pos[2]) })).filter((x) => x.d < max).sort((a, b) => a.d - b.d)[0]?.x;
        const cv = near('conveyor', 4), pal = near('pallet', 2.6);
        if (cv) this.bind.set(c.id, { target: cv.id });
        else this.issues.push({ comp: c.id, text: `${c.name} não tem esteira ao alcance para pegar as caixas.` });
        if (pal) this.robotPallet.set(c.id, pal.id);
        else this.issues.push({ comp: c.id, text: `${c.name} não tem palete ao alcance.` });
      }
      if (c.type === 'vfd') {
        const motors = this.doc.components.filter((x) => x.type === 'motor');
        let best: { target: string; d: number } | null = null;
        for (const m of motors) {
          const d = Math.hypot(m.pos[0] - c.pos[0], m.pos[2] - c.pos[2]);
          if (d < 2.5 && (!best || d < best.d)) best = { target: m.id, d };
        }
        if (best) this.bind.set(c.id, { target: best.target });
        else this.issues.push({ comp: c.id, text: `${c.name} não está perto de nenhum motor.` });
      }
      if (c.type === 'flowmeter' || c.type === 'ctrlvalve') {
        const pumps = this.doc.components.filter((x) => x.type === 'pump');
        let best: { target: string; d: number } | null = null;
        for (const p of pumps) {
          const d = Math.hypot(p.pos[0] - c.pos[0], p.pos[2] - c.pos[2]);
          if (d < 3 && (!best || d < best.d)) best = { target: p.id, d };
        }
        if (best) this.bind.set(c.id, { target: best.target });
        else this.issues.push({ comp: c.id, text: `${c.name} não está na linha de nenhuma bomba.` });
      }
    }
  }

  /** Valves and meters installed on a pump's discharge line. */
  lineOf(pumpId: string, type: string) {
    return this.sorted().filter((c) => c.type === type && this.bind.get(c.id)?.target === pumpId);
  }

  private initOperator() {
    for (const c of this.doc.components) if (c.type === 'pushbutton' || c.type === 'selector' || c.type === 'estop') this.operator.set(c.id, false);
    this.publishOperator();
  }

  /** Value seen at an input port: whatever the wired output port publishes. */
  read(c: string, p: string): Value {
    const other = this.wireOf.get(key(c, p));
    const def = portDef(this.comp(c)?.type ?? '', p);
    if (!other) return def?.kind === 'analog' ? 0 : LOW;
    return this.values.get(other) ?? (def?.kind === 'analog' ? 0 : LOW);
  }
  isOn(c: string, p: string) { return this.read(c, p) === HIGH; }

  /** Operator action, applied at the next scan boundary. A quick click still holds for 100 ms. */
  private holdUntil = new Map<string, number>();
  setOperator(id: string, pressed: boolean) {
    if (pressed) this.holdUntil.set(id, this.tick + Math.ceil(0.1 / this.dt));
    this.operator.set(id, pressed);
  }
  toggleOperator(id: string) { this.operator.set(id, !this.operator.get(id)); }

  private publishOperator() {
    for (const c of this.doc.components) {
      if (c.type === 'pushbutton') {
        const pressed = !!this.operator.get(c.id) || this.tick < (this.holdUntil.get(c.id) ?? -1);
        const nf = c.props.contact === 'NF';
        this.values.set(key(c.id, 'out'), pressed !== nf ? HIGH : LOW);
      } else if (c.type === 'selector') this.values.set(key(c.id, 'out'), this.operator.get(c.id) ? HIGH : LOW);
      // emergency stop: latching mushroom with NC contact (signal present while NOT pressed)
      else if (c.type === 'estop') this.values.set(key(c.id, 'out'), this.operator.get(c.id) ? LOW : HIGH);
      else if (c.type === 'hmi') {
        for (const n of [1, 2, 3, 4]) {
          const k = `${c.id}:b${n}`;
          const pressed = !!this.operator.get(k) || this.tick < (this.holdUntil.get(k) ?? -1);
          this.values.set(key(c.id, `b${n}`), pressed ? HIGH : LOW);
        }
      }
      else if (c.type === 'pot') this.values.set(key(c.id, 'out'), this.pots.get(c.id) ?? 0);
    }
  }

  /** Potentiometer click: one step up, back to zero after 1800 rpm. */
  bumpPot(id: string) {
    const c = this.comp(id);
    if (!c) return;
    const v = (this.pots.get(id) ?? 0) + num(c, 'step');
    this.pots.set(id, v > 1800 + 1e-9 ? 0 : v);
  }
  setPot(id: string, v: number) { this.pots.set(id, v); }

  private publishSensors() {
    for (const c of this.sorted()) {
      const b = this.bind.get(c.id);
      if (c.type === 'photo' || c.type === 'colorsensor' || c.type === 'inductive') {
        const cv = b && this.conveyors.get(b.target);
        const wanted = (k?: BoxKind) => c.type === 'photo' || (c.type === 'inductive' ? k === 'metal' : (k ?? 'parda') === String(c.props.color));
        const hit = !!cv && cv.items.some((it) => Math.abs(it.s - b!.s!) < BOX / 2 + 0.01 && wanted(it.kind));
        this.values.set(key(c.id, 'out'), hit ? HIGH : LOW);
      } else if (c.type === 'cylinder') {
        const k = this.cylinders.get(c.id)!;
        this.values.set(key(c.id, 'endRet'), k.pos <= 0.02 ? HIGH : LOW);
        this.values.set(key(c.id, 'endExt'), k.pos >= 0.98 ? HIGH : LOW);
      } else if (c.type === 'elevator') {
        const e = this.elevators.get(c.id)!;
        const H = num(c, 'height');
        const set = (p: string, v: boolean) => this.values.set(key(c.id, p), v ? HIGH : LOW);
        set('floor1', Math.abs(e.pos) <= FLOOR_WINDOW);
        set('floor2', Math.abs(e.pos - H) <= FLOOR_WINDOW);
        set('limitBottom', e.pos <= -LIMIT_TRIP);
        set('limitTop', e.pos >= H + LIMIT_TRIP);
      } else if (c.type === 'flowmeter') {
        const b = this.bind.get(c.id);
        const q = (b && this.pumps.get(b.target)?.q) ?? 0;
        this.values.set(key(c.id, 'out'), Math.round(q * 10) / 10);
        const k = num(c, 'kfactor');
        this.values.set(key(c.id, 'pulse'), Math.floor(this.meters.get(c.id)!.volume * k * 2) % 2 === 1 ? HIGH : LOW);
      } else if (c.type === 'cobot') {
        const k = this.cobots.get(c.id)!;
        this.values.set(key(c.id, 'busy'), k.running ? HIGH : LOW);
        this.values.set(key(c.id, 'done'), this.tick < k.doneUntil ? HIGH : LOW);
        this.values.set(key(c.id, 'out1'), k.out1 ? HIGH : LOW);
      } else if (c.type === 'robot') {
        const r = this.robots.get(c.id)!;
        const pal = this.pallets.get(this.robotPallet.get(c.id) ?? '');
        this.values.set(key(c.id, 'ready'), !r.busy && !!pal && pal.count < pal.cap ? HIGH : LOW);
        this.values.set(key(c.id, 'placed'), this.tick < r.placedUntil ? HIGH : LOW);
      } else if (c.type === 'motor') {
        this.values.set(key(c.id, 'rpm'), Math.round(this.motors.get(c.id)!.rpm * 10) / 10);
      } else if (c.type === 'vfd') {
        this.values.set(key(c.id, 'freq'), Math.round(this.drives.get(c.id)!.f * 100) / 100);
      } else if (c.type === 'ctrlvalve') {
        this.values.set(key(c.id, 'position'), Math.round(this.ctrlValves.get(c.id)!.open * 1000) / 10);
      } else if (c.type === 'pt100') {
        const t = b && this.tanks.get(b.target);
        const actual = t ? t.temp : AMBIENT_C;
        const prev = this.measured.get(c.id);
        const m = prev === undefined ? actual : prev + (actual - prev) * Math.min(1, this.dt / PT100_TAU_S);
        this.measured.set(c.id, m);
        this.values.set(key(c.id, 'out'), Math.round(m * 100) / 100);
      } else if (c.type === 'level' || c.type === 'transmitter') {
        const t = b && this.tanks.get(b.target);
        const cap = b ? num(this.comp(b.target)!, 'capacity') : 1;
        const frac = t ? t.level / cap : 0;
        if (c.type === 'level') this.values.set(key(c.id, 'out'), frac * 100 >= num(c, 'setpoint') - 1e-9 ? HIGH : LOW);
        else this.values.set(key(c.id, 'out'), Math.round(frac * 1e4) / 100); // % with 0.01 resolution
      }
    }
  }

  step() {
    const dt = this.dt;
    // 1. operator
    this.publishOperator();
    // 2. PLC scan
    if (this.plc) {
      const p = this.plc;
      const I: DS[] = Array.from({ length: PLC_IO }, (_, i) => this.forced.get(i) ?? this.read(p.id, `I${i}`) as DS);
      p.AI = [0, 1].map((i) => this.read(p.id, `AI${i}`) as number);
      const rungs: RungTrace[] = [];
      p.Q = scanLadder(this.doc.program, I, p.Q, p.timers, p.counters, Math.round(dt * 1e6), rungs, p.AI);
      p.I = I;
      p.rungs = rungs;
      p.Q.forEach((v, i) => this.values.set(key(p.id, `Q${i}`), v));
    }
    // 3. actuators and physics
    for (const [, cv] of this.conveyors) { cv.prevItems = cv.items.map((i) => ({ ...i })); cv.prevTravel = cv.travel; }
    for (const [, t] of this.tanks) { t.prevLevel = t.level; t.prevTemp = t.temp; t.inflow = 0; t.outflow = 0; t.heatW = 0; t.fanUA = 0; }
    for (const c of this.sorted()) {
      if (c.type === 'conveyor') {
        const st = this.conveyors.get(c.id)!;
        st.running = this.isOn(c.id, 'motor');
        if (st.running) {
          const d = num(c, 'speed') * dt;
          st.travel += d;
          for (const it of st.items) it.s += d;
          const L = num(c, 'length');
          const before = st.items.length;
          st.items = st.items.filter((it) => it.s - BOX / 2 < L + 0.05);
          st.delivered += before - st.items.length;
        }
      } else if (c.type === 'feeder') {
        const b = this.bind.get(c.id);
        const cv = b && this.conveyors.get(b.target);
        if (cv && cv.running) {
          const clock = (this.feederClock.get(c.id) ?? num(c, 'interval')) + dt;
          const free = cv.items.every((it) => Math.abs(it.s - b!.s!) > BOX + 0.08);
          if (clock >= num(c, 'interval') && free) {
            const n = this.feederCount.get(c.id) ?? 0;
            this.feederCount.set(c.id, n + 1);
            cv.items.push({ id: this.nextItem++, s: b!.s!, born: this.tick, kind: c.props.mix === 'mista' ? MIX[n % MIX.length] : 'parda' });
            this.feederClock.set(c.id, 0);
          } else this.feederClock.set(c.id, clock);
        }
      } else if (c.type === 'cylinder') {
        // double-acting cylinder with a 5/2 valve: monostable (spring return) or bistable (memory)
        const k = this.cylinders.get(c.id)!;
        const y1 = this.isOn(c.id, 'extend'), y2 = this.isOn(c.id, 'retract');
        if (c.props.valve === 'bi') { if (y1 && !y2) k.valve = true; else if (y2 && !y1) k.valve = false; }
        else k.valve = y1;
        k.prevPos = k.pos;
        const rate = dt / Math.max(0.05, num(c, 'time'));
        k.pos = Math.min(1, Math.max(0, k.pos + (k.valve ? rate : -rate)));
        // pusher: an extended rod sweeps the box in front of it off the belt
        const b = this.bind.get(c.id);
        const cvComp = b && this.comp(b.target);
        const cv = b && this.conveyors.get(b.target);
        if (cv && cvComp && k.pos > 0.6) {
          const hitBox = cv.items.find((it) => Math.abs(it.s - b!.s!) < BOX / 2 + 0.04);
          if (hitBox) {
            const L = num(cvComp, 'length');
            const side = -Math.sign(toLocal(cvComp, c.pos[0], c.pos[2]).lz || -1);
            cv.items = cv.items.filter((it) => it !== hitBox);
            const p = toWorld(cvComp, hitBox.s - L / 2, BELT_TOP + BOX_H / 2 + 0.03, side * 0.5);
            this.looseBoxes.push({ id: this.nextLoose++, pos: p, prevPos: [...p], yaw: cvComp.rot, vy: 0, resting: false, kind: hitBox.kind });
            k.ejected++;
          }
        }
      } else if (c.type === 'elevator') {
        const e = this.elevators.get(c.id)!;
        const up = this.isOn(c.id, 'up'), down = this.isOn(c.id, 'down');
        e.prevPos = e.pos;
        e.conflict = up && down;
        e.dir = up === down ? 0 : up ? 1 : -1;
        const H = num(c, 'height');
        e.pos = Math.min(H + HARD_STOP, Math.max(-HARD_STOP, e.pos + e.dir * num(c, 'speed') * dt));
      } else if (c.type === 'heater' || c.type === 'fan') {
        const b = this.bind.get(c.id);
        const t = b && this.tanks.get(b.target);
        if (t && this.isOn(c.id, 'in')) {
          if (c.type === 'heater') t.heatW += num(c, 'power') * 1000; else t.fanUA += num(c, 'cooling');
        }
      } else if (c.type === 'ctrlvalve') {
        // 3-point motorised valve: OPEN and CLOSE commands drive the actuator at a fixed rate
        const v = this.ctrlValves.get(c.id)!;
        const op = this.isOn(c.id, 'open'), cl = this.isOn(c.id, 'close');
        v.prevOpen = v.open;
        v.dir = op === cl ? 0 : op ? 1 : -1;
        v.open = Math.min(1, Math.max(0, v.open + (v.dir * dt) / num(c, 'stroke')));
      } else if (c.type === 'vfd') {
        // electronic motor-potentiometer: UP/DOWN ramp the frequency while RUN is on
        const d = this.drives.get(c.id)!;
        const run = this.isOn(c.id, 'run'), up = this.isOn(c.id, 'up'), down = this.isOn(c.id, 'down');
        d.prevF = d.f;
        d.dir = !run ? (d.f > 0 ? -1 : 0) : up === down ? 0 : up ? 1 : -1;
        d.f = Math.min(num(c, 'fmax'), Math.max(0, d.f + d.dir * num(c, 'ramp') * dt));
      } else if (c.type === 'valve') {
        const b = this.bind.get(c.id);
        const t = b && this.tanks.get(b.target);
        if (t && this.isOn(c.id, 'in')) t.outflow += (num(c, 'flow') / 60) * dt;
      }
    }
    // robots after the conveyors have moved (the box they pick is where the belt left it)
    for (const c of this.sorted()) if (c.type === 'robot') this.stepRobot(c, dt);
    // tables refilled by the operator, then cobots, then gravity on loose boxes
    for (const c of this.sorted()) {
      if (c.type !== 'table') continue;
      const on = this.isOn(c.id, 'refill');
      if (on && !this.refillPrev.get(c.id)) this.fillTable(c);
      this.refillPrev.set(c.id, on);
    }
    for (const c of this.sorted()) {
      if (c.type !== 'cobot') continue;
      stepCobot(c, this.cobots.get(c.id)!, {
        tick: this.tick, dt,
        input: (p) => this.isOn(c.id, p),
        takeBoxAt: (p) => this.takeBoxAt(p),
        dropBox: (center, yaw, kind) => { this.looseBoxes.push({ id: this.nextLoose++, pos: [...center], prevPos: [...center], yaw, vy: 0, resting: false, kind }); },
      });
    }
    fallBoxes(this.looseBoxes, dt, (b) => this.supportUnder(b), (b, cvId) => this.boxOntoConveyor(b, cvId));
    // motors after their inverters
    for (const c of this.sorted()) {
      if (c.type !== 'motor') continue;
      const m = this.motors.get(c.id)!;
      const drive = this.sorted().find((d) => d.type === 'vfd' && this.bind.get(d.id)?.target === c.id);
      const f = drive ? this.drives.get(drive.id)!.f : 0;
      m.slip = this.isOn(c.id, 'brake') ? SLIP_BRAKE : SLIP_NO_LOAD;
      const target = f * RPM_PER_HZ * (1 - m.slip);
      m.prevRpm = m.rpm;
      m.rpm += (target - m.rpm) * Math.min(1, dt / MOTOR_TAU_S);
      if (m.rpm < 1e-6) m.rpm = 0;
    }
    // pumps after valves: flow follows pump state and line valve opening with a short lag
    for (const c of this.sorted()) {
      if (c.type !== 'pump') continue;
      const p = this.pumps.get(c.id)!;
      const opening = this.lineOf(c.id, 'ctrlvalve').reduce((m, v) => Math.min(m, this.ctrlValves.get(v.id)!.open), 1);
      p.prevQ = p.q;
      p.target = this.isOn(c.id, 'in') ? num(c, 'flow') * opening : 0;
      p.q += (p.target - p.q) * Math.min(1, dt / PUMP_TAU_S);
      if (p.q < 1e-6) p.q = 0;
      const litres = (p.q / 60) * dt;
      for (const m of this.lineOf(c.id, 'flowmeter')) this.meters.get(m.id)!.volume += litres;
      const b = this.bind.get(c.id);
      const t = b && this.tanks.get(b.target);
      if (t) t.inflow += litres;
    }
    for (const c of this.sorted()) {
      if (c.type !== 'tank') continue;
      const t = this.tanks.get(c.id)!;
      const cap = num(c, 'capacity');
      t.outflow += (num(c, 'consumption') / 60) * dt;
      let level = t.level + t.inflow - Math.min(t.outflow, t.level + t.inflow);
      if (level > cap) { t.overflow += level - cap; level = cap; }
      // incoming water is at ambient temperature: mix, then exchange heat
      const kept = t.level - Math.min(t.outflow, t.level);
      if (kept + t.inflow > 1e-9) t.temp = (t.temp * kept + AMBIENT_C * t.inflow) / (kept + t.inflow);
      t.level = level;
      if (level > 0.5) {
        const loss = (UA_NATURAL + t.fanUA) * (t.temp - AMBIENT_C);
        t.temp += ((t.heatW - loss) * dt) / (level * WATER_J_PER_L_C);
      }
    }
    // 4. sensors
    this.publishSensors();
    this.tick++;
    if (this.plc && this.tick % this.historyEvery === 0) {
      this.history.push({ t: this.tick * dt, I: this.plc.I, Q: this.plc.Q, AI: this.plc.AI });
      if (this.history.length > this.historyCap) this.history.shift();
    }
  }

  /** Removes the table's boxes and lays out a fresh row of them. */
  private fillTable(c: Comp) {
    const inside = (b: LooseBox) => { const { lx, lz } = toLocal(c, b.pos[0], b.pos[2]); return Math.abs(lx) < TABLE_SIZE[0] / 2 && Math.abs(lz) < TABLE_SIZE[1] / 2; };
    this.looseBoxes = this.looseBoxes.filter((b) => !inside(b));
    const n = Math.min(4, Math.max(0, Math.round(num(c, 'boxes'))));
    for (let i = 0; i < n; i++) {
      const p = toWorld(c, TABLE_SLOTS[i], TABLE_H + BOX_H / 2, 0);
      this.looseBoxes.push({ id: this.nextLoose++, pos: p, prevPos: [...p], yaw: c.rot, vy: 0, resting: true });
    }
  }

  /** Highest surface under a loose box: floor, table, pallet, belt or another box. */
  private supportUnder(b: LooseBox): Support {
    let best: Support = { top: 0 };
    const consider = (s: Support) => { if (s.top > best.top && s.top <= b.pos[1] - BOX_H / 2 + 0.02) best = s; };
    for (const c of this.doc.components) {
      const { lx, lz } = toLocal(c, b.pos[0], b.pos[2]);
      if (c.type === 'table' && Math.abs(lx) < TABLE_SIZE[0] / 2 && Math.abs(lz) < TABLE_SIZE[1] / 2) consider({ top: TABLE_H });
      if (c.type === 'pallet' && Math.abs(lx) < 0.5 && Math.abs(lz) < 0.47) {
        const n = this.pallets.get(c.id)?.count ?? 0; // boxes stacked by a palletizer count too
        consider({ top: n ? PALLET_H + Math.ceil(n / PER_LAYER) * BOX_H : PALLET_H });
      }
      if (c.type === 'conveyor' && Math.abs(lx) < num(c, 'length') / 2 && Math.abs(lz) < 0.26) consider({ top: BELT_TOP, conveyor: c.id });
    }
    for (const o of this.looseBoxes) {
      if (o === b || !o.resting) continue;
      if (Math.abs(o.pos[0] - b.pos[0]) < 0.2 && Math.abs(o.pos[2] - b.pos[2]) < 0.2) consider({ top: o.pos[1] + BOX_H / 2 });
    }
    return best;
  }

  /** A box that lands on a belt becomes a belt item and travels with it. */
  private boxOntoConveyor(b: LooseBox, cvId: string) {
    const c = this.comp(cvId)!, cv = this.conveyors.get(cvId)!;
    const { lx } = toLocal(c, b.pos[0], b.pos[2]);
    cv.items.push({ id: this.nextItem++, s: lx + num(c, 'length') / 2, born: this.tick - 100, kind: b.kind });
    this.looseBoxes = this.looseBoxes.filter((x) => x !== b);
  }

  /** Box whose top centre is under the suction cup (belt items and loose boxes). */
  private takeBoxAt(p: Vec3): { yaw: number; kind?: BoxKind } | null {
    const near = (top: Vec3) => Math.hypot(top[0] - p[0], top[2] - p[2]) < 0.09 && Math.abs(top[1] - p[1]) < 0.06;
    let best: LooseBox | null = null;
    for (const b of this.looseBoxes) if (near([b.pos[0], b.pos[1] + BOX_H / 2, b.pos[2]]) && (!best || b.pos[1] > best.pos[1])) best = b;
    if (best) { const got = best; this.looseBoxes = this.looseBoxes.filter((x) => x !== got); return { yaw: got.yaw, kind: got.kind }; }
    for (const c of this.sorted()) {
      if (c.type !== 'conveyor') continue;
      const cv = this.conveyors.get(c.id)!;
      const L = num(c, 'length');
      const it = cv.items.find((i) => near(toWorld(c, i.s - L / 2, BELT_TOP + BOX_H, 0)));
      if (it) { cv.items = cv.items.filter((i) => i !== it); return { yaw: c.rot, kind: it.kind }; }
    }
    return null;
  }

  private stepRobot(c: Comp, dt: number) {
    const r = this.robots.get(c.id)!;
    const palId = this.robotPallet.get(c.id);
    const palComp = palId ? this.comp(palId) : undefined;
    const pal = palId ? this.pallets.get(palId) : undefined;
    const cvId = this.bind.get(c.id)?.target;
    const cvComp = cvId ? this.comp(cvId) : undefined;
    const cv = cvId ? this.conveyors.get(cvId) : undefined;
    if (!r.busy && pal && this.isOn(c.id, 'newPallet')) pal.count = 0; // pallet swapped by the operator
    if (!r.busy && this.isOn(c.id, 'start') && pal && palComp && cv && cvComp && pal.count < pal.cap) {
      const L = num(cvComp, 'length');
      const item = cv.items.filter((it) => it.s > L - 0.6).sort((a, b) => b.s - a.s)[0];
      if (item) {
        const up = 0.3;
        const pick = toWorld(cvComp, item.s - L / 2, BELT_TOP + BOX_H, 0);
        const sl = slotLocal(pal.count);
        const place = toWorld(palComp, sl[0], sl[1], sl[2]);
        const home = toWorld(c, ARM.home[0], ARM.home[1], 0);
        const above = (p: Vec3, extra = 0): Vec3 => [p[0], Math.max(p[1] + up, BELT_TOP + BOX_H + up) + extra, p[2]];
        const pickA = above(pick), placeA = above(place, BOX_H);
        const steps: RobotStep[] = [];
        let at = r.tool;
        const go = (to: Vec3, yaw: number, min?: number) => { steps.push({ to, yaw, dur: travel(at, to, min) }); at = to; };
        go(pickA, cvComp.rot);
        go(pick, cvComp.rot, 0.35);
        steps.push({ to: pick, yaw: cvComp.rot, dur: 0.25, action: 'grip' });
        go(pickA, cvComp.rot, 0.35);
        go(placeA, palComp.rot);
        go(place, palComp.rot, 0.4);
        steps.push({ to: place, yaw: palComp.rot, dur: 0.25, action: 'release' });
        go(placeA, palComp.rot, 0.35);
        go(home, c.rot);
        Object.assign(r, { busy: true, steps, i: 0, t: 0, from: r.tool, fromYaw: r.yaw, pickItem: item.id });
      }
    }
    advance(r, dt, (a) => {
      if (a === 'grip' && cv) {
        const before = cv.items.length;
        cv.items = cv.items.filter((it) => it.id !== r.pickItem);
        r.carrying = cv.items.length < before;
      } else if (a === 'release') {
        if (r.carrying && pal) pal.count++;
        r.carrying = false;
        r.cycles++;
        r.placedUntil = this.tick + Math.ceil(0.1 / this.dt);
      }
    });
  }

  get time() { return this.tick * this.dt; }
  get historySpan() { return this.historyCap * this.historyEvery * this.dt; }
}
