import { HIGH, LOW, Program } from './logic';
import { ConveyorConfig } from './conveyor';

/** examples/reference-conveyor.json, translated 1:1 (used as golden test of the port). */
export const referenceProgram: Program = {
  inputCount: 2, outputCount: 2,
  rungs: [
    {
      id: '09b84a1f', coil: 0, tonUs: 2000,
      branches: [
        [{ bank: 'input', signal: 0 }, { bank: 'input', signal: 1, nc: true },
          { bank: 'input', signal: 0, compare: { counterCoil: 1, op: '<', constant: 1 } }],
        [{ bank: 'input', signal: 0 }, { bank: 'output', signal: 0 },
          { bank: 'input', signal: 0, compare: { counterCoil: 1, op: '<', constant: 1 } }],
      ],
    },
    {
      id: 'b0000001', coil: 1,
      branches: [[{ bank: 'input', signal: 1 }]],
      ctu: { pv: 1, reset: { bank: 'input', signal: 0, nc: true } },
    },
  ],
};
export const referenceConfig: ConveyorConfig = {
  tickPeriodUs: 1000, ticks: 12, lengthUm: 100, speedUmPerS: 10000, pieceLengthUm: 10,
  sensorBeginUm: 25, sensorEndUm: 30, endBehavior: 'stop', initialPieces: [0],
  commands: { CMD: { input: 0, initial: LOW } }, sensorInput: 1, motorOutput: 0,
  events: [{ tick: 1, sequence: 0, target: { kind: 'command', name: 'CMD' }, value: HIGH }],
};

// ---------------------------------------------------------------------------------------------
// Showcase scenario: packaging line with a 4 m belt, feeder, photoelectric counter and batch stop.
// I0 START (momentary)  I1 STOP (momentary)  I2 SENSOR S1  I3 RESET counter
// O0 MOTOR M1  O1 CTU C1  O2 RUN latch  O3 pre-start beacon  O4 batch complete lamp
export const BATCH_SIZE = 6;
export const lineProgram: Program = {
  inputCount: 4, outputCount: 5,
  rungs: [
    {
      id: 'run', label: 'Selo de marcha', coil: 2,
      branches: [
        [{ bank: 'input', signal: 0 }, { bank: 'input', signal: 1, nc: true },
          { bank: 'input', signal: 0, compare: { counterCoil: 1, op: '<', constant: BATCH_SIZE } }],
        [{ bank: 'output', signal: 2 }, { bank: 'input', signal: 1, nc: true },
          { bank: 'input', signal: 0, compare: { counterCoil: 1, op: '<', constant: BATCH_SIZE } }],
      ],
    },
    {
      id: 'motor', label: 'Partida temporizada', coil: 0, tonUs: 1_500_000,
      branches: [[{ bank: 'output', signal: 2 }]],
    },
    {
      id: 'beacon', label: 'Alerta de partida', coil: 3,
      branches: [[{ bank: 'output', signal: 2 }, { bank: 'output', signal: 0, nc: true }]],
    },
    {
      id: 'count', label: 'Contagem de peças', coil: 1,
      branches: [[{ bank: 'input', signal: 2 }]],
      ctu: { pv: BATCH_SIZE, reset: { bank: 'input', signal: 3 } },
    },
    {
      id: 'batch', label: 'Lote completo', coil: 4,
      branches: [[{ bank: 'input', signal: 0, compare: { counterCoil: 1, op: '>=', constant: BATCH_SIZE } }]],
    },
  ],
};

export const LENGTH_UM = 4_000_000;
export const lineConfig: ConveyorConfig = {
  tickPeriodUs: 10_000, lengthUm: LENGTH_UM, speedUmPerS: 450_000, pieceLengthUm: 320_000,
  sensorBeginUm: 2_900_000, sensorEndUm: 2_960_000, endBehavior: 'drop', initialPieces: [],
  feeder: { spacingUm: 820_000 },
  commands: {
    START: { input: 0, initial: LOW }, STOP: { input: 1, initial: LOW }, RESET: { input: 3, initial: LOW },
  },
  sensorInput: 2, motorOutput: 0,
};

export const signalNames = {
  inputs: ['I0 START', 'I1 STOP', 'I2 SENSOR S1', 'I3 RESET'],
  outputs: ['O0 MOTOR M1', 'O1 CTU C1', 'O2 MARCHA', 'O3 ALERTA', 'O4 LOTE OK'],
};
