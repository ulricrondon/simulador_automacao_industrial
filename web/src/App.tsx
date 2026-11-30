import { useEffect } from 'react';
import { Workspace } from './three/Workspace';
import { actions, getState, useStore, Tab } from './store';
import { Library, dropOnWorkspace } from './ui/Library';
import { Inspector, ProjectPanel } from './ui/Inspector';
import { LadderEditor } from './ui/LadderEditor';
import { Gallery } from './ui/Gallery';
import { SignalPanel } from './ui/SignalPanel';
import { TopBar, save } from './ui/TopBar';
import { Tour } from './ui/Tour';

const TABS: { id: Tab; label: string }[] = [
  { id: 'project', label: 'Projeto' }, { id: 'props', label: 'Componente' }, { id: 'ladder', label: 'Programa Ladder' },
];

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, select, textarea')) return;
      const s = getState();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
      if (s.runner) return;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); actions.undo(); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); actions.redo(); }
      else if (mod && e.key.toLowerCase() === 'd' && s.selected) { e.preventDefault(); actions.duplicate(s.selected); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && s.selected) actions.remove(s.selected);
      else if (e.key.toLowerCase() === 'r' && s.selected) actions.rotate(s.selected);
      else if (e.key.toLowerCase() === 'w' && !mod) actions.toggleWiring();
      else if (e.key.startsWith('Arrow') && s.selected) {
        e.preventDefault();
        const step = e.shiftKey ? 0.01 : 0.05;
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key] as [number, number] | undefined;
        if (d) actions.nudge(s.selected, d[0], d[1]);
      }
      else if (e.key === 'Escape') { if (s.wiring.active) actions.toggleWiring(); else actions.select(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export default function App() {
  const { tab, error, runner, signalsOpen, wiring, prefs, view, selected } = useStore();
  useShortcuts();
  return (
    <div className={`shell ${runner ? 'running' : ''} ${runner && !signalsOpen ? 'signals-closed' : ''}`} style={{ ['--ui-zoom' as string]: prefs.zoom }}>
      <TopBar />
      <Library />
      <main className="stage" onDragOver={(e) => e.preventDefault()} onDrop={dropOnWorkspace} aria-label="Bancada 3D">
        <Workspace />
        <div className="views" role="toolbar" aria-label="Vistas da câmera">
          {([['fit', 'Enquadrar'], ['frente', 'Frente'], ['topo', 'Topo'], ['iso', 'Isométrica'], ['foco', 'Foco']] as const).map(([k, l]) => (
            <button key={k} className={view === k ? 'sel' : ''} aria-pressed={view === k} disabled={k === 'foco' && !selected}
              title={k === 'foco' ? 'Aproxima a câmera do componente selecionado' : `Vista: ${l}`} onClick={() => (k === 'fit' ? actions.fitView() : actions.setView(k))}>{l}</button>
          ))}
        </div>
        {runner && <p className="stage-hint">Simulando: clique nos botões e chaves da bancada para operar a máquina.</p>}
        {!runner && !wiring.active && <p className="stage-hint">Arraste para girar · roda aproxima · setas movem a peça · R gira · Delete exclui · W liga fios</p>}
        {!runner && wiring.active && <p className="stage-hint wiring">{wiring.from ? 'Agora clique no borne do CLP (ou na porta do equipamento) para completar o fio · Esc cancela' : 'Modo ligar fios: clique numa porta de equipamento ou num borne do CLP · Esc sai'}</p>}
        {error && (
          <div className="toast" role="alert">
            <span>{error}</span>
            <button onClick={actions.dismissError} aria-label="Fechar aviso">×</button>
          </div>
        )}
      </main>
      <aside className="side">
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'sel' : ''} onClick={() => actions.setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        <div className="tab-body">
          {tab === 'project' && <ProjectPanel />}
          {tab === 'props' && <Inspector />}
          {tab === 'ladder' && <LadderEditor />}
        </div>
      </aside>
      <SignalPanel />
      <Gallery />
      <Tour />
    </div>
  );
}
