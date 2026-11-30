import { describe, expect, it } from 'vitest';
import { buildReport } from './report';
import { TEMPLATES } from '../model/projects';

describe('report', () => {
  it('contains the I/O map, every rung and the cobot program', () => {
    const d = TEMPLATES.find((t) => t.id === 'cobot')!.build!();
    const html = buildReport(d);
    expect(html).toContain('Mapa de entradas e saídas');
    for (let i = 1; i <= d.program.rungs.length; i++) expect(html).toContain(`Degrau ${i}`);
    expect(html).toContain('Programa do robô');
    expect(html).toContain('Pega_C1');
  });
});
