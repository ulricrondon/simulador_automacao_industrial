// Printable project report: what the activity sheet asks to hand in (program, diagram, I/O map, report).
import { Contact, Rung } from '../engine/logic';
import { DEF } from '../model/catalog';
import { ProjectDoc } from '../model/types';
import { checkProject } from '../model/check';
import { wiredName } from './Inspector';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

function contactText(doc: ProjectDoc, plcId: string | undefined, c: Contact) {
  if (c.analog) {
    const rhs = c.analog.ref !== undefined ? `AI${c.analog.ref}${c.analog.value ? ` ${c.analog.value > 0 ? '+' : '−'} ${Math.abs(c.analog.value)}` : ''}` : `${c.analog.value}`;
    return `[AI${c.analog.channel} ${c.analog.op} ${rhs}]`;
  }
  if (c.compare) return `[C${c.compare.counterCoil} ${c.compare.op} ${c.compare.constant}]`;
  const port = `${c.bank === 'input' ? 'I' : 'Q'}${c.signal}`;
  const name = plcId ? wiredName(doc, plcId, port) : null;
  return `${c.nc ? '–|/|–' : '–| |–'} ${port}${name ? ` (${name})` : ''}`;
}

function rungHtml(doc: ProjectDoc, plcId: string | undefined, r: Rung, i: number) {
  const coil = `Q${r.coil}`;
  const coilName = plcId ? wiredName(doc, plcId, coil) : null;
  const kind = r.ctu ? `CTU (conta até ${r.ctu.pv}, zera com ${r.ctu.reset.bank === 'input' ? 'I' : 'Q'}${r.ctu.reset.signal})`
    : r.ctd ? `CTD (começa em ${r.ctd.pv}, carrega com ${r.ctd.load.bank === 'input' ? 'I' : 'Q'}${r.ctd.load.signal})`
    : r.tonUs !== undefined ? `TON ${(r.tonUs / 1e6).toFixed(1)} s` : r.tofUs !== undefined ? `TOF ${(r.tofUs / 1e6).toFixed(1)} s`
    : r.tpUs !== undefined ? `TP ${(r.tpUs / 1e6).toFixed(1)} s` : r.mode ? r.mode.toUpperCase() : 'bobina';
  const branches = r.branches.map((b) => `<div class="br">${b.map((c) => `<span class="ct">${esc(contactText(doc, plcId, c))}</span>`).join('<span class="and">E</span>')}</div>`).join('<div class="or">OU</div>');
  return `<section class="rung"><h4>Degrau ${i + 1}${r.label ? ` · ${esc(r.label)}` : ''}</h4><div class="logic">${branches}</div><div class="coil">→ ${coil}${coilName ? ` (${esc(coilName)})` : ''} · ${esc(kind)}</div></section>`;
}

