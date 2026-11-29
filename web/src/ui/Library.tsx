import { useState } from 'react';
import { CATALOG, CATEGORIES } from '../model/catalog';
import { actions, useStore } from '../store';
import { groundPicker } from '../three/Workspace';
import { CompIcon } from './icons';

export function Library() {
  const { runner } = useStore();
  const [q, setQ] = useState('');
  const match = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
  const list = CATALOG.filter((d) => !q || match(d.name) || match(d.description));
  return (
    <aside className="library" aria-label="Biblioteca de componentes">
      <div className="lib-head">
        <h2>Componentes</h2>
        <input type="search" placeholder="Buscar componente" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="lib-scroll">
        {CATEGORIES.map((cat) => {
          const items = list.filter((d) => d.category === cat);
          if (!items.length) return null;
          return (
            <section key={cat}>
              <h3>{cat}</h3>
              <div className="lib-grid">
                {items.map((d) => (
                  <button key={d.type} className="lib-item" disabled={!!runner} title={d.description} draggable={!runner}
                    onDragStart={(e) => { e.dataTransfer.setData('text/simind-type', d.type); e.dataTransfer.effectAllowed = 'copy'; }}
                    onClick={() => actions.add(d.type, [Math.round((Math.random() * 2 - 1) * 10) / 10, 0, 1.6])}>
                    <CompIcon type={d.type} />
                    <span>{d.name}</span>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
        <p className="lib-tip">Arraste para a bancada ou clique para adicionar. Sensores, bombas e válvulas funcionam junto do equipamento mais próximo.</p>
      </div>
    </aside>
  );
}

export function dropOnWorkspace(e: React.DragEvent) {
  const type = e.dataTransfer.getData('text/simind-type');
  if (!type || !groundPicker.pick) return;
  e.preventDefault();
  const p = groundPicker.pick(e.clientX, e.clientY);
  if (p) actions.add(type, p);
}
