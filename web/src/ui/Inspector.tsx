import { useEffect, useState } from 'react';
import { actions, getState, useStore } from '../store';
import { HIGH } from '../engine/logic';
import { DEF } from '../model/catalog';
import { Comp, ProjectDoc } from '../model/types';
import { CompIcon } from './icons';
import { CobotPanel } from './CobotPanel';

/** Human name of what is wired to a PLC port, e.g. "B1 Liga". */
export function wiredName(doc: ProjectDoc, plcId: string, port: string): string | null {
  const names = doc.wires.flatMap((w) => {
    const plcEnd = w.a.c === plcId && w.a.p === port ? w.b : w.b.c === plcId && w.b.p === port ? w.a : null;
    if (!plcEnd) return [];
    const c = doc.components.find((x) => x.id === plcEnd.c);
    if (!c) return [];
    const label = DEF[c.type].ports.length > 1 ? `${c.name} (${DEF[c.type].ports.find((p) => p.id === plcEnd.p)?.label.toLowerCase()})` : c.name;
    return [label];
  });
  return names.length ? names.join(' + ') : null;
}

/** Current value of a port while simulating, refreshed 6×/s. */
function LiveValue({ c, port }: { c: Comp; port: string }) {
  const [, setT] = useState(0);
  useEffect(() => { const id = setInterval(() => setT((x) => x + 1), 160); return () => clearInterval(id); }, []);
  const s = getState().runner?.sim;
  if (!s) return null;
  const def = DEF[c.type].ports.find((p) => p.id === port)!;
  const v = def.dir === 'out' ? s.values.get(`${c.id}.${port}`) : s.read(c.id, port);
  if (def.kind === 'analog') return <b className="live analog">{Number(v ?? 0).toFixed(1)} {def.unit ?? ''}</b>;
  return <b className={`live ${v === HIGH ? 'on' : ''}`}>{v === HIGH ? 'ligado' : 'desligado'}</b>;
}

function plcPortFor(doc: ProjectDoc, c: Comp, port: string): string {
  const w = doc.wires.find((x) => (x.a.c === c.id && x.a.p === port) || (x.b.c === c.id && x.b.p === port));
  if (!w) return '';
  return w.a.c === c.id ? w.b.p : w.a.p;
}

function Wiring({ c, doc }: { c: Comp; doc: ProjectDoc }) {
  const def = DEF[c.type];
  const plc = doc.components.find((x) => x.type === 'plc');
  if (!def.ports.length) return <p className="muted">Este componente não tem ligação elétrica.</p>;
  if (!plc) return <p className="warn">Adicione um CLP ao projeto para fazer as ligações.</p>;
  return (
    <div className="wiring">
      {def.ports.map((p) => {
        const current = plcPortFor(doc, c, p.id);
        const options = p.kind === 'analog' ? ['AI0', 'AI1'] : p.dir === 'out' ? Array.from({ length: 8 }, (_, i) => `I${i}`) : Array.from({ length: 8 }, (_, i) => `Q${i}`);
        return (
          <label key={p.id} className="wire-row">
            <span>{p.label} <LiveValue c={c} port={p.id} /><small>{p.dir === 'out' ? 'envia sinal ao CLP' : 'recebe sinal do CLP'}</small></span>
            <select value={current} onChange={(e) => actions.connect(c.id, p.id, plc.id, e.target.value || null)}>
              <option value="">Sem ligação</option>
              {options.map((o) => {
                const used = wiredName(doc, plc.id, o);
                const mine = o === current;
                return <option key={o} value={o}>{o}{used && !mine ? ` — ocupado: ${used}` : ''}</option>;
              })}
            </select>
          </label>
        );
      })}
    </div>
  );
}

