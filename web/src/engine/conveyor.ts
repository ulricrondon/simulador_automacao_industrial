// Port of sim::core::ConveyorSession, generalized to several pieces and an optional feeder.
// Phase order per tick (same as C++): external -> sample -> ladder -> drive -> mechanics -> sensor.
import {
  DS, LOW, HIGH, UNDEFINED, FAULT, Program, RungTrace, TimerState, CounterState,
  newTimer, newCounter, scanLadder, series, validateProgram,
} from './logic';

export type Phase = 'external' | 'sample' | 'ladder' | 'drive' | 'mechanics' | 'sensor' | 'control';
export type EventTarget = { kind: 'command'; name: string } | { kind: 'motor_power' } | { kind: 'sensor_power' };
export interface FunctionalEvent { tick: number; sequence: number; target: EventTarget; value: DS }

export interface ConveyorConfig {
  tickPeriodUs: number;
  ticks?: number; // finite horizon; undefined = free running
  lengthUm: number; // axis maximum
  speedUmPerS: number;
  pieceLengthUm: number;
  sensorBeginUm: number;
  sensorEndUm: number;
  /** 'stop': piece halts at the end (C++ semantics). 'drop': piece leaves the belt. */
  endBehavior: 'stop' | 'drop';
  initialPieces: number[]; // back-edge positions in um
  feeder?: { spacingUm: number }; // spawns a piece at 0 while the belt runs
  commands: Record<string, { input: number; initial: DS }>;
  sensorInput: number; // previous_step timing (C++ rule: no algebraic loop)
  motorOutput: number;
  motorPower?: DS;
  sensorPower?: DS;
  events?: FunctionalEvent[];
}

export interface Piece { id: number; positionUm: number }
export interface Transition { tick: number; timeUs: number; phase: Phase; text: string; state?: DS }

export interface Snapshot {
  tick: number;
  timeUs: number;
  inputs: DS[];
  outputs: DS[];
  timers: TimerState[];
  counters: CounterState[];
  commands: Record<string, DS>;
  motorPower: DS;
  sensorPower: DS;
  motorState: DS;
  sensorState: DS;
  sampledSensor: DS;
  velocityUmPerS: number;
  beltTravelUm: number;
  pieces: Piece[];
  delivered: number;
  rungs: RungTrace[];
}

export type SessionState = 'running' | 'paused' | 'stopped' | 'completed';

export class ConveyorSession {
  readonly program: Program;
  readonly cfg: ConveyorConfig;
  state: SessionState = 'running';
  tick = 0;
  readonly trace: Snapshot[] = [];
  readonly events: Transition[] = [];
  keepTrace: boolean;

  private scheduled: FunctionalEvent[];
  private nextEvent = 0;
  private pending: FunctionalEvent[] = [];
  private seq = 1_000_000;
  private remainder = 0;
  private nextPieceId = 0;
  private live: Snapshot;

  constructor(program: Program, cfg: ConveyorConfig, opts: { keepTrace?: boolean } = {}) {
    validateProgram(program);
    if (cfg.tickPeriodUs <= 0 || cfg.speedUmPerS <= 0) throw new Error('Invalid timestep or speed');
    if (cfg.sensorEndUm <= cfg.sensorBeginUm) throw new Error('Invalid photoelectric zone');
    this.program = program;
    this.cfg = cfg;
    this.keepTrace = opts.keepTrace ?? true;
    this.scheduled = [...(cfg.events ?? [])].sort((a, b) => a.tick - b.tick || a.sequence - b.sequence);
    const commands: Record<string, DS> = {};
    for (const [k, v] of Object.entries(cfg.commands)) commands[k] = v.initial;
    const pieces = cfg.initialPieces.map((p) => ({ id: this.nextPieceId++, positionUm: p }));
    const sensorPower = cfg.sensorPower ?? HIGH;
    const sensor = this.detect(sensorPower, pieces.map((p) => [p.positionUm, p.positionUm]));
    this.live = {
      tick: -1, timeUs: 0,
      inputs: new Array(program.inputCount).fill(UNDEFINED),
      outputs: new Array(program.outputCount).fill(LOW),
      timers: Array.from({ length: program.outputCount }, newTimer),
      counters: Array.from({ length: program.outputCount }, newCounter),
      commands, motorPower: cfg.motorPower ?? HIGH, sensorPower,
      motorState: LOW, sensorState: sensor, sampledSensor: sensor,
      velocityUmPerS: 0, beltTravelUm: 0, pieces, delivered: 0, rungs: [],
    };
  }

  get current(): Snapshot { return this.live; }

  /** Queue an operator/fault input for the next tick boundary (deterministic ordering). */
  push(target: EventTarget, value: DS): void {
    this.pending.push({ tick: this.tick, sequence: this.seq++, target, value });
  }

  private detect(power: DS, swept: [number, number][]): DS {
    if (power === FAULT) return FAULT;
    if (power !== HIGH) return UNDEFINED;
    const c = this.cfg;
    return swept.some(([from, to]) => from < c.sensorEndUm && to + c.pieceLengthUm > c.sensorBeginUm) ? HIGH : LOW;
  }

  private record(phase: Phase, text: string, state?: DS, endOfStep = false): void {
    this.events.push({ tick: this.tick, timeUs: (this.tick + (endOfStep ? 1 : 0)) * this.cfg.tickPeriodUs, phase, text, state });
    if (!this.keepTrace && this.events.length > 400) this.events.splice(0, this.events.length - 400);
  }

