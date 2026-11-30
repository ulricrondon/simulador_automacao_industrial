import { useMemo, useState } from 'react';
import { actions, useStore } from '../store';
import { Sample } from '../sim/engine';
import { Channel, Scope } from './Scope';
import { wiredName } from './Inspector';
import { analogInfo } from './LadderEditor';
import { portDef } from '../model/catalog';

const IN = ['#1d5fd1', '#0e7490', '#2563eb', '#0369a1', '#1e40af', '#155e75', '#3b82f6', '#0284c7'];
const OUT = ['#d9480f', '#b45309', '#c2410c', '#a16207', '#dc2626', '#ea580c', '#92400e', '#e11d48'];

export function SignalPanel() {
  const { doc, runner, signalsOpen } = useStore();
  const plc = doc.components.find((c) => c.type === 'plc');
  const channels = useMemo(() => {
    if (!plc) return [];
    const ch: Channel<Sample>[] = [];
    for (let i = 0; i < 8; i++) {
      const n = wiredName(doc, plc.id, `I${i}`);
      if (n) ch.push({ label: `I${i} ${n}`, kind: 'digital', color: IN[i], get: (s) => s.I[i] });
    }
    for (let i = 0; i < 8; i++) {
      const n = wiredName(doc, plc.id, `Q${i}`);
      const used = doc.program.rungs.some((r) => r.coil === i);
      if (n || used) ch.push({ label: `Q${i} ${n ?? 'memória'}`, kind: 'digital', color: OUT[i], get: (s) => s.Q[i] });
    }
    for (let i = 0; i < 2; i++) {
      const n = wiredName(doc, plc.id, `AI${i}`);
      if (!n) continue;
      const w = doc.wires.find((x) => (x.a.c === plc.id && x.a.p === `AI${i}`) || (x.b.c === plc.id && x.b.p === `AI${i}`))!;
      const end = w.a.c === plc.id ? w.b : w.a;
      const pd = portDef(doc.components.find((x) => x.id === end.c)!.type, end.p);
      const [lo, hi] = pd?.range ?? [0, 100];
      const unit = analogInfo(doc, i).unit;
      ch.push({ label: `AI${i} ${n}`, kind: 'analog', color: '#7c3aed', get: (s) => (s.AI[i] - lo) / (hi - lo), value: (s) => `${s.AI[i].toFixed(1)} ${unit}`, text: (s) => `${s.AI[i].toFixed(1)} ${unit}` });
    }
    return ch;
  }, [doc, plc]);
  const source = useMemo(() => () => runner?.sim.history ?? [], [runner]);
  const [cursors, setCursors] = useState<number[]>([]);
  const timeOf = useMemo(() => (s: Sample) => s.t, []);
  const addCursor = (t: number) => setCursors((c) => (c.length >= 2 ? [t] : [...c, t]));
  if (!runner) return null;
  const span = runner.sim.historySpan;
  const secs = span >= 120 ? `${Math.round(span / 60)} min` : `${Math.round(span)} s`;
  return (
    <section className="signals" aria-label="Diagrama temporal dos sinais">
      <header>
        <h2>Diagrama temporal dos sinais <span className="muted">{channels.length} sinais · últimos {secs} de tempo simulado</span></h2>
        <span className="sig-actions">
          <span className="muted">{cursors.length === 0 ? 'Clique no gráfico para marcar o cursor A' : cursors.length === 1 ? 'Clique de novo para marcar o cursor B' : `Δt entre A e B: ${Math.abs(cursors[1] - cursors[0]).toFixed(2)} s`}</span>
          {cursors.length > 0 && <button className="small" onClick={() => setCursors([])}>Limpar cursores</button>}
          <button className="small" onClick={actions.toggleSignals} aria-expanded={signalsOpen}>{signalsOpen ? 'Recolher' : 'Mostrar'}</button>
        </span>
      </header>
      {signalsOpen && (channels.length
        ? <div className="scope-scroll"><Scope source={source} channels={channels} capacity={runner.sim.historyCap} spanLabel={`−${secs}`} time={timeOf} cursors={cursors} onCursor={addCursor} /></div>
        : <p className="muted">Ligue componentes ao CLP para ver seus sinais aqui.</p>)}
    </section>
  );
}
