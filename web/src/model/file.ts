import { validateProgram } from '../engine/logic';
import { DEF } from './catalog';
import { ProjectDoc } from './types';

export const EXTENSION = '.simind';

export function serialize(doc: ProjectDoc): string {
  return JSON.stringify(doc, null, 2);
}

/** Parse and check a .simind file. Throws an Error with a message the user can act on. */
export function parse(text: string): ProjectDoc {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error('O arquivo não é um JSON válido.'); }
  const d = raw as ProjectDoc;
  if (!d || d.format !== 'simind') throw new Error('Este arquivo não é um projeto do simulador (.simind).');
  if (d.version !== 1) throw new Error(`Versão de arquivo ${String(d.version)} não suportada por esta versão do simulador.`);
  if (!Array.isArray(d.components) || !Array.isArray(d.wires) || !d.program) throw new Error('O arquivo está incompleto: faltam componentes, ligações ou programa.');
  const ids = new Set<string>();
  for (const c of d.components) {
    if (!DEF[c.type]) throw new Error(`Componente desconhecido no arquivo: "${c.type}".`);
    if (ids.has(c.id)) throw new Error(`Componente repetido no arquivo: "${c.id}".`);
    ids.add(c.id);
    c.props = { ...DEF[c.type].defaults, ...c.props };
    if (c.type === 'cobot') {
      const pr = c.program;
      if (!pr || !Array.isArray(pr.points) || !Array.isArray(pr.steps)) throw new Error(`O robô "${c.name}" está sem programa válido no arquivo.`);
      pr.loop = !!pr.loop;
    }
  }
  for (const w of d.wires) {
    if (!ids.has(w.a.c) || !ids.has(w.b.c)) throw new Error('Há uma ligação apontando para um componente que não existe.');
  }
  validateProgram(d.program);
  return d;
}

export function download(doc: ProjectDoc) {
  const name = (doc.meta.title || 'projeto').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').toLowerCase();
  const blob = new Blob([serialize(doc)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name}${EXTENSION}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function pickFile(): Promise<ProjectDoc> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = `${EXTENSION},.json`;
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      try { resolve(parse(await f.text())); } catch (e) { reject(e); }
    };
    input.click();
  });
}
