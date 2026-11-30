// Port of sim_core (C++) four-valued logic, Ladder scan, TON and CTU.
// Pure functions: no DOM, no wall clock, no randomness.

export const LOW = 0, HIGH = 1, UNDEFINED = 2, FAULT = 3;
export type DS = typeof LOW | typeof HIGH | typeof UNDEFINED | typeof FAULT;
export const dsName = (v: DS) => (['LOW', 'HIGH', 'UNDEFINED', 'FAULT'] as const)[v];

export function invert(v: DS): DS {
  return v === LOW ? HIGH : v === HIGH ? LOW : v;
}
export function series(a: DS, b: DS): DS {
  if (a === FAULT || b === FAULT) return FAULT;
  if (a === LOW || b === LOW) return LOW;
  if (a === UNDEFINED || b === UNDEFINED) return UNDEFINED;
  return HIGH;
}
export function parallel(a: DS, b: DS): DS {
  if (a === FAULT || b === FAULT) return FAULT;
  if (a === HIGH || b === HIGH) return HIGH;
  if (a === UNDEFINED || b === UNDEFINED) return UNDEFINED;
  return LOW;
}

export type Bank = 'input' | 'output';
export type CompareOp = '==' | '!=' | '<' | '<=' | '>' | '>=';
export interface Comparison { counterCoil: number; op: CompareOp; constant: number }
/**
 * Compares an analog input (engineering units, e.g. °C or rpm) with a constant, or — when
 * `ref` is set — with another analog input plus `value` as an offset (AI0 < AI1 - 20).
 */
export interface AnalogComparison { channel: number; op: CompareOp; value: number; ref?: number }
export interface Contact { bank: Bank; signal: number; nc?: boolean; compare?: Comparison; analog?: AnalogComparison }

export function compareValues(v: number, op: CompareOp, k: number): boolean {
  return op === '==' ? v === k : op === '!=' ? v !== k : op === '<' ? v < k : op === '<=' ? v <= k : op === '>' ? v > k : v >= k;
}
export interface CtuConfig { pv: number; reset: Contact }
export interface CtdConfig { pv: number; load: Contact }
export interface Rung {
  id: string;
  label?: string;
  coil: number;
  branches: Contact[][]; // branches = OR, contacts inside a branch = AND
  tonUs?: number; // on-delay timer
  tofUs?: number; // off-delay timer
  tpUs?: number; // pulse timer
  ctu?: CtuConfig; // count up
  ctd?: CtdConfig; // count down
  /** latch instructions: several rungs may SET/RESET the same coil; the last one in the scan wins */
  mode?: 'set' | 'reset';
}
/** Which function block a rung ends with. */
export function rungKind(r: Rung): 'coil' | 'set' | 'reset' | 'ton' | 'tof' | 'tp' | 'ctu' | 'ctd' {
  if (r.mode) return r.mode;
  if (r.tonUs !== undefined) return 'ton';
  if (r.tofUs !== undefined) return 'tof';
  if (r.tpUs !== undefined) return 'tp';
  if (r.ctu) return 'ctu';
  if (r.ctd) return 'ctd';
  return 'coil';
}
export interface Program { inputCount: number; outputCount: number; rungs: Rung[] }

export interface TimerState { elapsedUs: number; active: boolean; q: DS; in?: boolean }
export interface CounterState { cv: number; armed: boolean; q: DS }
export const newTimer = (): TimerState => ({ elapsedUs: 0, active: false, q: LOW });
export const newCounter = (): CounterState => ({ cv: 0, armed: false, q: LOW });

/** Per-rung evaluation detail, used only for live visualization. */
export interface RungTrace { contacts: DS[][]; branches: DS[]; logic: DS; out: DS }

export function updateCtu(state: CounterState, cu: DS, reset: DS, pv: number): CounterState {
  if (reset === HIGH) return newCounter();
  if (reset !== LOW || (cu !== LOW && cu !== HIGH)) {
    return { cv: state.cv, armed: false, q: reset === FAULT || cu === FAULT ? FAULT : UNDEFINED };
  }
  let cv = state.cv;
  if (cu === HIGH && state.armed) cv += 1;
  return { cv, armed: cu === LOW, q: cv >= pv ? HIGH : LOW };
}

export function evaluateComparison(counter: CounterState, c: Comparison): DS {
  if (counter.q === FAULT || counter.q === UNDEFINED) return counter.q;
  const v = counter.cv, k = c.constant;
  const r = c.op === '==' ? v === k : c.op === '!=' ? v !== k : c.op === '<' ? v < k
    : c.op === '<=' ? v <= k : c.op === '>' ? v > k : v >= k;
  return r ? HIGH : LOW;
}

export function validateProgram(p: Program): void {
  const writers = new Map<number, Rung[]>();
  for (const r of p.rungs) {
    if (r.coil < 0 || r.coil >= p.outputCount) throw new Error(`a saída Q${r.coil} não existe`);
    writers.set(r.coil, [...(writers.get(r.coil) ?? []), r]);
    const blocks = [r.tonUs !== undefined, r.tofUs !== undefined, r.tpUs !== undefined, !!r.ctu, !!r.ctd, !!r.mode].filter(Boolean).length;
    if (blocks > 1) throw new Error('um degrau só pode terminar em uma função (bobina, SET, RESET, temporizador ou contador)');
    if (!r.branches.length || r.branches.some((b) => !b.length)) throw new Error('há um ramo vazio');
    for (const b of r.branches) for (const c of b) {
      if (c.analog) {
        if (c.analog.channel < 0 || !Number.isFinite(c.analog.value)) throw new Error('invalid analog comparison');
        continue;
      }
      if (c.compare) {
        const target = p.rungs.find((x) => x.coil === c.compare!.counterCoil);
        if (!target?.ctu && !target?.ctd) throw new Error(`a comparação usa Q${c.compare.counterCoil}, que não é um contador`);
        continue;
      }
      const max = c.bank === 'input' ? p.inputCount : p.outputCount;
      if (c.signal < 0 || c.signal >= max) throw new Error('um contato usa um borne que não existe');
    }
  }
  for (const [coil, rs] of writers) {
    if (rs.length > 1 && !rs.every((r) => r.mode)) {
      throw new Error(`a saída Q${coil} é escrita por mais de um degrau; use SET/RESET para isso`);
    }
  }
}

