import { describe, expect, it } from 'vitest';
import { DS, HIGH, LOW, Program, newCounter, newTimer, scanLadder, validateProgram } from './logic';

const run = (p: Program, seq: DS[][], period = 100_000) => {
  let q: DS[] = new Array(p.outputCount).fill(LOW);
  const timers = Array.from({ length: p.outputCount }, newTimer), counters = Array.from({ length: p.outputCount }, newCounter);
  return seq.map((I) => (q = scanLadder(p, I, q, timers, counters, period)));
};
const prog = (rungs: Program['rungs']): Program => ({ inputCount: 2, outputCount: 2, rungs });

describe('new Ladder instructions', () => {
  it('SET and RESET latch a coil; several rungs may write it', () => {
    const p = prog([
      { id: 's', coil: 0, mode: 'set', branches: [[{ bank: 'input', signal: 0 }]] },
      { id: 'r', coil: 0, mode: 'reset', branches: [[{ bank: 'input', signal: 1 }]] },
    ]);
    validateProgram(p);
    const out = run(p, [[LOW, LOW], [HIGH, LOW], [LOW, LOW], [LOW, HIGH], [LOW, LOW]]).map((q) => q[0]);
    expect(out).toEqual([LOW, HIGH, HIGH, LOW, LOW]);
  });

  it('a coil and a SET on the same output is rejected', () => {
    expect(() => validateProgram(prog([
      { id: 'a', coil: 0, branches: [[{ bank: 'input', signal: 0 }]] },
      { id: 'b', coil: 0, mode: 'set', branches: [[{ bank: 'input', signal: 1 }]] },
    ]))).toThrow(/SET\/RESET/);
  });

  it('TOF keeps the output on for the preset after the input drops', () => {
    const p = prog([{ id: 't', coil: 0, tofUs: 300_000, branches: [[{ bank: 'input', signal: 0 }]] }]);
    const out = run(p, [[HIGH, LOW], [LOW, LOW], [LOW, LOW], [LOW, LOW], [LOW, LOW]]).map((q) => q[0]);
    expect(out).toEqual([HIGH, HIGH, HIGH, LOW, LOW]);
  });

  it('TP gives one fixed pulse per rising edge', () => {
    const p = prog([{ id: 't', coil: 0, tpUs: 200_000, branches: [[{ bank: 'input', signal: 0 }]] }]);
    const out = run(p, [[HIGH, LOW], [HIGH, LOW], [HIGH, LOW], [HIGH, LOW], [LOW, LOW], [HIGH, LOW]]).map((q) => q[0]);
    expect(out).toEqual([HIGH, HIGH, LOW, LOW, LOW, HIGH]);
  });

  it('CTD loads PV and counts down to zero', () => {
    const p = prog([{ id: 'c', coil: 0, ctd: { pv: 2, load: { bank: 'input', signal: 1 } }, branches: [[{ bank: 'input', signal: 0 }]] }]);
    const out = run(p, [[LOW, HIGH], [LOW, LOW], [HIGH, LOW], [LOW, LOW], [HIGH, LOW]]).map((q) => q[0]);
    expect(out).toEqual([LOW, LOW, LOW, LOW, HIGH]);
  });
});