function PlcTable({ doc, plcId }: { doc: ProjectDoc; plcId: string }) {
  const rows = [
    ...Array.from({ length: 8 }, (_, i) => `I${i}`), ...Array.from({ length: 8 }, (_, i) => `Q${i}`), 'AI0', 'AI1',
  ];
  return (
    <table className="io-table">
      <thead><tr><th>Borne</th><th>Ligado a</th></tr></thead>
      <tbody>
        {rows.map((r) => {
          const n = wiredName(doc, plcId, r);
          return <tr key={r} className={n ? '' : 'free'}><td>{r}</td><td>{n ?? 'livre'}</td></tr>;
        })}
      </tbody>
    </table>
  );
}

export function Inspector() {
  const { doc, selected, runner } = useStore();
  const c = doc.components.find((x) => x.id === selected);
  if (!c) return <p className="muted pad">Clique em um componente na bancada para ver e editar suas propriedades.</p>;
  const def = DEF[c.type];
  const ro = !!runner;
  return (
    <div className="inspector">
      <div className="insp-head">
        <CompIcon type={c.type} size={44} />
        <div>
          <input className="name" value={c.name} disabled={ro} aria-label="Nome do componente" onChange={(e) => actions.rename(c.id, e.target.value)} />
          <span className="muted">{def.name}</span>
        </div>
      </div>
      <p className="desc">{def.description}</p>
      {def.props.length > 0 && (
        <fieldset disabled={ro}>
          <legend>Propriedades</legend>
          {def.props.map((p) => (
            <label key={p.key} className="prop-row">
              <span>{p.label}</span>
              {p.type === 'select' ? (
                <select value={String(c.props[p.key])} onChange={(e) => actions.setProp(c.id, p.key, e.target.value)}>
                  {p.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : (
                <span className="num">
                  <input type="number" min={p.min} max={p.max} step={p.step} value={Number(c.props[p.key])}
                    onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) actions.setProp(c.id, p.key, Math.min(p.max ?? v, Math.max(p.min ?? v, v))); }} />
                  {p.unit && <em>{p.unit}</em>}
                </span>
              )}
              {p.help && <small className="help">{p.help}</small>}
            </label>
          ))}
        </fieldset>
      )}
      {c.type === 'cobot' && <CobotPanel c={c} />}
      <fieldset disabled={ro}>
        <legend>{c.type === 'plc' ? 'Bornes do CLP' : 'Ligação ao CLP'}</legend>
        {c.type === 'plc' ? <PlcTable doc={doc} plcId={c.id} /> : <Wiring c={c} doc={doc} />}
      </fieldset>
      {!ro && (
        <div className="insp-actions">
          <button onClick={() => actions.rotate(c.id)}>Girar 90°</button>
          {c.type !== 'plc' && <button onClick={() => actions.duplicate(c.id)}>Duplicar</button>}
          <button className="danger" onClick={() => actions.remove(c.id)}>Excluir</button>
        </div>
      )}
      {ro && <p className="muted">Pare a simulação para editar.</p>}
    </div>
  );
}

export function ProjectPanel() {
  const { doc } = useStore();
  const plc = doc.components.find((c) => c.type === 'plc');
  const m = doc.meta;
  return (
    <div className="project-panel">
      <label className="title-edit">
        <span className="muted">Nome do projeto</span>
        <input value={m.title} onChange={(e) => actions.setMeta(e.target.value)} />
      </label>
      {m.description && <p className="desc">{m.description}</p>}
      {(m.inputs || m.outputs) && (
        <div className="io-lists">
          {m.inputs && <div><h4>Entradas</h4><ul>{m.inputs.map((x) => <li key={x}>{x}</li>)}</ul></div>}
          {m.outputs && <div><h4>Saídas</h4><ul>{m.outputs.map((x) => <li key={x}>{x}</li>)}</ul></div>}
        </div>
      )}
      {m.challenge && <div className="challenge"><h4>Desafio</h4><p>{m.challenge}</p></div>}
      {plc ? (
        <>
          <h4>Mapa de entradas e saídas do {plc.name}</h4>
          <PlcTable doc={doc} plcId={plc.id} />
        </>
      ) : <p className="warn">Este projeto ainda não tem CLP. Adicione um pela biblioteca.</p>}
    </div>
  );
}
