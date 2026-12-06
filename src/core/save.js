import { CONFIG } from '../config.js';
const objects = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const amount = (value, max, fallback = 0) => Number.isFinite(value)
  ? Math.max(0, Math.min(max, Math.round(value))) : fallback;

export function normalizeSave(data) {
  if (!objects(data) || data.v !== 1 || !Number.isFinite(data.cash)) return null;
  const levels = {};
  for (const u of CONFIG.upgrades) levels[u.id] = amount(data.levels?.[u.id], u.max);
  levels.managers = amount(data.levels?.managers, 3);
  const flags = {}, paid = {}, workers = {};
  for (const unlock of CONFIG.unlocks) {
    if (data.flags?.[unlock.id] === true) flags[unlock.id] = true;
    else {
      const part = amount(data.paid?.[unlock.id], unlock.cost - 1);
      if (part > 0) paid[unlock.id] = part;
    }
  }
  for (const role of ['operator', 'hauler', 'cashier', 'forklift']) {
    if (flags[role]) workers[role] = Math.max(1, amount(data.workers?.[role], role === 'forklift' ? 1 : 3));
  }
  return {
    v: 1, cash: amount(data.cash, Number.MAX_SAFE_INTEGER),
    runEarned: amount(data.runEarned, Number.MAX_SAFE_INTEGER),
    lifetime: amount(data.lifetime, Number.MAX_SAFE_INTEGER),
    prestige: Number.isFinite(data.prestige) ? Math.max(1, data.prestige) : 1,
    level: Math.max(1, amount(data.level, CONFIG.levels.length)),
    servedOnce: data.servedOnce === true, levels, flags, paid, workers,
    starterChoice: flags.boot && data.starterChoice === 'cart' ? 'cart' : 'boots',
    operatorPriority: flags.operator && ['mill', 'lathe', 'mill2', 'fiveaxis'].includes(data.operatorPriority)
      ? data.operatorPriority : null,
    sound: data.sound !== false
  };
}
export function decodeSave(raw) {
  try { return normalizeSave(JSON.parse(raw)); } catch { return null; }
}