export function buildReport(doc: ProjectDoc): string {
  const plc = doc.components.find((c) => c.type === 'plc');
  const hasDom = typeof document !== 'undefined';
  const canvas = hasDom ? document.querySelector('.stage canvas') as HTMLCanvasElement | null : null;
  const scope = hasDom ? document.querySelector('.scope') as HTMLCanvasElement | null : null;
  let shot = '', trace = '';
  try { shot = canvas?.toDataURL('image/png') ?? ''; } catch { /* canvas not readable */ }
  try { trace = scope?.toDataURL('image/png') ?? ''; } catch { /* no trace */ }
  const ports = [...Array.from({ length: 8 }, (_, i) => `I${i}`), ...Array.from({ length: 8 }, (_, i) => `Q${i}`), 'AI0', 'AI1'];
  const io = plc ? ports.map((p) => ({ p, n: wiredName(doc, plc.id, p) })).filter((x) => x.n) : [];
  const findings = checkProject(doc);
  const date = new Date().toLocaleString('pt-BR');
  const m = doc.meta;
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório · ${esc(m.title)}</title>
<style>
body{font-family:Barlow,'Segoe UI',sans-serif;color:#1b2733;max-width:900px;margin:24px auto;padding:0 20px;line-height:1.45}
h1{color:#0b5cad;margin:0 0 4px}h2{color:#08447f;border-bottom:2px solid #d6dde5;padding-bottom:4px;margin-top:28px}
.meta{color:#5d6b79}img{max-width:100%;border:1px solid #d6dde5;border-radius:6px}
table{border-collapse:collapse;width:100%;font-size:14px}td,th{border:1px solid #d6dde5;padding:5px 8px;text-align:left}th{background:#eef2f6}
.rung{border:1px solid #d6dde5;border-radius:6px;padding:8px 12px;margin:8px 0;break-inside:avoid}.rung h4{margin:0 0 6px;color:#08447f}
.br{display:flex;flex-wrap:wrap;gap:4px;align-items:center}.ct{font-family:Consolas,monospace;background:#f3f6f9;padding:2px 6px;border-radius:4px;font-size:13px}
.and,.or{font-size:11px;font-weight:700;color:#5d6b79;margin:2px 4px}.coil{margin-top:6px;font-weight:600}
.find li.erro{color:#a12020}.find li.aviso{color:#8a4b00}.print{position:fixed;top:12px;right:12px;padding:8px 16px;background:#0b5cad;color:#fff;border:0;border-radius:6px;font-weight:700;cursor:pointer}
@media print{.print{display:none}body{margin:0}}
</style></head><body>
<button class="print" onclick="window.print()">Imprimir / salvar PDF</button>
<h1>${esc(m.title)}</h1><p class="meta">Relatório gerado pelo Simulador Industrial em ${date}</p>
${m.description ? `<h2>Descrição</h2><p>${esc(m.description)}</p>` : ''}
${shot ? `<h2>Montagem</h2><img alt="Vista da bancada" src="${shot}">` : ''}
<h2>Componentes</h2><table><tr><th>Identificação</th><th>Tipo</th><th>Propriedades</th></tr>
${doc.components.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(DEF[c.type].name)}</td><td>${DEF[c.type].props.map((p) => `${esc(p.label)}: ${esc(String(c.props[p.key]))}${p.unit ? ` ${p.unit}` : ''}`).join('<br>') || '—'}</td></tr>`).join('')}</table>
<h2>Mapa de entradas e saídas</h2>${io.length ? `<table><tr><th>Borne</th><th>Ligado a</th></tr>${io.map((x) => `<tr><td>${x.p}</td><td>${esc(x.n!)}</td></tr>`).join('')}</table>` : '<p>Nenhuma ligação.</p>'}
<h2>Programa Ladder</h2>${doc.program.rungs.map((r, i) => rungHtml(doc, plc?.id, r, i)).join('') || '<p>Sem degraus.</p>'}
${doc.components.filter((c) => c.type === 'cobot' && c.program).map((c) => `<h2>Programa do robô ${esc(c.name)}</h2>
<table><tr><th>Ponto</th><th>X (cm)</th><th>Y (cm)</th><th>Z (cm)</th><th>RZ (°)</th></tr>${c.program!.points.map((p) => `<tr><td>${esc(p.name)}</td><td>${Math.round(p.x * 100)}</td><td>${Math.round(p.y * 100)}</td><td>${Math.round(p.z * 100)}</td><td>${p.rz}</td></tr>`).join('')}</table>
<ol>${c.program!.steps.map((s) => `<li>${s.op === 'move' ? `Mover até ${esc(s.point)} (${s.speed}%)` : s.op === 'grip' ? 'Ligar vácuo' : s.op === 'release' ? 'Desligar vácuo' : s.op === 'wait' ? `Esperar ${s.seconds} s` : s.op === 'waitInput' ? `Esperar IN1 ${s.value ? 'ligar' : 'desligar'}` : `OUT1 ${s.value ? 'ligada' : 'desligada'}`}</li>`).join('')}</ol>`).join('')}
${trace ? `<h2>Diagrama temporal dos sinais</h2><img alt="Diagrama temporal" src="${trace}">` : '<h2>Diagrama temporal dos sinais</h2><p>Inicie a simulação antes de gerar o relatório para incluir o diagrama temporal.</p>'}
${m.challenge ? `<h2>Desafio</h2><p>${esc(m.challenge)}</p>` : ''}
<h2>Verificação do projeto</h2>${findings.length ? `<ul class="find">${findings.map((f) => `<li class="${f.level}">${f.level === 'erro' ? 'Erro' : 'Aviso'}: ${esc(f.text)}</li>`).join('')}</ul>` : '<p>Nenhum problema encontrado.</p>'}
<h2>Análise e conclusões</h2><p style="min-height:120px;border:1px dashed #b9c5d1;border-radius:6px;padding:8px;color:#7a8896" contenteditable="true">Escreva aqui a análise dos resultados (este campo pode ser editado antes de imprimir).</p>
</body></html>`;
  return html;
}

/** Opens the report in a new tab; if pop-ups are blocked, downloads it as an .html file instead. */
export function openReport(doc: ProjectDoc): 'aberto' | 'baixado' {
  const html = buildReport(doc);
  const w = window.open('', '_blank');
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
    return 'aberto';
  }
  const name = (doc.meta.title || 'projeto').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').toLowerCase();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  a.download = `relatorio-${name}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return 'baixado';
}
