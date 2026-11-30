import { useEffect, useRef } from 'react';
import { actions, useStore } from '../store';
import { TEMPLATES } from '../model/projects';
import { pickFile } from '../model/file';
import { CompIcon } from './icons';

const ICONS: Record<string, string[]> = {
  esteira: ['conveyor', 'photo', 'plc'], reservatorio: ['tank', 'pump', 'level'], temperatura: ['tank', 'heater', 'fan'],
  vazao: ['pump', 'flowmeter', 'ctrlvalve'], elevador: ['elevator', 'pushbutton', 'lamp'], velocidade: ['vfd', 'motor', 'pot'],
  semaforo: ['traffic', 'pedlight', 'pushbutton'],
  paletizacao: ['robot', 'pallet', 'conveyor'],
  cobot: ['cobot', 'table', 'conveyor'],
  separacao: ['colorsensor', 'cylinder', 'hmi'],
  sequencia: ['cylinder', 'hmi', 'estop'],
};

export async function openFromDisk() {
  try { actions.load(await pickFile()); } catch (e) { actions.fail((e as Error).message); }
}

export function Gallery() {
  const { gallery } = useStore();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (gallery && !d.open) d.showModal();
    if (!gallery && d.open) d.close();
  }, [gallery]);
  return (
    <dialog ref={ref} className="gallery" onClose={() => actions.showGallery(false)} aria-labelledby="gal-title">
      <header>
        <div>
          <h2 id="gal-title">Biblioteca de projetos</h2>
          <p>Abra um projeto pronto para simular, estudar e modificar, ou comece do zero.</p>
        </div>
        <button className="icon" onClick={() => actions.showGallery(false)} aria-label="Fechar">×</button>
      </header>
      <div className="gal-actions">
        <button className="primary" onClick={() => actions.newBlank()}>Começar projeto em branco</button>
        <button onClick={openFromDisk}>Abrir arquivo .simind</button>
      </div>
      <div className="gal-grid">
        {TEMPLATES.map((t) => (
          <article key={t.id} className={`card ${t.ready ? '' : 'soon'}`}>
            <div className="card-top">
              <span className="num">{t.number}</span>
              <div className="card-icons">{(ICONS[t.id] ?? []).map((i) => <CompIcon key={i} type={i} size={34} />)}</div>
            </div>
            <h3>{t.title}</h3>
            <p>{t.summary}</p>
            <dl>
              <dt>Entradas</dt><dd>{t.inputs.join(', ')}</dd>
              <dt>Saídas</dt><dd>{t.outputs.join(', ')}</dd>
            </dl>
            {t.ready
              ? <button className="primary" onClick={() => actions.load(t.build!())}>Abrir projeto</button>
              : <p className="soon-note">Em desenvolvimento. Falta: {t.missing}.</p>}
          </article>
        ))}
      </div>
    </dialog>
  );
}
