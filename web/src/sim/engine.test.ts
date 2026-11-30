import { describe, expect, it } from 'vitest';
import { Simulation } from './engine';
import { TEMPLATES } from '../model/projects';
import { parse, serialize } from '../model/file';
import { HIGH, LOW } from '../engine/logic';

const build = (id: string) => TEMPLATES.find((t) => t.id === id)!.build!();
const run = (s: Simulation, seconds: number) => { for (let i = 0; i < Math.round(seconds / s.dt); i++) s.step(); };

describe('project templates', () => {
  it('every ready template survives a .simind round trip and binds all sensors', () => {
    for (const t of TEMPLATES.filter((x) => x.ready)) {
      const d = t.build!();
      expect(parse(serialize(d))).toEqual(d);
      expect(new Simulation(d).issues).toEqual([]);
    }
  });

  it('esteira: B1 starts the belt, sensor counts 5 boxes and the line stops itself', () => {
    const s = new Simulation(build('esteira'));
    s.setOperator('b1', true); run(s, 0.3); s.setOperator('b1', false);
    expect(s.values.get('m1.motor') ?? s.read('m1', 'motor')).toBe(HIGH);
    run(s, 120);
    expect(s.plc!.counters[2].cv).toBe(5);
    expect(s.read('m1', 'motor')).toBe(LOW);
    expect(s.read('h2', 'in')).toBe(HIGH);
  });

  it('esteira: NF stop button halts the belt', () => {
    const s = new Simulation(build('esteira'));
    s.setOperator('b1', true); run(s, 0.2); s.setOperator('b1', false); run(s, 1);
    s.setOperator('b0', true); run(s, 0.2); s.setOperator('b0', false); run(s, 0.2);
    expect(s.read('m1', 'motor')).toBe(LOW);
  });

  it('reservatorio: pump keeps the level between the two float switches', () => {
    const s = new Simulation(build('reservatorio'));
    s.toggleOperator('s1');
    let min = 1, max = 0, starts = 0, prev = LOW as number;
    for (let i = 0; i < Math.round(900 / s.dt); i++) {
      s.step();
      const f = s.tanks.get('r1')!.level / 200;
      if (s.time > 120) { min = Math.min(min, f); max = Math.max(max, f); }
      const q = s.plc!.Q[0];
      if (q === HIGH && prev !== HIGH) starts++;
      prev = q;
    }
    expect(starts).toBeGreaterThanOrEqual(2);
    expect(min).toBeGreaterThan(0.17);
    expect(max).toBeLessThan(0.88);
    // AI is sampled at the start of the scan: it shows the level published by the previous step.
    expect(s.plc!.AI[0]).toBeCloseTo((s.tanks.get('r1')!.prevLevel / 200) * 100, 1);
  });

  it('semaforo: a pedestrian request runs the full timed sequence and returns to green', () => {
    const s = new Simulation(build('semaforo'));
    run(s, 1);
    expect(s.read('sv1', 'green')).toBe(HIGH);
    s.setOperator('b1', true); run(s, 0.2); s.setOperator('b1', false);
    run(s, 2.5); expect(s.read('sv1', 'yellow')).toBe(HIGH);
    run(s, 3); expect(s.read('sv1', 'red')).toBe(HIGH); expect(s.read('sp1', 'green')).toBe(HIGH);
    run(s, 6.5); expect(s.read('sv1', 'green')).toBe(HIGH); expect(s.read('sp1', 'red')).toBe(HIGH);
  });

  it('temperatura: heats to the 58–60 °C band, holds it, then the fan cools the water', () => {
    const s = new Simulation(build('temperatura'));
    s.toggleOperator('s1');
    let reachedAt = -1;
    for (let i = 0; i < Math.round(3600 / s.dt); i++) {
      s.step();
      if (reachedAt < 0 && s.plc!.Q[3] === HIGH) reachedAt = s.time;
    }
    // 150 L, 9 kW, 25 -> 58 °C: about 38 min of simulated time
    expect(reachedAt).toBeGreaterThan(30 * 60);
    expect(reachedAt).toBeLessThan(45 * 60);
    let lo = 100, hi = 0;
    for (let i = 0; i < Math.round(1200 / s.dt); i++) { s.step(); lo = Math.min(lo, s.tanks.get('r1')!.temp); hi = Math.max(hi, s.tanks.get('r1')!.temp); }
    expect(lo).toBeGreaterThan(57.5);
    expect(hi).toBeLessThan(61);
    s.toggleOperator('s2');
    run(s, 600);
    expect(s.read('e1', 'in')).toBe(LOW);
    expect(s.read('vt1', 'in')).toBe(HIGH);
    expect(s.tanks.get('r1')!.temp).toBeLessThan(55);
    expect(Math.abs(Number(s.values.get('tt1.out')) - s.tanks.get('r1')!.temp)).toBeLessThan(0.5);
  });

  it('elevador: calls move the cabin between floors and the floor sensor stops it', () => {
    const s = new Simulation(build('elevador'));
    const e = () => s.elevators.get('el1')!;
    run(s, 0.5);
    expect(s.read('h1', 'in')).toBe(HIGH);
    s.setOperator('b2', true); run(s, 0.2); s.setOperator('b2', false);
    run(s, 2); expect(e().dir).toBe(1); expect(s.read('h3', 'in')).toBe(HIGH);
    run(s, 6);
    expect(Math.abs(e().pos - 1.5)).toBeLessThan(0.011);
    expect(e().dir).toBe(0);
    expect(s.read('h2', 'in')).toBe(HIGH);
    s.setOperator('b1', true); run(s, 0.2); s.setOperator('b1', false);
    run(s, 8);
    expect(Math.abs(e().pos)).toBeLessThan(0.011);
    expect(s.read('h1', 'in')).toBe(HIGH);
  });

  it('elevador: without the 2nd-floor sensor the top limit switch stops the motor', () => {
    const d = build('elevador');
    d.wires = d.wires.filter((w) => w.a.p !== 'floor2');
    const s = new Simulation(d);
    s.setOperator('b2', true); run(s, 0.2); s.setOperator('b2', false);
    run(s, 12);
    const e = s.elevators.get('el1')!;
    expect(e.pos).toBeGreaterThan(1.5 + 0.02);
    expect(e.pos).toBeLessThan(1.5 + 0.05);
    expect(s.read('el1', 'up')).toBe(LOW);
  });

  it('vazao: the valve settles the flow in the 56–64 L/min band and pulses count the flow', () => {
    const s = new Simulation(build('vazao'));
    s.setOperator('b1', true); run(s, 0.2); s.setOperator('b1', false);
    run(s, 40);
    let lo = 999, hi = 0, maxCv = 0;
    for (let i = 0; i < Math.round(61 / s.dt); i++) {
      s.step();
      const q = s.pumps.get('p1')!.q;
      lo = Math.min(lo, q); hi = Math.max(hi, q);
      maxCv = Math.max(maxCv, s.plc!.counters[5].cv);
    }
    expect(lo).toBeGreaterThan(54);
    expect(hi).toBeLessThan(66);
    expect(s.read('h2', 'in')).toBe(HIGH);
    expect(maxCv).toBeGreaterThan(53);
    expect(maxCv).toBeLessThan(67);
    s.setOperator('b0', true); run(s, 0.2); s.setOperator('b0', false); run(s, 5);
    expect(s.pumps.get('p1')!.q).toBeLessThan(1);
  });

  it('velocidade: the drive follows the reference, a new setpoint and a load step', () => {
    const s = new Simulation(build('velocidade'));
    const rpm = () => s.motors.get('m1')!.rpm;
    s.toggleOperator('s1');
    run(s, 20);
    expect(Math.abs(rpm() - 900)).toBeLessThan(25);
    expect(s.read('h1', 'in')).toBe(HIGH);
    s.bumpPot('rp1'); // 1200 rpm
    run(s, 15);
    expect(Math.abs(rpm() - 1200)).toBeLessThan(25);
    s.toggleOperator('s2'); // brake: slip rises, speed drops, controller raises frequency
    run(s, 0.5);
    expect(rpm()).toBeLessThan(1170);
    run(s, 10);
    expect(Math.abs(rpm() - 1200)).toBeLessThan(25);
    expect(s.drives.get('u1')!.f).toBeGreaterThan(42);
    s.toggleOperator('s1');
    run(s, 25);
    expect(rpm()).toBeLessThan(1);
  });

  it('paletizacao: the robot stacks a full pallet, the line waits, and a pallet swap restarts it', () => {
    const s = new Simulation(build('paletizacao'));
    expect(s.issues).toEqual([]);
    s.toggleOperator('s1');
    let firstAt = -1;
    for (let i = 0; i < Math.round(240 / s.dt); i++) {
      s.step();
      if (firstAt < 0 && s.pallets.get('pl1')!.count === 1) firstAt = s.time;
    }
    expect(firstAt).toBeGreaterThan(0);
    expect(s.pallets.get('pl1')!.count).toBe(12);
    expect(s.plc!.counters[2].cv).toBe(12);
    expect(s.read('h1', 'in')).toBe(HIGH);
    expect(s.read('m1', 'motor')).toBe(LOW);
    expect(s.robots.get('rb1')!.busy).toBe(false);
    s.setOperator('b1', true); run(s, 0.3); s.setOperator('b1', false);
    run(s, 0.5);
    expect(s.pallets.get('pl1')!.count).toBe(0);
    expect(s.plc!.counters[2].cv).toBe(0);
    run(s, 30);
    expect(s.pallets.get('pl1')!.count).toBeGreaterThan(0);
  });

  it('paletizacao: every target of the cycle is inside the arm reach', async () => {
    const { solveArm } = await import('./robot');
    const s = new Simulation(build('paletizacao'));
    const rb = s.comp('rb1')!;
    s.toggleOperator('s1');
    let worst = true;
    for (let i = 0; i < Math.round(120 / s.dt); i++) {
      s.step();
      const r = s.robots.get('rb1')!;
      const dx = r.tool[0] - rb.pos[0], dz = r.tool[2] - rb.pos[2];
      const c = Math.cos(rb.rot), si = Math.sin(rb.rot);
      if (!solveArm(c * dx - si * dz, r.tool[1], si * dx + c * dz).reachable) worst = false;
    }
    expect(worst).toBe(true);
  });

  it('cobot: the taught program moves the 4 table boxes to the conveyor, then waits for a refill', () => {
    const s = new Simulation(build('cobot'));
    expect(s.issues).toEqual([]);
    expect(s.looseBoxes).toHaveLength(4);
    s.toggleOperator('s1');
    run(s, 2);
    expect(s.cobots.get('cb1')!.running).toBe(true);
    let done = -1;
    for (let i = 0; i < Math.round(120 / s.dt) && done < 0; i++) { s.step(); if (s.plc!.Q[3] === HIGH) done = s.time; }
    expect(done).toBeGreaterThan(0);
    expect(s.cobots.get('cb1')!.status).toBe('Programa concluído');
    expect(s.looseBoxes).toHaveLength(0);
    run(s, 15);
    expect(s.plc!.counters[2].cv).toBe(4);
    expect(s.cobots.get('cb1')!.running).toBe(false);
    s.setOperator('b1', true); run(s, 0.3); s.setOperator('b1', false);
    run(s, 1);
    expect(s.looseBoxes).toHaveLength(4);
    expect(s.cobots.get('cb1')!.running).toBe(true);
  });

  it('cobot: every taught point is reachable and a missing point stops the program with a message', async () => {
    const { pointReachable } = await import('./cobot');
    const d = build('cobot');
    const cb = d.components.find((c) => c.id === 'cb1')!;
    for (const p of cb.program!.points) expect(pointReachable(p)).toBe(true);
    cb.program!.steps[1] = { op: 'move', point: 'NaoExiste', speed: 50 };
    const s = new Simulation(d);
    s.toggleOperator('s1');
    run(s, 5);
    expect(s.cobots.get('cb1')!.running).toBe(false);
    expect(s.cobots.get('cb1')!.status).toContain('NaoExiste');
  });

  it('cobot: a released box falls and stacks on top of another one', () => {
    const d = build('cobot');
    const cb = d.components.find((c) => c.id === 'cb1')!;
    cb.program = {
      loop: false,
      points: [
        { name: 'A', x: -0.45, y: -0.75, z: 1.2, rz: 0 }, { name: 'PA', x: -0.45, y: -0.75, z: 0.99, rz: 0 },
        { name: 'B', x: 0.45, y: -0.75, z: 1.4, rz: 0 },
      ],
      steps: [{ op: 'move', point: 'A', speed: 80 }, { op: 'move', point: 'PA', speed: 30 }, { op: 'grip' }, { op: 'move', point: 'B', speed: 80 }, { op: 'release' }, { op: 'wait', seconds: 1 }],
    };
    const s = new Simulation(d);
    s.toggleOperator('s1');
    run(s, 12);
    const tops = s.looseBoxes.map((b) => Math.round((b.pos[1] + 0.12) * 100) / 100).sort();
    expect(s.looseBoxes).toHaveLength(4);
    expect(tops).toContain(1.23); // 0.75 table + 2 boxes of 0.24
    expect(s.looseBoxes.every((b) => b.resting)).toBe(true);
  });

  it('separacao: blue and metal boxes are diverted, only brown ones reach the end', () => {
    const s = new Simulation(build('separacao'));
    expect(s.issues).toEqual([]);
    s.setOperator('ihm:b1', true); run(s, 0.2); s.setOperator('ihm:b1', false);
    run(s, 70);
    const c = s.plc!.counters;
    expect(c[3].cv).toBeGreaterThan(3); // blue seen
    expect(c[4].cv).toBeGreaterThan(1); // metal seen
    expect(s.cylinders.get('cl1')!.ejected).toBe(c[3].cv);
    expect(s.cylinders.get('cl2')!.ejected).toBe(c[4].cv);
    expect(s.looseBoxes.every((b) => b.kind !== 'parda')).toBe(true);
    expect(c[5].cv).toBeGreaterThan(3); // brown boxes reached the end
    // emergency stops the line and resets the run memory
    s.toggleOperator('em1'); run(s, 0.3);
    expect(s.read('m1', 'motor')).toBe(LOW);
    expect(s.read('ihm', 'l4')).toBe(HIGH);
  });

  it('sequencia: one start runs A+ B+ B- A- in order and counts one cycle', () => {
    const s = new Simulation(build('sequencia'));
    const pos = () => [s.cylinders.get('ca')!.pos, s.cylinders.get('cb')!.pos];
    const order: string[] = [];
    let last = '';
    s.setOperator('ihm:b1', true); run(s, 0.2); s.setOperator('ihm:b1', false);
    for (let i = 0; i < Math.round(6 / s.dt); i++) {
      s.step();
      const [a, b] = pos();
      const st = `${a > 0.98 ? 'A1' : a < 0.02 ? 'A0' : 'A~'} ${b > 0.98 ? 'B1' : b < 0.02 ? 'B0' : 'B~'}`;
      if (!st.includes('~') && st !== last) { order.push(st); last = st; }
    }
    expect(order).toEqual(['A1 B0', 'A1 B1', 'A1 B0', 'A0 B0']); // A+ B+ B- A-
    expect(s.plc!.counters[3].cv).toBe(1);
  });

  it('is deterministic', () => {
    const go = () => { const s = new Simulation(build('esteira')); s.setOperator('b1', true); run(s, 0.2); s.setOperator('b1', false); run(s, 30); return JSON.stringify([...s.conveyors.values()]); };
    expect(go()).toBe(go());
  });
});
