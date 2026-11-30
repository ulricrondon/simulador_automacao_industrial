import { useSyncExternalStore } from 'react';
import { Simulation } from './sim/engine';
import { Pacer } from './engine/pacer';
import { DEF, portDef } from './model/catalog';
import { CobotProgram, Comp, PortRef, ProjectDoc, PropValue, Vec3, Wire } from './model/types';
import { COBOT_ARM } from './sim/robot';
import { TEMPLATES, blankProject } from './model/projects';
import { parse, serialize } from './model/file';

/** Paces a Simulation in real time (wall clock only decides how many scans run). */
export class Runner extends Pacer {
  constructor(public sim: Simulation) { super(1, 2000); }
  get periodMs() { return this.sim.dt * 1000; }
  protected stepOnce() { this.sim.step(); }
}

export type Tab = 'props' | 'ladder' | 'project';
export interface TeachPose { x: number; y: number; z: number; rz: number }
export const defaultCobotProgram = (): CobotProgram => ({
  points: [{ name: 'Casa', x: COBOT_ARM.home[0], y: 0, z: COBOT_ARM.home[1], rz: 0 }],
  steps: [{ op: 'move', point: 'Casa', speed: 50 }],
  loop: false,
});
interface State {
  doc: ProjectDoc;
  selected: string | null;
  runner: Runner | null; // non-null while simulating
  tab: Tab;
  gallery: boolean;
  labels: boolean;
  error: string | null;
  past: ProjectDoc[];
  future: ProjectDoc[];
  savedAt: string;
  signalsOpen: boolean;
  /** jog pose of each cobot while teaching (robot base frame, editor only) */
  teach: Record<string, TeachPose>;
  fitToken: number; // bump to re-frame the camera on the project
  /** wiring on the workbench: active mode and the first port clicked */
  wiring: { active: boolean; from: PortRef | null };
  /** components highlighted from the Ladder editor (hover on a contact or coil) */
  highlight: string[];
  /** component under the mouse in the 3D view (highlights its contacts in the Ladder) */
  hoverComp: string | null;
  view: ViewKind;
  prefs: Prefs;
  tour: number | null; // current step of the guided tour, null when closed
}
export type ViewKind = 'fit' | 'frente' | 'topo' | 'iso' | 'foco';
export interface Prefs { env: 'bancada' | 'fabrica'; zoom: number }
const PREFS = 'simind:prefs';
function loadPrefs(): Prefs {
  try { const p = JSON.parse(localStorage.getItem(PREFS) ?? '{}'); return { env: p.env === 'fabrica' ? 'fabrica' : 'bancada', zoom: [1, 1.15, 1.3].includes(p.zoom) ? p.zoom : 1 }; } catch { return { env: 'bancada', zoom: 1 }; }
}
function firstVisit() { try { return !localStorage.getItem('simind:tour-done'); } catch { return false; } }

const AUTOSAVE = 'simind:autosave';
function initialDoc(): ProjectDoc {
  try {
    const raw = localStorage.getItem(AUTOSAVE);
    if (raw) return parse(raw);
  } catch { /* storage unavailable or stale: start from the first template */ }
  return TEMPLATES[0].build!();
}

let state: State = {
  doc: initialDoc(), selected: null, runner: null, tab: 'project', gallery: false, labels: true,
  error: null, past: [], future: [], savedAt: '', signalsOpen: true, fitToken: 0, teach: {}, wiring: { active: false, from: null }, highlight: [], hoverComp: null, view: 'fit', prefs: loadPrefs(), tour: firstVisit() ? 0 : null,
};
let version = 0;
const listeners = new Set<() => void>();
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  version++;
  listeners.forEach((l) => l());
}
export const getState = () => state;
export function useStore() {
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => version);
  return state;
}

function persist(doc: ProjectDoc) {
  try { localStorage.setItem(AUTOSAVE, serialize(doc)); } catch { /* best effort only */ }
}

/** Every document change goes through here so undo and autosave stay consistent. */
function commit(mutate: (d: ProjectDoc) => void) {
  if (state.runner) return; // the project is read-only while it runs
  const next = structuredClone(state.doc);
  mutate(next);
  persist(next);
  set({ doc: next, past: [...state.past.slice(-60), state.doc], future: [] });
}

