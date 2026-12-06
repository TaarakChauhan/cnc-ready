import { CONFIG } from '../config.js';
import { Sfx } from '../platform/browser.js';

class EconomyManager {
  constructor(game, prestige, lifetime) {
    this.game = game;
    this.cash = CONFIG.startCash;
    this.runEarned = 0;
    this.lifetime = lifetime || 0;
    this.prestige = prestige || 1;
    this.levels = { speed: 0, carry: 0, spindle: 0, output: 0, price: 0, clients: 0, workerSpeed: 0, workerCarry: 0, managers: 0 };
    this.passiveFrac = 0;
  }
  carryCap() { return CONFIG.player.carry + this.levels.carry + (this.game.starterChoice === 'cart' ? CONFIG.starterCart.slots : 0); }
  playerSpeed() { return CONFIG.player.speed * (1 + 0.12 * this.levels.speed); }
  workerSpeed() { return 3.35 * (1 + 0.16 * this.levels.workerSpeed); }
  workerCap(role) {
    const base = 2 + this.levels.workerCarry;
    return role === 'forklift' ? base + 4 : base;
  }
  outputCount() { return 1 + this.levels.output; }
  cycleTime(base, cut) {
    let t = base / (1 + 0.16 * this.levels.spindle);
    if (cut) t *= CONFIG.cutSpeed;
    return Math.max(0.32, t);
  }
  priceMult() { return (1 + 0.15 * this.levels.price) * this.prestige; }
  clientInterval() { return Math.max(3.1, 8 / (1 + 0.14 * this.levels.clients)); }
  patienceMult() { return 1 + 0.1 * this.levels.clients; }
  saleValue(item, payMult) {
    const part = CONFIG.parts[item.partId];
    if (!part) return 0;
    const n = item.kind === 'crate' ? 3 * CONFIG.crateBonus : 1;
    return Math.max(1, Math.round(part.price * n * (item.bonus || 1) * (1 + (item.tip || 0)) * this.priceMult() * (payMult || 1)));
  }
  addCash(amount, pos, quiet) {
    amount = Math.round(amount);
    if (amount === 0) return;
    this.cash += amount;
    if (amount > 0) {
      this.runEarned += amount;
      this.lifetime += amount;
      this.game.onEarned(amount, pos, quiet);
    }
  }
  spend(amount) {
    amount = Math.round(amount);
    if (this.cash < amount) return false;
    this.cash -= amount;
    return true;
  }
  upgradeCost(id) {
    const u = CONFIG.upgrades.find((x) => x.id === id);
    const lv = this.levels[id];
    if (!u || lv >= u.max) return Infinity;
    return Math.round(u.base * Math.pow(u.growth, lv));
  }
  buyUpgrade(id) {
    const cost = this.upgradeCost(id);
    if (!this.spend(cost)) return false;
    this.levels[id] += 1;
    Sfx.tone(640, 0.08, 'triangle', 0.05);
    this.game.ui.float(this.game.player.root.position.clone().setY(2), this.upgradeName(id) + ' +1', '#1d6dff');
    this.game.ui.refreshSheet();
    return true;
  }
  upgradeName(id) {
    const u = CONFIG.upgrades.find((x) => x.id === id);
    return u ? u.name : id;
  }
  officeRate() {
    if (!this.game.flags.office) return 0;
    const machines = this.game.machines.length;
    return (0.7 + machines * 0.35) * (1 + 0.8 * this.levels.managers) * this.prestige;
  }
  managerCost() {
    const n = this.levels.managers;
    if (n >= 3) return Infinity;
    return [2000, 4800, 9000][n];
  }
  hireCost(role) {
    const n = this.game.workers.filter((w) => w.role === role).length;
    const base = { operator: 220, hauler: 520, cashier: 1100, forklift: 6000 }[role];
    return Math.round(base * Math.pow(1.85, Math.max(0, n - 1)));
  }
}

// ---------------------------------------------------------------------------
// Player, stations, machines, people
// ---------------------------------------------------------------------------

export { EconomyManager };
