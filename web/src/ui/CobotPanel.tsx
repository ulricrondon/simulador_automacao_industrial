import { useEffect, useState } from 'react';
import { actions, useStore, TeachPose } from '../store';
import { CobotProgram, CobotStep, Comp } from '../model/types';
import { pointReachable } from '../sim/cobot';
import { COBOT_ARM } from '../sim/robot';

const cm = (m: number) => Math.round(m * 1000) / 10; // metres -> cm with 1 decimal
const STEP_LABEL: Record<CobotStep['op'], string> = {
  move: 'Mover até', grip: 'Ligar vácuo (pegar)', release: 'Desligar vácuo (soltar)',
  wait: 'Esperar', waitInput: 'Esperar IN1', output: 'Definir OUT1',
};
const newStep = (op: CobotStep['op'], prog: CobotProgram): CobotStep => {
  switch (op) {
    case 'move': return { op, point: prog.points[0]?.name ?? '', speed: 50 };
    case 'wait': return { op, seconds: 1 };
    case 'waitInput': return { op, value: true };
    case 'output': return { op, value: true };
    default: return { op };
  }
};

function useTick(active: boolean) {
  const [, setT] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setT((x) => x + 1), 150);
    return () => clearInterval(id);
  }, [active]);
}

function Pendant({ c, prog }: { c: Comp; prog: CobotProgram }) {
  const { teach } = useStore();
  const pose: TeachPose = teach[c.id] ?? { x: COBOT_ARM.home[0], y: 0, z: COBOT_ARM.home[1], rz: 0 };
  const [step, setStep] = useState(0.05);
  const ok = pointReachable(pose);
  const jog = (axis: keyof TeachPose, dir: 1 | -1) => {
    const next = { ...pose, [axis]: axis === 'rz' ? pose.rz + dir * 15 : Math.round((pose[axis] + dir * step) * 1000) / 1000 };
    if (axis === 'rz' || pointReachable(next)) actions.setTeach(c.id, next);
    else actions.fail('Esse movimento leva a ferramenta para fora do alcance do braço.');
  };
  const save = () => {
    let n = prog.points.length;
    const names = new Set(prog.points.map((p) => p.name));
    while (names.has(`P${n}`)) n++;
    actions.setCobotProgram(c.id, (p) => { p.points.push({ name: `P${n}`, ...pose }); });
  };
  const axes: { k: keyof TeachPose; label: string; minus: string; plus: string }[] = [
    { k: 'x', label: 'X', minus: 'recua', plus: 'avança' },
    { k: 'y', label: 'Y', minus: 'direita', plus: 'esquerda' },
    { k: 'z', label: 'Z', minus: 'desce', plus: 'sobe' },
    { k: 'rz', label: 'RZ', minus: 'gira −15°', plus: 'gira +15°' },
  ];
  return (
    <div className="pendant">
      <div className="pose">
        <span>X <b>{cm(pose.x)}</b></span><span>Y <b>{cm(pose.y)}</b></span><span>Z <b>{cm(pose.z)}</b> cm</span><span>RZ <b>{Math.round(pose.rz)}°</b></span>
        <em className={ok ? 'ok' : 'bad'}>{ok ? 'ao alcance' : 'fora do alcance'}</em>
      </div>
      <div className="jog">
        {axes.map((a) => (
          <div key={a.k} className="jog-row">
            <button onClick={() => jog(a.k, -1)} title={a.minus} aria-label={`${a.label} menos (${a.minus})`}>{a.label} −</button>
            <button onClick={() => jog(a.k, 1)} title={a.plus} aria-label={`${a.label} mais (${a.plus})`}>{a.label} +</button>
          </div>
        ))}
      </div>
      <div className="jog-foot">
        <label>Passo
          <select value={step} onChange={(e) => setStep(Number(e.target.value))}>
            <option value={0.01}>1 cm</option><option value={0.05}>5 cm</option><option value={0.1}>10 cm</option>
          </select>
        </label>
        <button className="primary small" onClick={save} disabled={!ok}>Gravar ponto</button>
        <button className="small" onClick={() => actions.setTeach(c.id, { x: COBOT_ARM.home[0], y: 0, z: COBOT_ARM.home[1], rz: 0 })}>Casa</button>
      </div>
    </div>
  );
}

