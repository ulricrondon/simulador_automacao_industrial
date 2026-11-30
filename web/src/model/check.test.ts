import { describe, expect, it } from 'vitest';
import { checkProject } from './check';
import { TEMPLATES, blankProject } from './projects';

describe('project check', () => {
  it('every ready template has no errors', () => {
    for (const t of TEMPLATES.filter((x) => x.ready)) {
      const errs = checkProject(t.build!()).filter((f) => f.level === 'erro');
      expect(errs, t.id).toEqual([]);
    }
  });

  it('points out an input used in the Ladder with nothing wired to it', () => {
    const d = blankProject();
    d.program.rungs.push({ id: 'r', coil: 0, branches: [[{ bank: 'input', signal: 3 }]] });
    expect(checkProject(d).some((f) => f.text.includes('I3'))).toBe(true);
  });

  it('flags a cobot step that uses a missing point as an error', () => {
    const d = TEMPLATES.find((t) => t.id === 'cobot')!.build!();
    d.components.find((c) => c.type === 'cobot')!.program!.steps.push({ op: 'move', point: 'Fantasma', speed: 50 });
    expect(checkProject(d).some((f) => f.level === 'erro' && f.text.includes('Fantasma'))).toBe(true);
  });
});