  step(): boolean {
    if (this.state !== 'running') return false;
    const c = this.cfg, p = this.program;
    const prev = this.live;
    const commands = { ...prev.commands };
    let motorPower = prev.motorPower, sensorPower = prev.sensorPower;

    // 1. External events at the start boundary.
    const apply = (e: FunctionalEvent) => {
      if (e.target.kind === 'command') {
        if (commands[e.target.name] !== e.value) { commands[e.target.name] = e.value; this.record('external', `Comando ${e.target.name}`, e.value); }
      } else if (e.target.kind === 'motor_power') {
        if (motorPower !== e.value) { motorPower = e.value; this.record('external', 'Alimentação do motor', e.value); }
      } else if (sensorPower !== e.value) { sensorPower = e.value; this.record('external', 'Alimentação do sensor', e.value); }
    };
    while (this.nextEvent < this.scheduled.length && this.scheduled[this.nextEvent].tick === this.tick) apply(this.scheduled[this.nextEvent++]);
    for (const e of this.pending) apply(e);
    this.pending = [];

    // 2. Coherent PLC input image; sensor feedback comes from the previous step.
    const sampledSensor = prev.sensorState;
    const inputs: DS[] = new Array(p.inputCount).fill(UNDEFINED);
    for (const [name, w] of Object.entries(c.commands)) inputs[w.input] = commands[name];
    inputs[c.sensorInput] = sampledSensor;
    inputs.forEach((v, i) => { if (v !== prev.inputs[i]) this.record('sample', `Entrada I${i}`, v); });

    // 3. Ladder scan.
    const timers = prev.timers.map((t) => ({ ...t }));
    const counters = prev.counters.map((x) => ({ ...x }));
    const rungs: RungTrace[] = [];
    const outputs = scanLadder(p, inputs, prev.outputs, timers, counters, c.tickPeriodUs, rungs);
    counters.forEach((x, i) => { if (x.cv !== prev.counters[i].cv) this.record('ladder', `Contador C${i} CV=${x.cv}`); });
    outputs.forEach((v, i) => { if (v !== prev.outputs[i]) this.record('ladder', `Saída O${i}`, v); });

    // 4. Drive: power and command are distinct typed inputs.
    const motorState = series(motorPower, outputs[c.motorOutput]);
    if (motorState !== prev.motorState) this.record('drive', 'Motor M1', motorState);
    let velocity = motorState === HIGH ? c.speedUmPerS : 0;

    // 5. Integer integration with sub-micrometer remainder (no wall-clock delta).
    let pieces = prev.pieces.map((x) => ({ ...x }));
    const old = new Map(pieces.map((x) => [x.id, x.positionUm]));
    let travel = 0;
    let delivered = prev.delivered;
    const limit = c.lengthUm - c.pieceLengthUm;
    const lead = pieces.reduce((m, x) => Math.max(m, x.positionUm), -1);
    const canMove = c.endBehavior === 'drop' || lead < limit;
    if (motorState === HIGH && canMove) {
      const numerator = c.speedUmPerS * c.tickPeriodUs + this.remainder;
      let d = Math.floor(numerator / 1_000_000);
      if (c.endBehavior === 'stop' && lead >= 0) d = Math.min(d, limit - lead);
      const reachedLimit = c.endBehavior === 'stop' && lead + d === limit;
      this.remainder = reachedLimit ? 0 : numerator % 1_000_000;
      travel = d;
      for (const x of pieces) x.positionUm += d;
    }
    if (c.endBehavior === 'stop' && lead >= 0 && lead + travel >= limit) velocity = 0;
    if (travel > 0) {
      this.record('mechanics', `Peças avançam ${travel} µm`, undefined, true);
      if (c.endBehavior === 'drop') {
        const before = pieces.length;
        pieces = pieces.filter((x) => x.positionUm < c.lengthUm);
        if (pieces.length < before) { delivered += before - pieces.length; this.record('mechanics', 'Peça entregue no coletor', undefined, true); }
      }
    }
    if (c.feeder && motorState === HIGH) {
      const last = pieces.reduce((m, x) => Math.min(m, x.positionUm), Infinity);
      if (last >= c.feeder.spacingUm) {
        const id = this.nextPieceId++;
        pieces.push({ id, positionUm: 0 });
        old.set(id, 0);
        this.record('mechanics', `Alimentador libera peça #${id + 1}`, undefined, true);
      }
    }

    // 6. Sensor publication after mechanics; cannot affect this scan's Ladder.
    const sensorState = this.detect(sensorPower, pieces.map((x) => [old.get(x.id) ?? x.positionUm, x.positionUm]));
    if (sensorState !== prev.sensorState) this.record('sensor', 'Sensor fotoelétrico S1', sensorState, true);

    this.live = {
      tick: this.tick, timeUs: (this.tick + 1) * c.tickPeriodUs, inputs, outputs, timers, counters,
      commands, motorPower, sensorPower, motorState, sensorState, sampledSensor,
      velocityUmPerS: velocity, beltTravelUm: prev.beltTravelUm + travel, pieces, delivered, rungs,
    };
    if (this.keepTrace) this.trace.push(this.live);
    this.tick += 1;
    if (c.ticks !== undefined && this.tick >= c.ticks) this.state = 'completed';
    return true;
  }

  pause(): void { if (this.state === 'running') { this.state = 'paused'; this.record('control', 'Pausado'); } }
  resume(): void { if (this.state === 'paused') { this.state = 'running'; this.record('control', 'Retomado'); } }
}
