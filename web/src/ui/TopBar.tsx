import { useEffect, useState } from 'react';
import { actions, getState, useStore } from '../store';
import { download } from '../model/file';
import { openFromDisk } from './Gallery';
import { openReport } from './report';
import { checkProject } from '../model/check';

const fmt = (t: number) => {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
};

function SimClock() {
  const { runner } = useStore();
  const [, setT] = useState(0);
  useEffect(() => { const id = setInterval(() => setT((x) => x + 1), 100); return () => clearInterval(id); }, []);
  if (!runner) return null;
  return <span className="clock" aria-live="off">{fmt(runner.sim.time)}</span>;
}

export function save() {
  const { doc } = getState();
  download(doc);
  actions.markSaved();
}

export function TopBar() {
  const { doc, runner, past, future, labels, savedAt, wiring, prefs } = useStore();
  const issues = runner?.sim.issues ?? [];
  return (
    <header className="topbar">
      <div className="brand">
        <svg viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="7" width="26" height="18" rx="3" /><path d="M8 16h4l2-4 4 8 2-4h4" /></svg>
        <span>Simulador Industrial</span>
      </div>
      <nav className="file-actions" aria-label="Arquivo">
        <button onClick={() => actions.showGallery(true)}>Projetos</button>
        <button onClick={openFromDisk}>Abrir</button>
        <button onClick={save} title="Salvar como arquivo .simind (Ctrl+S)">Salvar</button>
        <span className="sep" />
        <button onClick={actions.undo} disabled={!past.length || !!runner} title="Desfazer (Ctrl+Z)" aria-label="Desfazer">↶</button>
        <button onClick={actions.redo} disabled={!future.length || !!runner} title="Refazer (Ctrl+Y)" aria-label="Refazer">↷</button>
        <span className="sep" />
        <button className={wiring.active ? 'on' : ''} aria-pressed={wiring.active} disabled={!!runner} onClick={actions.toggleWiring} title="Ligar fios clicando nas portas da bancada (W)">Ligar fios</button>
        <button onClick={() => { if (openReport(doc) === 'baixado') actions.fail('O relatório foi baixado como arquivo HTML: abra-o no navegador e use Imprimir para gerar o PDF.'); }} title="Relatório para impressão ou PDF">Relatório</button>
        <details className="menu">
          <summary>Exibir</summary>
          <div className="menu-body" role="group" aria-label="Opções de exibição">
            <label className="opt"><input type="checkbox" checked={labels} onChange={actions.toggleLabels} /> Rótulos dos componentes</label>
            <label className="opt"><input type="checkbox" checked={prefs.env === 'fabrica'} onChange={(e) => actions.setPrefs({ env: e.target.checked ? 'fabrica' : 'bancada' })} /> Ambiente de fábrica</label>
            <span className="opt-title">Tamanho do texto</span>
            <div className="seg-mini">
              {[[1, 'Normal'], [1.15, 'Grande'], [1.3, 'Maior']].map(([z, l]) => (
                <button key={l} className={prefs.zoom === z ? 'sel' : ''} aria-pressed={prefs.zoom === z} onClick={() => actions.setPrefs({ zoom: z as number })}>{l}</button>
              ))}
            </div>
          </div>
        </details>
        <button onClick={() => actions.tourTo(0)} title="Tour rápido pela interface">Ajuda</button>
      </nav>
      <div className="doc-title" title={doc.meta.title}>
        {doc.meta.title}
        {savedAt && <small>salvo às {savedAt}</small>}
      </div>
      <div className="sim-controls">
        {runner ? (
          <>
            <SimClock />
            <button onClick={() => { runner.togglePause(); actions.touch(); }}>{runner.paused ? 'Continuar' : 'Pausar'}</button>
            {runner.paused && <button onClick={() => runner.step(1)} title="Executa uma varredura do CLP (20 ms)">+1 varredura</button>}
            <select value={runner.speed} aria-label="Velocidade da simulação" title="Velocidade em relação ao tempo real" onChange={(e) => { runner.setSpeed(Number(e.target.value)); actions.touch(); }}>
              {[0.5, 1, 2, 5, 10, 20, 50, 100].map((v) => <option key={v} value={v}>{v}×</option>)}
            </select>
            <button onClick={actions.restart}>Reiniciar</button>
            <button className="stop" onClick={actions.stop}>Parar</button>
          </>
        ) : (
          <button className="run" onClick={() => {
            const errs = checkProject(doc).filter((f) => f.level === 'erro');
            if (errs.length) { actions.setTab('project'); actions.fail(`Corrija antes de simular: ${errs[0].text}`); return; }
            actions.start();
          }}>Iniciar simulação</button>
        )}
      </div>
      {issues.length > 0 && (
        <div className="issues" role="status">{issues.map((i) => <span key={i.text}>{i.text}</span>)}</div>
      )}
    </header>
  );
}
