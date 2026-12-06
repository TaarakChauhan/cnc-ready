// No renderer or browser dependencies. The simulation and production board share these rules.
export function freeSlots(capacity, occupied, reserved = 0) {
  return Math.max(0, capacity - occupied - reserved);
}
export function cyclePhase(elapsed, total, setup = 0) {
  if (elapsed < setup) return 'Setting up';
  const work = (elapsed - setup) / Math.max(0.001, total - setup);
  return work < 0.2 ? 'Clamping' : work < 0.84 ? 'Cutting' : 'Ejecting';
}
// A bounded sliding window of simulation time, not wall-clock or rendered frames.
export class ProductionWindow {
  constructor(limit = 60) {
    this.limit = limit;
    this.spans = [];
    this.total = 0;
    this.seconds = { running: 0, stock: 0, pickup: 0 };
  }
  record(state, dt) {
    if (!(dt > 0) || !Number.isFinite(dt) || !Object.hasOwn(this.seconds, state)) return;
    dt = Math.min(this.limit, dt);
    const last = this.spans.at(-1);
    if (last?.state === state) last.dt += dt;
    else this.spans.push({ state, dt });
    this.seconds[state] += dt;
    this.total += dt;
    while (this.total > this.limit + 1e-9) {
      const first = this.spans[0];
      const trim = Math.min(first.dt, this.total - this.limit);
      first.dt -= trim;
      this.seconds[first.state] -= trim;
      this.total -= trim;
      if (first.dt <= 1e-8) this.spans.shift();
    }
  }
  snapshot() {
    if (this.total < 1) return null;
    const running = capacityPercent(this.seconds.running, this.total);
    const pickup = Math.min(100 - running, capacityPercent(this.seconds.pickup, this.total));
    return { running, pickup, stock: 100 - running - pickup };
  }
}
export function capacityPercent(occupied, capacity) {
  return capacity > 0 ? Math.round(Math.min(1, Math.max(0, occupied / capacity)) * 100) : 0;
}
