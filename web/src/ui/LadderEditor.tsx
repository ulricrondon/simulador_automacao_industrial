import { useEffect, useState } from 'react';
import { actions, useStore } from '../store';
import { CompareOp, Contact, DS, FAULT, HIGH, LOW, Rung, rungKind, validateProgram } from '../engine/logic';
import { PLC_IO, ProjectDoc } from '../model/types';
import { portDef } from '../model/catalog';
import { wiredName } from './Inspector';

const OPS: CompareOp[] = ['<', '<=', '==', '!=', '>=', '>'];
const KIND_TAG: Record<ReturnType<typeof rungKind>, string> = { coil: '', set: 'S', reset: 'R', ton: 'TON', tof: 'TOF', tp: 'TP', ctu: 'CTU', ctd: 'CTD' };
const KIND_HELP: Record<ReturnType<typeof rungKind>, string> = {
  coil: 'A saída fica ligada enquanto o degrau conduz.',
  set: 'Quando o degrau conduz, liga a saída e ela continua ligada mesmo depois (até um RESET).',
  reset: 'Quando o degrau conduz, desliga uma saída que foi ligada por SET.',
  ton: 'A saída liga depois que o degrau conduz pelo tempo definido.',
  tof: 'A saída liga junto com o degrau e só desliga depois do tempo definido, quando o degrau para de conduzir.',
  tp: 'Cada vez que o degrau começa a conduzir, a saída liga por exatamente o tempo definido.',
  ctu: 'Conta cada vez que o degrau começa a conduzir; a saída liga ao atingir o valor.',
  ctd: 'Começa no valor definido e desconta a cada pulso; a saída liga ao chegar a zero.',
};
const stateCls = (v?: DS) => (v === undefined ? '' : v === HIGH ? 'on' : v === LOW ? 'off' : v === FAULT ? 'fault' : 'undef');

function useLiveRefresh(active: boolean) {
  const [, setT] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setT((t) => t + 1), 100);
    return () => clearInterval(id);
  }, [active]);
}

/** Name and unit of the sensor wired to an analog input. */
export function analogInfo(doc: ProjectDoc, ch: number): { name: string; unit: string } {
  const plc = doc.components.find((x) => x.type === 'plc');
  const w = plc && doc.wires.find((x) => (x.a.c === plc.id && x.a.p === `AI${ch}`) || (x.b.c === plc.id && x.b.p === `AI${ch}`));
  const end = w && (w.a.c === plc!.id ? w.b : w.a);
  const dev = end && doc.components.find((x) => x.id === end.c);
  if (!dev || !end) return { name: 'sem ligação', unit: '' };
  return { name: dev.name, unit: portDef(dev.type, end.p)?.unit ?? '' };
}

function Symbol({ c }: { c: Contact }) {
  if (c.analog) return <svg viewBox="0 0 34 16" className="sym"><rect x="3" y="2" width="28" height="12" rx="2" /><text x="17" y="11.5" textAnchor="middle">AI</text></svg>;
  if (c.compare) return <svg viewBox="0 0 34 16" className="sym"><rect x="3" y="2" width="28" height="12" rx="2" /><text x="17" y="11.5" textAnchor="middle">CV</text></svg>;
  return (
    <svg viewBox="0 0 34 16" className="sym">
      <path d="M0 8h12M22 8h12M12 2v12M22 2v12" />
      {c.nc && <path d="M9 14L25 2" />}
    </svg>
  );
}