const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8)}`;

function nextName(type: string, doc: ProjectDoc) {
  const def = DEF[type];
  let n = 1;
  const names = new Set(doc.components.map((c) => c.name.split(' ')[0]));
  while (names.has(`${def.prefix}${n}`)) n++;
  return `${def.prefix}${n}`;
}

export const actions = {
  select(id: string | null) { set({ selected: id, tab: id ? 'props' : state.tab }); },
  setTab(tab: Tab) { set({ tab }); },
  toggleLabels() { set({ labels: !state.labels }); },
  showGallery(v: boolean) { set({ gallery: v }); },
  dismissError() { set({ error: null }); },

  add(type: string, pos: Vec3) {
    if (type === 'plc' && state.doc.components.some((c) => c.type === 'plc')) {
      set({ error: 'Este projeto já tem um CLP. Por enquanto cada projeto usa um único CLP.' });
      return;
    }
    const id = uid(type);
    commit((d) => { d.components.push({ id, type, name: nextName(type, d), pos, rot: 0, props: { ...DEF[type].defaults }, ...(type === 'cobot' ? { program: defaultCobotProgram() } : {}) }); });
    set({ selected: id, tab: 'props' });
  },
  move(id: string, pos: Vec3) { commit((d) => { const c = d.components.find((x) => x.id === id); if (c) c.pos = pos; }); },
  rotate(id: string) { commit((d) => { const c = d.components.find((x) => x.id === id); if (c) c.rot = (c.rot + Math.PI / 2) % (Math.PI * 2); }); },
  rename(id: string, name: string) { commit((d) => { const c = d.components.find((x) => x.id === id); if (c) c.name = name; }); },
  setProp(id: string, key: string, value: PropValue) { commit((d) => { const c = d.components.find((x) => x.id === id); if (c) c.props[key] = value; }); },
  remove(id: string) {
    commit((d) => {
      d.components = d.components.filter((c) => c.id !== id);
      d.wires = d.wires.filter((w) => w.a.c !== id && w.b.c !== id);
    });
    set({ selected: null });
  },
  duplicate(id: string) {
    const c = state.doc.components.find((x) => x.id === id);
    if (!c || c.type === 'plc') return;
    const nid = uid(c.type);
    commit((d) => { d.components.push({ ...structuredClone(c), id: nid, name: nextName(c.type, d), pos: [c.pos[0] + 0.4, c.pos[1], c.pos[2] + 0.4] }); });
    set({ selected: nid });
  },

  /** Connect a device port to a PLC port (replacing whatever that device port had). */
  connect(dev: string, devPort: string, plc: string, plcPort: string | null) {
    commit((d) => {
      d.wires = d.wires.filter((w) => !((w.a.c === dev && w.a.p === devPort) || (w.b.c === dev && w.b.p === devPort)));
      if (!plcPort) return;
      const devIsOut = portDef(d.components.find((c) => c.id === dev)!.type, devPort)!.dir === 'out';
      // a PLC input accepts a single source: free it first
      if (devIsOut) d.wires = d.wires.filter((w) => !(w.b.c === plc && w.b.p === plcPort));
      const w: Wire = devIsOut
        ? { id: uid('w'), a: { c: dev, p: devPort }, b: { c: plc, p: plcPort } }
        : { id: uid('w'), a: { c: plc, p: plcPort }, b: { c: dev, p: devPort } };
      d.wires.push(w);
    });
  },
  setProgram(mutate: (p: ProjectDoc['program']) => void) { commit((d) => mutate(d.program)); },
  setMeta(title: string) { commit((d) => { d.meta.title = title; }); },

  undo() {
    if (state.runner || !state.past.length) return;
    const prev = state.past[state.past.length - 1];
    persist(prev);
    set({ doc: prev, past: state.past.slice(0, -1), future: [state.doc, ...state.future], selected: null });
  },
  redo() {
    if (state.runner || !state.future.length) return;
    const next = state.future[0];
    persist(next);
    set({ doc: next, future: state.future.slice(1), past: [...state.past, state.doc], selected: null });
  },

  load(doc: ProjectDoc) {
    actions.stop();
    persist(doc);
    set({ doc, past: [], future: [], selected: null, gallery: false, tab: 'project', error: null, fitToken: state.fitToken + 1 });
  },
  newBlank() { actions.load(blankProject()); },
  markSaved() { set({ savedAt: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }); },
  fail(msg: string) { set({ error: msg }); },

  start() {
    try {
      const speed = state.doc.meta.speed ?? 1;
      const runner = new Runner(new Simulation(state.doc, { historySeconds: 20 * speed }));
      runner.speed = speed;
      set({ runner, error: null, wiring: { active: false, from: null } });
    } catch (e) {
      set({ error: `Não foi possível simular: ${(e as Error).message}. Revise o programa Ladder.` });
    }
  },
  stop() { if (state.runner) set({ runner: null }); },
  restart() { actions.stop(); actions.start(); },
  touch() { set({}); },
  toggleSignals() { set({ signalsOpen: !state.signalsOpen }); },
  fitView() { set({ fitToken: state.fitToken + 1, view: 'fit' }); },
  setView(view: ViewKind) {
    if (view === 'foco' && !state.selected) { set({ error: 'Selecione um componente para focar a câmera nele.' }); return; }
    set({ view, fitToken: state.fitToken + 1 });
  },
  setPrefs(p: Partial<Prefs>) {
    const prefs = { ...state.prefs, ...p };
    try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* per-viewer convenience only */ }
    set({ prefs });
  },
  tourTo(step: number | null) {
    if (step === null) { try { localStorage.setItem('simind:tour-done', '1'); } catch { /* ignore */ } }
    set({ tour: step });
  },
  nudge(id: string, dx: number, dz: number) {
    commit((d) => { const c = d.components.find((x) => x.id === id); if (c) c.pos = [Math.round((c.pos[0] + dx) * 100) / 100, 0, Math.round((c.pos[2] + dz) * 100) / 100]; });
  },
  toggleWiring() { if (!state.runner) set({ wiring: { active: !state.wiring.active, from: null } }); },
  setWiringFrom(from: PortRef | null) { set({ wiring: { ...state.wiring, from } }); },
  setHighlight(ids: string[]) { if (ids.join() !== state.highlight.join()) set({ highlight: ids }); },
  setHoverComp(id: string | null) { if (id !== state.hoverComp) set({ hoverComp: id }); },
  setTeach(id: string, pose: TeachPose) { set({ teach: { ...state.teach, [id]: pose } }); },
  setCobotProgram(id: string, mutate: (p: CobotProgram) => void) {
    commit((d) => { const c = d.components.find((x) => x.id === id); if (c) { c.program ??= defaultCobotProgram(); mutate(c.program); } });
  },
};

export const compById = (id: string | null): Comp | undefined => state.doc.components.find((c) => c.id === id);
if (import.meta.env.DEV) (globalThis as unknown as { __app: unknown }).__app = { getState, actions };
