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
export interface Rung {
  id: string;
  label?: string;
  coil: number;
  branches: Contact[][]; // branches = OR, contacts inside a branch = AND
  tonUs?: number;
  ctu?: CtuConfig;
}
export interface Program { inputCount: number; outputCount: number; rungs: Rung[] }

export interface TimerState { elapsedUs: number; active: boolean; q: DS }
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
  const coils = new Set<number>();
  for (const r of p.rungs) {
    if (r.coil < 0 || r.coil >= p.outputCount) throw new Error(`coil ${r.coil} out of range`);
    if (coils.has(r.coil)) throw new Error(`multiple writers for coil ${r.coil}`);
    coils.add(r.coil);
    if (r.ctu && r.tonUs !== undefined) throw new Error('TON/CTU combination not allowed');
    if (!r.branches.length || r.branches.some((b) => !b.length)) throw new Error('empty branch');
    for (const b of r.branches) for (const c of b) {
      if (c.analog) {
        if (c.analog.channel < 0 || !Number.isFinite(c.analog.value)) throw new Error('invalid analog comparison');
        continue;
      }
      if (c.compare) {
        const target = p.rungs.find((x) => x.coil === c.compare!.counterCoil);
        if (!target?.ctu) throw new Error('comparison references a non-CTU coil');
        continue;
      }
      const max = c.bank === 'input' ? p.inputCount : p.outputCount;
      if (c.signal < 0 || c.signal >= max) throw new Error('contact out of range');
    }
  }
}

/**
 * One PLC scan. All rungs read the same input image, the previous output image and the
 * previous counter image, then coils are published together (rung order cannot matter).
 */
export function scanLadder(
  p: Program, inputs: DS[], prevOutputs: DS[], timers: TimerState[], counters: CounterState[],
  periodUs: number, trace?: RungTrace[], analog: number[] = [],
): DS[] {
  const prevCounters = counters.map((c) => ({ ...c }));
  const outputs: DS[] = new Array(p.outputCount).fill(LOW);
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
    if (rung.ctu) {
      const r = rung.ctu.reset;
      let reset = read(r);
      if (r.nc) reset = invert(reset);
      counters[rung.coil] = updateCtu(counters[rung.coil], powered, reset, rung.ctu.pv);
      powered = counters[rung.coil].q;
    }
    outputs[rung.coil] = powered;
    if (trace) trace[ri] = { contacts: contactStates, branches: branchStates, logic, out: powered };
  });
  return outputs;
}
