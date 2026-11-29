import { useEffect, useState } from 'react';
import { actions, getState, useStore } from '../store';
import { download } from '../model/file';
import { openFromDisk } from './Gallery';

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
  const { doc, runner, past, future, labels, savedAt } = useStore();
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
        <label className="check"><input type="checkbox" checked={labels} onChange={actions.toggleLabels} /> Rótulos</label>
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
            <select value={runner.speed} aria-label="Velocidade da simulação" title="Velocidade em relação ao tempo real" onChange={(e) => { runner.setSpeed(Number(e.target.value)); actions.touch(); }}>
              {[0.5, 1, 2, 5, 10, 20, 50, 100].map((v) => <option key={v} value={v}>{v}×</option>)}
            </select>
            <button onClick={actions.restart}>Reiniciar</button>
            <button className="stop" onClick={actions.stop}>Parar</button>
          </>
        ) : (
          <button className="run" onClick={actions.start}>Iniciar simulação</button>
        )}
      </div>
      {issues.length > 0 && (
        <div className="issues" role="status">{issues.map((i) => <span key={i.text}>{i.text}</span>)}</div>
      )}
    </header>
  );
}