export function LadderEditor() {
  const { doc, runner, hoverComp } = useStore();
  useLiveRefresh(!!runner);
  /** components wired to a PLC terminal, and terminals wired to the component under the mouse */
  const devicesOn = (port: string) => doc.wires.flatMap((w) => (w.a.p === port && w.a.c === plcId ? [w.b.c] : w.b.p === port && w.b.c === plcId ? [w.a.c] : []));
  const hoverPorts = new Set(hoverComp ? doc.wires.flatMap((w) => (w.a.c === hoverComp ? [w.b.p] : w.b.c === hoverComp ? [w.a.p] : [])) : []);
  const portOf = (c: Contact) => (c.analog ? `AI${c.analog.channel}` : c.compare ? '' : `${c.bank === 'input' ? 'I' : 'Q'}${c.signal}`);
  const hl = (port: string) => ({ onMouseEnter: () => actions.setHighlight(port ? devicesOn(port) : []), onMouseLeave: () => actions.setHighlight([]) });
  const [edit, setEdit] = useState<{ r: number; b: number; c: number } | null>(null);
  const plc = doc.components.find((c) => c.type === 'plc');
  const plcId = plc?.id;
  const prog = doc.program;
  const live = runner?.sim.plc;
  const ro = !!runner;
  let error: string | null = null;
  try { validateProgram(prog); } catch (e) { error = (e as Error).message; }

  const tagName = (bank: 'input' | 'output', n: number) => {
    const port = `${bank === 'input' ? 'I' : 'Q'}${n}`;
    const w = plc ? wiredName(doc, plc.id, port) : null;
    return { port, name: w ?? (bank === 'output' ? 'memória interna' : 'sem ligação') };
  };
  const ctuCoils = prog.rungs.filter((r) => r.ctu || r.ctd).map((r) => r.coil);
  const usedCoils = new Set(prog.rungs.map((r) => r.coil));

  const update = (fn: (rungs: Rung[]) => void) => actions.setProgram((p) => fn(p.rungs));
  const addRung = () => {
    const coil = Array.from({ length: PLC_IO }, (_, i) => i).find((i) => !usedCoils.has(i)) ?? 0;
    update((r) => r.push({ id: `r-${Date.now().toString(36)}`, label: 'Novo degrau', coil, branches: [[{ bank: 'input', signal: 0 }]] }));
  };

  return (
    <div className={`ladder-editor ${runner ? 'live' : ''}`}>
      <div className="lad-toolbar">
        <p className="muted">O CLP lê as entradas, resolve os degraus de cima para baixo e atualiza as saídas a cada 20 ms.</p>
        {!ro && <button className="primary small" onClick={addRung}>Adicionar degrau</button>}
      </div>
      {error && <p className="warn">Programa com erro: {error}</p>}
      {prog.rungs.length === 0 && <p className="muted pad">Nenhum degrau ainda. Adicione um degrau para começar a programar.</p>}
      {prog.rungs.map((rung, ri) => {
        const t = live?.rungs[ri];
        const coil = tagName('output', rung.coil);
        const kind = rungKind(rung);
        const preset = rung.tonUs ?? rung.tofUs ?? rung.tpUs;
        return (
          <section key={rung.id} className="rung-card">
            <header>
              <span className="rung-no">{ri + 1}</span>
              <input value={rung.label ?? ''} placeholder="Descreva o que este degrau faz" disabled={ro}
                onChange={(e) => update((r) => { r[ri].label = e.target.value; })} />
              {!ro && <button className="icon" title="Excluir degrau" aria-label="Excluir degrau" onClick={() => update((r) => { r.splice(ri, 1); })}>×</button>}
            </header>
            <div className="rung-body">
              <div className="rail" />
              <div className="branches">
                {rung.branches.map((br, bi) => (
                  <div key={bi} className={`branch ${stateCls(t?.branches[bi])}`}>
                    {br.map((c, ci) => {
                      const ai = c.analog && analogInfo(doc, c.analog.channel);
                      const rhs = c.analog ? (c.analog.ref !== undefined
                        ? `AI${c.analog.ref}${c.analog.value ? ` ${c.analog.value > 0 ? '+' : '−'} ${Math.abs(c.analog.value)}` : ''}`
                        : `${c.analog.value}${ai && ai.unit ? ` ${ai.unit}` : ''}`) : '';
                      const info = c.analog && ai ? { port: `AI${c.analog.channel} ${c.analog.op} ${rhs}`, name: ai.name } : c.compare ? { port: `C${c.compare.counterCoil} ${c.compare.op} ${c.compare.constant}`, name: 'compara a contagem' } : tagName(c.bank, c.signal);
                      const isEdit = edit?.r === ri && edit.b === bi && edit.c === ci;
                      return (
                        <button key={ci} className={`contact ${stateCls(t?.contacts[bi]?.[ci])} ${isEdit ? 'editing' : ''} ${hoverPorts.has(portOf(c)) ? 'linked' : ''}`} aria-disabled={ro}
                          {...hl(portOf(c))}
                          onClick={() => { if (!ro) setEdit(isEdit ? null : { r: ri, b: bi, c: ci }); }} title={c.analog ? 'Comparação de valor analógico' : c.nc ? 'Contato normalmente fechado (NF)' : c.compare ? 'Comparador de contagem' : 'Contato normalmente aberto (NA)'}>
                          <Symbol c={c} />
                          <b>{info.port}</b>
                          <small>{info.name}</small>
                        </button>
                      );
                    })}
                    {!ro && <button className="add-contact" title="Adicionar contato em série" aria-label="Adicionar contato em série"
                      onClick={() => update((r) => { r[ri].branches[bi].push({ bank: 'input', signal: 0 }); })}>+</button>}
                    {!ro && rung.branches.length > 1 && <button className="icon tiny" title="Remover este ramo" aria-label="Remover ramo"
                      onClick={() => update((r) => { r[ri].branches.splice(bi, 1); })}>×</button>}
                    <span className="wire-fill" />
                  </div>
                ))}
                {!ro && <button className="link" onClick={() => update((r) => { r[ri].branches.push([{ bank: 'input', signal: 0 }]); })}>+ ramo em paralelo (OU)</button>}
              </div>
              <div className={`coil ${stateCls(t?.out)} ${hoverPorts.has(`Q${rung.coil}`) ? 'linked' : ''}`} {...hl(`Q${rung.coil}`)}>
                <svg viewBox="0 0 34 16" className="sym">
                  {kind === 'coil' || kind === 'set' || kind === 'reset'
                    ? <path d="M0 8h9M25 8h9M12 1q-5 7 0 14M22 1q5 7 0 14" />
                    : <rect x="3" y="1" width="28" height="14" rx="2" />}
                  {kind !== 'coil' && <text x="17" y="11.5" textAnchor="middle">{KIND_TAG[kind]}</text>}
                </svg>
                <b>{coil.port}</b>
                <small>{coil.name}</small>
                {preset !== undefined && live && (
                  <span className="meter"><i style={{ width: `${Math.min(100, (live.timers[rung.coil].elapsedUs / preset) * 100)}%` }} /></span>
                )}
                {preset !== undefined && <small>{live ? `${(live.timers[rung.coil].elapsedUs / 1e6).toFixed(1)} / ` : ''}{preset / 1e6} s</small>}
                {(rung.ctu || rung.ctd) && <small>contagem {live ? live.counters[rung.coil].cv : 0} / {(rung.ctu ?? rung.ctd)!.pv}</small>}
              </div>
            </div>
            {!ro && (
              <div className="rung-config">
                <label>Saída
                  <select value={rung.coil} onChange={(e) => update((r) => { r[ri].coil = Number(e.target.value); })}>
                    {Array.from({ length: PLC_IO }, (_, i) => <option key={i} value={i}>Q{i} · {tagName('output', i).name}{usedCoils.has(i) && i !== rung.coil ? ' (já usada)' : ''}</option>)}
                  </select>
                </label>
                <label>Função
                  <select value={kind} title={KIND_HELP[kind]} onChange={(e) => update((r) => {
                    const x = r[ri];
                    delete x.tonUs; delete x.tofUs; delete x.tpUs; delete x.ctu; delete x.ctd; delete x.mode;
                    const v = e.target.value;
                    if (v === 'ton') x.tonUs = 2_000_000;
                    if (v === 'tof') x.tofUs = 2_000_000;
                    if (v === 'tp') x.tpUs = 1_000_000;
                    if (v === 'ctu') x.ctu = { pv: 5, reset: { bank: 'input', signal: 0 } };
                    if (v === 'ctd') x.ctd = { pv: 5, load: { bank: 'input', signal: 0 } };
                    if (v === 'set' || v === 'reset') x.mode = v;
                  })}>
                    <option value="coil">Bobina simples</option>
                    <option value="set">Ligar e manter (SET)</option>
                    <option value="reset">Desligar (RESET)</option>
                    <option value="ton">Temporizador ao ligar (TON)</option>
                    <option value="tof">Temporizador ao desligar (TOF)</option>
                    <option value="tp">Pulso de tempo fixo (TP)</option>
                    <option value="ctu">Contador crescente (CTU)</option>
                    <option value="ctd">Contador decrescente (CTD)</option>
                  </select>
                </label>
                {preset !== undefined && (
                  <label>Tempo (s)
                    <input type="number" min={0.1} step={0.1} value={preset / 1e6} onChange={(e) => update((r) => {
                      const v = Math.max(0, Math.round(Number(e.target.value) * 1e6));
                      if (r[ri].tonUs !== undefined) r[ri].tonUs = v; else if (r[ri].tofUs !== undefined) r[ri].tofUs = v; else r[ri].tpUs = v;
                    })} />
                  </label>
                )}
                {rung.ctd && (
                  <>
                    <label>Começar em
                      <input type="number" min={0} step={1} value={rung.ctd.pv} onChange={(e) => update((r) => { r[ri].ctd!.pv = Math.max(0, Math.round(Number(e.target.value))); })} />
                    </label>
                    <label>Carregar com
                      <select value={`${rung.ctd.load.bank}:${rung.ctd.load.signal}`} onChange={(e) => update((r) => {
                        const [bank, n] = e.target.value.split(':');
                        r[ri].ctd!.load = { bank: bank as 'input' | 'output', signal: Number(n) };
                      })}>
                        {(['input', 'output'] as const).flatMap((b) => Array.from({ length: PLC_IO }, (_, i) => (
                          <option key={`${b}${i}`} value={`${b}:${i}`}>{tagName(b, i).port} · {tagName(b, i).name}</option>
                        )))}
                      </select>
                    </label>
                  </>
                )}
                <p className="kind-help">{KIND_HELP[kind]}</p>
                {rung.ctu && (
                  <>
                    <label>Contar até
                      <input type="number" min={0} step={1} value={rung.ctu.pv} onChange={(e) => update((r) => { r[ri].ctu!.pv = Math.max(0, Math.round(Number(e.target.value))); })} />
                    </label>
                    <label>Zerar com
                      <select value={`${rung.ctu.reset.bank}:${rung.ctu.reset.signal}`} onChange={(e) => update((r) => {
                        const [bank, n] = e.target.value.split(':');
                        r[ri].ctu!.reset = { bank: bank as 'input' | 'output', signal: Number(n) };
                      })}>
                        {(['input', 'output'] as const).flatMap((b) => Array.from({ length: PLC_IO }, (_, i) => (
                          <option key={`${b}${i}`} value={`${b}:${i}`}>{tagName(b, i).port} · {tagName(b, i).name}</option>
                        )))}
                      </select>
                    </label>
                  </>
                )}
              </div>
            )}
            {edit?.r === ri && !ro && (() => {
              const c = rung.branches[edit.b]?.[edit.c];
              if (!c) return null;
              const set = (fn: (x: Contact) => void) => update((r) => fn(r[ri].branches[edit.b][edit.c]));
              const kind = c.analog ? 'ana' : c.compare ? 'cmp' : c.bank;
              return (
                <div className="contact-editor">
                  <label>Tipo
                    <select value={kind} onChange={(e) => set((x) => {
                      delete x.compare; delete x.analog; x.nc = false; x.signal = 0;
                      if (e.target.value === 'ana') { x.bank = 'input'; x.analog = { channel: 0, op: '>=', value: 50 }; }
                      else if (e.target.value === 'cmp') { x.bank = 'input'; x.compare = { counterCoil: ctuCoils[0] ?? 0, op: '>=', constant: 1 }; }
                      else x.bank = e.target.value as 'input' | 'output';
                    })}>
                      <option value="input">Entrada (I)</option>
                      <option value="output">Saída ou memória (Q)</option>
                      <option value="cmp" disabled={!ctuCoils.length}>Comparar contagem</option>
                      <option value="ana">Comparar valor analógico (AI)</option>
                    </select>
                  </label>
                  {c.analog ? (
                    <>
                      <label>Entrada analógica
                        <select value={c.analog.channel} onChange={(e) => set((x) => { x.analog!.channel = Number(e.target.value); })}>
                          {[0, 1].map((ch) => <option key={ch} value={ch}>AI{ch} · {analogInfo(doc, ch).name}</option>)}
                        </select>
                      </label>
                      <label>Condição
                        <select value={c.analog.op} onChange={(e) => set((x) => { x.analog!.op = e.target.value as CompareOp; })}>
                          {OPS.map((o) => <option key={o} value={o}>{o}</option>)}
                        </select>
                      </label>
                      <label>Comparar com
                        <select value={c.analog.ref === undefined ? 'k' : String(c.analog.ref)} onChange={(e) => set((x) => {
                          if (e.target.value === 'k') delete x.analog!.ref; else { x.analog!.ref = Number(e.target.value); x.analog!.value = 0; }
                        })}>
                          <option value="k">um valor fixo</option>
                          {[0, 1].map((ch) => <option key={ch} value={ch}>AI{ch} · {analogInfo(doc, ch).name}</option>)}
                        </select>
                      </label>
                      <label>{c.analog.ref === undefined ? 'Valor' : 'Ajuste (+/−)'}{analogInfo(doc, c.analog.channel).unit ? ` (${analogInfo(doc, c.analog.channel).unit})` : ''}
                        <input type="number" step={0.5} value={c.analog.value} onChange={(e) => set((x) => { const v = Number(e.target.value); if (Number.isFinite(v)) x.analog!.value = v; })} />
                      </label>
                    </>
                  ) : !c.compare ? (
                    <>
                      <label>Borne
                        <select value={c.signal} onChange={(e) => set((x) => { x.signal = Number(e.target.value); })}>
                          {Array.from({ length: PLC_IO }, (_, i) => <option key={i} value={i}>{tagName(c.bank, i).port} · {tagName(c.bank, i).name}</option>)}
                        </select>
                      </label>
                      <fieldset className="seg">
                        <button className={!c.nc ? 'sel' : ''} onClick={() => set((x) => { x.nc = false; })}>NA · conduz com sinal</button>
                        <button className={c.nc ? 'sel' : ''} onClick={() => set((x) => { x.nc = true; })}>NF · conduz sem sinal</button>
                      </fieldset>
                    </>
                  ) : (
                    <>
                      <label>Contador
                        <select value={c.compare.counterCoil} onChange={(e) => set((x) => { x.compare!.counterCoil = Number(e.target.value); })}>
                          {ctuCoils.map((q) => <option key={q} value={q}>Q{q}</option>)}
                        </select>
                      </label>
                      <label>Condição
                        <select value={c.compare.op} onChange={(e) => set((x) => { x.compare!.op = e.target.value as CompareOp; })}>
                          {OPS.map((o) => <option key={o} value={o}>{o}</option>)}
                        </select>
                      </label>
                      <label>Valor
                        <input type="number" step={1} value={c.compare.constant} onChange={(e) => set((x) => { x.compare!.constant = Math.round(Number(e.target.value)); })} />
                      </label>
                    </>
                  )}
                  <button className="danger small" onClick={() => {
                    update((r) => {
                      const b = r[ri].branches[edit.b];
                      b.splice(edit.c, 1);
                      if (!b.length) r[ri].branches.splice(edit.b, 1);
                      if (!r[ri].branches.length) r[ri].branches.push([{ bank: 'input', signal: 0 }]);
                    });
                    setEdit(null);
                  }}>Remover contato</button>
                  <button className="small" onClick={() => setEdit(null)}>Concluir</button>
                </div>
              );
            })()}
          </section>
        );
      })}
      {runner && <p className="muted pad">Verde = conduzindo. Pare a simulação para editar o programa.</p>}
    </div>
  );
}
