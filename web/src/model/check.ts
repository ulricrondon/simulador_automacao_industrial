// Project check run before simulating: finds wiring, program and placement problems and says how to fix them.
import { validateProgram } from '../engine/logic';
import { Simulation } from '../sim/engine';
import { pointReachable } from '../sim/cobot';
import { DEF } from './catalog';
import { ProjectDoc } from './types';

export type Level = 'erro' | 'aviso';
export interface Finding { level: Level; text: string; comp?: string; tab?: 'ladder' | 'props' }

/** Ports that are commonly left unconnected on purpose. */
const OPTIONAL: Record<string, string[]> = {
  cobot: ['in1', 'out1', 'done', 'busy'], vfd: ['freq'], ctrlvalve: ['position'], flowmeter: ['pulse', 'out'],
  robot: ['newPallet', 'placed'], table: ['refill'], motor: ['brake'], elevator: ['limitBottom', 'limitTop'],
  hmi: ['b1', 'b2', 'b3', 'b4', 'l1', 'l2', 'l3', 'l4'], cylinder: ['endExt', 'endRet', 'retract'],
};

const plcEnd = (doc: ProjectDoc, plcId: string, port: string) =>
  doc.wires.filter((w) => (w.a.c === plcId && w.a.p === port) || (w.b.c === plcId && w.b.p === port));

export function checkProject(doc: ProjectDoc): Finding[] {
  const out: Finding[] = [];
  const plc = doc.components.find((c) => c.type === 'plc');
  try { validateProgram(doc.program); } catch (e) {
    out.push({ level: 'erro', text: `Programa Ladder: ${(e as Error).message}`, tab: 'ladder' });
  }
  if (!plc) {
    if (doc.program.rungs.length) out.push({ level: 'erro', text: 'Há programa Ladder, mas nenhum CLP na bancada. Adicione um CLP pela biblioteca.' });
  } else {
    // ladder references vs wiring
    const usedIn = new Map<number, number>(), usedQ = new Map<number, number>(), usedAI = new Map<number, number>();
    doc.program.rungs.forEach((r, ri) => {
      for (const b of r.branches) for (const c of b) {
        if (c.analog) { usedAI.set(c.analog.channel, ri); if (c.analog.ref !== undefined) usedAI.set(c.analog.ref, ri); continue; }
        if (c.compare) continue;
        if (c.bank === 'input' && !usedIn.has(c.signal)) usedIn.set(c.signal, ri);
      }
      if (r.ctu?.reset.bank === 'input' && !usedIn.has(r.ctu.reset.signal)) usedIn.set(r.ctu.reset.signal, ri);
      usedQ.set(r.coil, ri);
    });
    for (const [i, ri] of usedIn) if (!plcEnd(doc, plc.id, `I${i}`).length) {
      out.push({ level: 'aviso', text: `A entrada I${i} é lida no degrau ${ri + 1}, mas nada está ligado nela: ela ficará sempre desligada.`, tab: 'ladder' });
    }
    for (const [i, ri] of usedAI) if (!plcEnd(doc, plc.id, `AI${i}`).length) {
      out.push({ level: 'aviso', text: `A entrada analógica AI${i} é comparada no degrau ${ri + 1}, mas nenhum sensor está ligado nela (valor 0).`, tab: 'ladder' });
    }
    for (let i = 0; i < 8; i++) {
      const wired = plcEnd(doc, plc.id, `Q${i}`);
      if (wired.length && !usedQ.has(i) && !doc.program.rungs.some((r) => r.coil === i)) {
        out.push({ level: 'aviso', text: `A saída Q${i} está ligada a um equipamento, mas nenhum degrau aciona essa saída.`, tab: 'ladder' });
      }
    }
  }
  // unconnected device ports
  for (const c of doc.components) {
    if (c.type === 'plc') continue;
    for (const p of DEF[c.type].ports) {
      if (OPTIONAL[c.type]?.includes(p.id)) continue;
      if (!doc.wires.some((w) => (w.a.c === c.id && w.a.p === p.id) || (w.b.c === c.id && w.b.p === p.id))) {
        out.push({ level: 'aviso', text: `${c.name}: a porta "${p.label}" não está ligada ao CLP.`, comp: c.id, tab: 'props' });
      }
    }
    if (c.type === 'cobot' && c.program) {
      const names = new Set(c.program.points.map((p) => p.name));
      c.program.steps.forEach((s, i) => {
        if (s.op === 'move' && !names.has(s.point)) out.push({ level: 'erro', text: `${c.name}: o passo ${i + 1} usa o ponto "${s.point}", que não existe.`, comp: c.id, tab: 'props' });
      });
      for (const p of c.program.points) if (!pointReachable(p)) out.push({ level: 'erro', text: `${c.name}: o ponto "${p.name}" está fora do alcance do braço.`, comp: c.id, tab: 'props' });
    }
  }
  // duplicated tags make the I/O map ambiguous
  const seen = new Map<string, string>();
  for (const c of doc.components) {
    const tag = c.name.split(' ')[0];
    if (seen.has(tag)) out.push({ level: 'aviso', text: `Dois componentes usam a identificação ${tag}. Renomeie um deles para não confundir o mapa de E/S.`, comp: c.id, tab: 'props' });
    seen.set(tag, c.id);
  }
  // placement: sensors and actuators that act on the nearest equipment
  try {
    const sim = new Simulation(doc);
    for (const i of sim.issues) out.push({ level: 'aviso', text: i.text, comp: i.comp || undefined, tab: 'props' });
  } catch { /* already reported as a program error */ }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'erro' ? -1 : 1));
}
