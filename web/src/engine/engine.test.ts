import { describe, expect, it } from 'vitest';
import { ConveyorSession } from './conveyor';
import { FAULT, HIGH, LOW, UNDEFINED } from './logic';
import { referenceConfig, referenceProgram, lineConfig, lineProgram, BATCH_SIZE } from './scenarios';

const run = (cfg = referenceConfig) => {
  const s = new ConveyorSession(referenceProgram, cfg);
  while (s.step()) { /* run to horizon */ }
  return s;
};

// Same expectations as tests/reference_acceptance_test.cpp (C++ golden sequence).
describe('port matches C++ reference-conveyor golden trace', () => {
  it('PhysicalGoldenSequenceHasOneRealSensorPassage', () => {
    const r = run();
    const positions = [0, 0, 0, 10, 20, 30, 30, 30, 30, 30, 30, 30];
    const elapsed = [0, 0, 1000, 2000, 2000, 2000, 0, 0, 0, 0, 0, 0];
    expect(r.trace).toHaveLength(12);
    r.trace.forEach((s, i) => {
      expect(s.pieces[0].positionUm).toBe(positions[i]);
      expect(s.timeUs).toBe((i + 1) * 1000);
      expect(s.timers[0].elapsedUs).toBe(elapsed[i]);
      expect(s.outputs[0]).toBe(i >= 3 && i <= 5 ? HIGH : LOW);
      expect(s.counters[1].cv).toBe(i >= 5 ? 1 : 0);
      expect(s.sensorState).toBe(i === 4 || i === 5 ? HIGH : LOW);
      expect(s.sampledSensor).toBe(i === 5 || i === 6 ? HIGH : LOW);
    });
    expect(r.events.filter((e) => e.phase === 'sensor' && e.state === HIGH)).toHaveLength(1);
    expect(r.trace[6].timers[0].q).toBe(LOW);
    expect(r.trace[6].timers[0].active).toBe(false);
  });

  it('SensorCountRespectsPhaseBoundary', () => {
    const r = run();
    const high = r.events.find((e) => e.phase === 'sensor' && e.state === HIGH)!;
    expect(high.tick).toBe(4);
    expect(high.timeUs).toBe(5000);
    expect(r.trace[5].outputs[0]).toBe(HIGH);
    expect(r.trace[6].outputs[0]).toBe(LOW);
  });

  it('InvalidSensorPowerPropagatesWithDocumentedDelay', () => {
    for (const bad of [UNDEFINED, FAULT] as const) {
      const r = run({ ...referenceConfig, events: [...referenceConfig.events!, { tick: 2, sequence: 1, target: { kind: 'sensor_power' }, value: bad }] });
      expect(r.trace[2].sensorState).toBe(bad);
      expect(r.trace[3].sampledSensor).toBe(bad);
      expect(r.trace[3].counters[1].q).toBe(bad);
      expect(r.trace.at(-1)!.pieces[0].positionUm).toBe(0);
    }
  });

  it('MotorFaultStopsMotionAndMechanicalLimitRemainsBounded', () => {
    const fault = run({ ...referenceConfig, events: [...referenceConfig.events!, { tick: 4, sequence: 1, target: { kind: 'motor_power' }, value: FAULT }] });
    expect(fault.trace[4].motorState).toBe(FAULT);
    expect(fault.trace.at(-1)!.pieces[0].positionUm).toBe(10);
    const limited = run({ ...referenceConfig, lengthUm: 30 });
    expect(limited.trace.at(-1)!.pieces[0].positionUm).toBe(20);
  });

  it('is deterministic across runs', () => {
    expect(JSON.stringify(run().trace)).toBe(JSON.stringify(run().trace));
  });
});

describe('packaging line scenario', () => {
  it('starts after TON, counts a full batch and stops by itself', () => {
    const s = new ConveyorSession(lineProgram, lineConfig, { keepTrace: false });
    s.push({ kind: 'command', name: 'START' }, HIGH);
    s.step();
    s.push({ kind: 'command', name: 'START' }, LOW);
    for (let i = 0; i < 149; i++) s.step();
    expect(s.current.outputs[3]).toBe(HIGH); // beacon during pre-start delay
    for (let i = 0; i < 6000 && s.current.outputs[4] !== HIGH; i++) s.step();
    expect(s.current.counters[1].cv).toBe(BATCH_SIZE);
    for (let i = 0; i < 5; i++) s.step();
    expect(s.current.outputs[0]).toBe(LOW);
    expect(s.current.velocityUmPerS).toBe(0);
  });
});
