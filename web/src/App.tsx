import { useEffect } from 'react';
import { Workspace } from './three/Workspace';
import { actions, getState, useStore, Tab } from './store';
import { Library, dropOnWorkspace } from './ui/Library';
import { Inspector, ProjectPanel } from './ui/Inspector';
import { LadderEditor } from './ui/LadderEditor';
import { Gallery } from './ui/Gallery';
import { SignalPanel } from './ui/SignalPanel';
import { TopBar, save } from './ui/TopBar';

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
      else if (e.key === 'Escape') actions.select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export default function App() {
  const { tab, error, runner, signalsOpen } = useStore();
  useShortcuts();
  return (
    <div className={`shell ${runner ? 'running' : ''} ${runner && !signalsOpen ? 'signals-closed' : ''}`}>
      <TopBar />
      <Library />
      <main className="stage" onDragOver={(e) => e.preventDefault()} onDrop={dropOnWorkspace} aria-label="Bancada 3D">
        <Workspace />
        <button className="fit-btn" onClick={actions.fitView} title="Enquadrar todos os componentes">Enquadrar vista</button>
        {runner && <p className="stage-hint">Simulando: clique nos botões e chaves da bancada para operar a máquina.</p>}
        {!runner && <p className="stage-hint">Arraste para girar a vista · botão direito move · roda aproxima · R gira a peça · Delete exclui</p>}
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
    </div>
  );
}