/**
 * One PLC scan. All rungs read the same input image, the previous output image and the
 * previous counter image, then coils are published together. Rung order only matters for SET/RESET
 * of the same coil (the last one wins, as in a real PLC).
 */
export function scanLadder(
  p: Program, inputs: DS[], prevOutputs: DS[], timers: TimerState[], counters: CounterState[],
  periodUs: number, trace?: RungTrace[], analog: number[] = [],
): DS[] {
  const prevCounters = counters.map((c) => ({ ...c }));
  const outputs: DS[] = new Array(p.outputCount).fill(LOW);
  // latched coils keep their previous state unless a SET or RESET rung acts this scan
  for (const r of p.rungs) if (r.mode) outputs[r.coil] = prevOutputs[r.coil] === HIGH ? HIGH : LOW;
  const read = (c: Contact): DS => (c.bank === 'input' ? inputs[c.signal] : prevOutputs[c.signal]);
  p.rungs.forEach((rung, ri) => {
    let powered: DS = LOW;
    const contactStates: DS[][] = [];
    const branchStates: DS[] = [];
    for (const branch of rung.branches) {
      let closed: DS = HIGH;
      const row: DS[] = [];
      for (const c of branch) {
        const v = c.analog ? (compareValues(analog[c.analog.channel] ?? 0, c.analog.op,
            (c.analog.ref !== undefined ? analog[c.analog.ref] ?? 0 : 0) + c.analog.value) ? HIGH : LOW)
          : c.compare ? evaluateComparison(prevCounters[c.compare.counterCoil], c.compare)
          : c.nc ? invert(read(c)) : read(c);
        row.push(v);
        closed = series(closed, v);
      }
      contactStates.push(row);
      branchStates.push(closed);
      powered = parallel(powered, closed);
    }
    const logic = powered;
    if (rung.tonUs !== undefined) {
      const preset = rung.tonUs;
      const t = timers[rung.coil];
      if (powered !== HIGH) timers[rung.coil] = { elapsedUs: 0, active: false, q: powered };
      else {
        let { elapsedUs, active } = t;
        if (!active) { elapsedUs = 0; active = true; }
        else elapsedUs += Math.min(periodUs, preset - Math.min(preset, elapsedUs));
        timers[rung.coil] = { elapsedUs, active, q: elapsedUs >= preset ? HIGH : LOW };
      }
      powered = timers[rung.coil].q;
    }
    if (rung.tofUs !== undefined) {
      // off-delay: follows the input on, stays on for the preset after the input drops
      const preset = rung.tofUs;
      const t = timers[rung.coil];
      if (powered === HIGH) timers[rung.coil] = { elapsedUs: 0, active: true, q: HIGH };
      else if (t.active) {
        const elapsedUs = t.elapsedUs + periodUs;
        timers[rung.coil] = elapsedUs >= preset ? { elapsedUs: preset, active: false, q: LOW } : { elapsedUs, active: true, q: HIGH };
      } else timers[rung.coil] = { elapsedUs: 0, active: false, q: LOW };
      powered = timers[rung.coil].q;
    }
    if (rung.tpUs !== undefined) {
      // pulse: a rising edge starts a fixed-length pulse that ignores the input meanwhile
      const preset = rung.tpUs;
      const t = timers[rung.coil];
      const on = powered === HIGH;
      let { elapsedUs, active } = t;
      if (!active && on && !t.in) { active = true; elapsedUs = 0; }
      else if (active) elapsedUs += periodUs;
      if (active && elapsedUs >= preset) { active = false; elapsedUs = preset; }
      timers[rung.coil] = { elapsedUs, active, q: active ? HIGH : LOW, in: on };
      powered = timers[rung.coil].q;
    }
    if (rung.ctu) {
      const r = rung.ctu.reset;
      let reset = read(r);
      if (r.nc) reset = invert(reset);
      counters[rung.coil] = updateCtu(counters[rung.coil], powered, reset, rung.ctu.pv);
      powered = counters[rung.coil].q;
    }
    if (rung.ctd) {
      // count down from PV (loaded by LD); Q is on when the count reaches zero
      const l = rung.ctd.load;
      let load = read(l);
      if (l.nc) load = invert(load);
      const st = counters[rung.coil];
      let cv = st.cv;
      if (load === HIGH) cv = rung.ctd.pv;
      else if (powered === HIGH && st.armed && cv > 0) cv -= 1;
      counters[rung.coil] = { cv, armed: load !== HIGH && powered === LOW, q: cv <= 0 ? HIGH : LOW };
      powered = counters[rung.coil].q;
    }
    if (rung.mode === 'set') { if (powered === HIGH) outputs[rung.coil] = HIGH; }
    else if (rung.mode === 'reset') { if (powered === HIGH) outputs[rung.coil] = LOW; }
    else outputs[rung.coil] = powered;
    if (trace) trace[ri] = { contacts: contactStates, branches: branchStates, logic, out: rung.mode ? powered : outputs[rung.coil] };
  });
  return outputs;
}
