// No renderer or browser dependencies. The simulation and production board share these rules.
export function freeSlots(capacity, occupied, reserved = 0) {
  return Math.max(0, capacity - occupied - reserved);
}
export function cyclePhase(elapsed, total, setup = 0) {
  if (elapsed < setup) return 'Setting up';
  const work = (elapsed - setup) / Math.max(0.001, total - setup);
  return work < 0.2 ? 'Clamping' : work < 0.84 ? 'Cutting' : 'Ejecting';
}
export function capacityPercent(occupied, capacity) {
  return capacity > 0 ? Math.round(Math.min(1, Math.max(0, occupied / capacity)) * 100) : 0;
}