export function CobotPanel({ c }: { c: Comp }) {
  const { runner, teach } = useStore();
  useTick(!!runner);
  const prog = c.program;
  if (!prog) return null;
  const ro = !!runner;
  const live = runner?.sim.cobots.get(c.id);
  const set = (fn: (p: CobotProgram) => void) => actions.setCobotProgram(c.id, fn);
  return (
    <>
      {!ro && (
        <fieldset>
          <legend>Ensinar pontos (pendant)</legend>
          <p className="help">Mova a ventosa com os botões e grave a posição. Os pontos aparecem em azul na bancada; em vermelho, se ficarem fora do alcance.</p>
          <Pendant c={c} prog={prog} />
        </fieldset>
      )}
      <fieldset disabled={ro}>
        <legend>Pontos ({prog.points.length})</legend>
        <table className="pts">
          <thead><tr><th>Nome</th><th>X</th><th>Y</th><th>Z</th><th>RZ</th><th /></tr></thead>
          <tbody>
            {prog.points.map((p, i) => (
              <tr key={i} className={pointReachable(p) ? '' : 'bad'}>
                <td><input value={p.name} aria-label="Nome do ponto" onChange={(e) => {
                  const old = p.name, name = e.target.value;
                  set((g) => { g.points[i].name = name; g.steps.forEach((s) => { if (s.op === 'move' && s.point === old) s.point = name; }); });
                }} /></td>
                {(['x', 'y', 'z'] as const).map((k) => (
                  <td key={k}><input type="number" step={1} value={cm(p[k])} aria-label={`${k.toUpperCase()} em cm`}
                    onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) set((g) => { g.points[i][k] = v / 100; }); }} /></td>
                ))}
                <td><input type="number" step={15} value={p.rz} aria-label="RZ em graus" onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) set((g) => { g.points[i].rz = v; }); }} /></td>
                <td className="pt-actions">
                  <button className="icon tiny" title="Levar o braço até este ponto" onClick={() => actions.setTeach(c.id, { x: p.x, y: p.y, z: p.z, rz: p.rz })}>↦</button>
                  <button className="icon tiny" title="Regravar com a posição atual do pendant" onClick={() => { const t = teach[c.id]; if (t) set((g) => { Object.assign(g.points[i], t); }); }}>⟲</button>
                  <button className="icon tiny" title="Excluir ponto" onClick={() => set((g) => { g.points.splice(i, 1); })}>×</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <small className="help">Medidas em cm a partir da base do robô: X à frente, Y à esquerda, Z altura do chão.</small>
      </fieldset>
      <fieldset disabled={ro}>
        <legend>Programa ({prog.steps.length} instruções)</legend>
        {live && <p className="cobot-status">{live.running ? `Executando o passo ${live.pc + 1}` : 'Parado'} · {live.status}</p>}
        <ol className="steps">
          {prog.steps.map((s, i) => (
            <li key={i} className={live?.running && live.pc === i ? 'current' : ''}>
              <span className="n">{i + 1}</span>
              <select value={s.op} aria-label="Instrução" onChange={(e) => set((g) => { g.steps[i] = newStep(e.target.value as CobotStep['op'], g); })}>
                {(Object.keys(STEP_LABEL) as CobotStep['op'][]).map((o) => <option key={o} value={o}>{STEP_LABEL[o]}</option>)}
              </select>
              {s.op === 'move' && (
                <>
                  <select value={s.point} aria-label="Ponto" onChange={(e) => set((g) => { (g.steps[i] as { point: string }).point = e.target.value; })}>
                    {!prog.points.some((p) => p.name === s.point) && <option value={s.point}>{s.point || '—'} (não existe)</option>}
                    {prog.points.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
                  </select>
                  <input type="number" min={5} max={100} step={5} value={s.speed} aria-label="Velocidade %" title="Velocidade (% de 1 m/s)"
                    onChange={(e) => set((g) => { (g.steps[i] as { speed: number }).speed = Math.min(100, Math.max(5, Number(e.target.value) || 50)); })} />
                </>
              )}
              {s.op === 'wait' && <input type="number" min={0} step={0.5} value={s.seconds} aria-label="Segundos" onChange={(e) => set((g) => { (g.steps[i] as { seconds: number }).seconds = Math.max(0, Number(e.target.value) || 0); })} />}
              {(s.op === 'waitInput' || s.op === 'output') && (
                <select value={s.value ? '1' : '0'} aria-label="Estado" onChange={(e) => set((g) => { (g.steps[i] as { value: boolean }).value = e.target.value === '1'; })}>
                  <option value="1">{s.op === 'output' ? 'ligada' : 'ligar'}</option><option value="0">{s.op === 'output' ? 'desligada' : 'desligar'}</option>
                </select>
              )}
              {!ro && (
                <span className="step-actions">
                  <button className="icon tiny" title="Subir" disabled={i === 0} onClick={() => set((g) => { [g.steps[i - 1], g.steps[i]] = [g.steps[i], g.steps[i - 1]]; })}>↑</button>
                  <button className="icon tiny" title="Descer" disabled={i === prog.steps.length - 1} onClick={() => set((g) => { [g.steps[i + 1], g.steps[i]] = [g.steps[i], g.steps[i + 1]]; })}>↓</button>
                  <button className="icon tiny" title="Excluir instrução" onClick={() => set((g) => { g.steps.splice(i, 1); })}>×</button>
                </span>
              )}
            </li>
          ))}
        </ol>
        {!ro && (
          <div className="add-steps">
            {(Object.keys(STEP_LABEL) as CobotStep['op'][]).map((o) => (
              <button key={o} className="small" onClick={() => set((g) => { g.steps.push(newStep(o, g)); })}>+ {STEP_LABEL[o]}</button>
            ))}
          </div>
        )}
        <label className="loop"><input type="checkbox" checked={prog.loop} onChange={(e) => set((g) => { g.loop = e.target.checked; })} /> Repetir enquanto INICIAR estiver ligado</label>
      </fieldset>
    </>
  );
}
