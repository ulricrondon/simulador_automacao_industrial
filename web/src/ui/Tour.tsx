import { useEffect, useState } from 'react';
import { actions, useStore } from '../store';

const STEPS: { sel: string; title: string; text: string }[] = [
  { sel: '.file-actions', title: 'Bem-vindo ao simulador', text: 'Em Projetos você abre os projetos prontos da biblioteca ou começa um em branco. Salvar gera um arquivo .simind; Relatório monta o documento de entrega.' },
  { sel: '.library', title: '1. Escolha os componentes', text: 'Arraste um componente para a bancada ou clique nele. Sensores, bombas e cilindros funcionam junto do equipamento mais próximo.' },
  { sel: '.stage', title: '2. Monte na bancada', text: 'Clique para selecionar e arraste a seta para mover (ou use as setas do teclado). Use “Ligar fios” para ligar as portas aos bornes do CLP clicando nelas.' },
  { sel: '.side .tabs', title: '3. Programe e confira', text: 'Em Componente ficam as propriedades e ligações; em Programa Ladder você monta a lógica; em Projeto a verificação aponta o que falta antes de simular.' },
  { sel: '.sim-controls', title: '4. Simule', text: 'Inicie a simulação e opere a máquina clicando nos botões da bancada. O diagrama temporal mostra todos os sinais; clique nele para medir tempos.' },
];

export function Tour() {
  const { tour } = useStore();
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (tour === null) return;
    const el = document.querySelector(STEPS[tour].sel);
    setRect(el ? el.getBoundingClientRect() : null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') actions.tourTo(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tour]);
  if (tour === null) return null;
  const st = STEPS[tour];
  const last = tour === STEPS.length - 1;
  const pad = 6;
  const card = rect ? { left: Math.min(window.innerWidth - 360, Math.max(12, rect.left)), top: rect.bottom + 14 > window.innerHeight - 200 ? Math.max(12, rect.top - 190) : rect.bottom + 14 } : { left: 40, top: 80 };
  return (
    <>
      <div className="tour-mask" aria-hidden="true">
        {rect && <div className="tour-hole" style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />}
      </div>
      <div className="tour-card" role="dialog" aria-modal="false" aria-labelledby="tour-title" style={card}>
        <h3 id="tour-title">{st.title}</h3>
        <p>{st.text}</p>
        <footer>
          <span>{tour + 1} de {STEPS.length}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => actions.tourTo(null)}>{last ? 'Fechar' : 'Pular'}</button>
            {tour > 0 && <button onClick={() => actions.tourTo(tour - 1)}>Voltar</button>}
            {!last && <button className="primary" autoFocus onClick={() => actions.tourTo(tour + 1)}>Próximo</button>}
            {last && <button className="primary" autoFocus onClick={() => actions.tourTo(null)}>Começar</button>}
          </div>
        </footer>
      </div>
    </>
  );
}
