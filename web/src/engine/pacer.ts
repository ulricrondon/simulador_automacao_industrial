// Real-time pacing shared by every scenario. Wall clock only decides *how many* scans run;
// it never enters the simulation math, so results stay deterministic.
export abstract class Pacer<Id extends string = string> {
  speed: number;
  paused = false;
  alpha = 0; // render-only interpolation between the previous and current snapshot
  selected: Id | null = null;

  protected acc = 0;
  private listeners = new Set<() => void>();
  private version = 0;

  constructor(speed: number, private readonly maxStepsPerFrame = 400) { this.speed = speed; }

  abstract get periodMs(): number;
  protected abstract stepOnce(): void;

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getVersion = () => this.version;
  notify() { this.version++; this.listeners.forEach((f) => f()); }

  frame(dtMs: number) {
    const period = this.periodMs;
    if (!this.paused) {
      this.acc += Math.min(dtMs, 250) * this.speed;
      let n = 0;
      while (this.acc >= period && n < this.maxStepsPerFrame) { this.stepOnce(); this.acc -= period; n++; }
      if (n === this.maxStepsPerFrame) this.acc = 0; // drop backlog instead of spiralling
    }
    this.alpha = this.paused ? 1 : Math.min(1, this.acc / period);
  }

  step(n = 1) { for (let i = 0; i < n; i++) this.stepOnce(); this.alpha = 1; this.notify(); }
  setSpeed(v: number) { this.speed = v; this.notify(); }
  togglePause() { this.paused = !this.paused; this.notify(); }
  select(id: Id | null) { this.selected = id; this.notify(); }
}
