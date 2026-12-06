import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeSave, normalizeSave } from '../src/core/save.js';
import { cyclePhase, freeSlots, capacityPercent, ProductionWindow } from '../src/core/production.js';

test('stock reservations consume output capacity and a tray never has negative space', () => {
  assert.equal(freeSlots(4, 2, 1), 1);
  assert.equal(freeSlots(4, 4, 1), 0);
  assert.equal(capacityPercent(3, 4), 75);
  assert.equal(capacityPercent(5, 4), 100);
  assert.equal(capacityPercent(0, 0), 0);
});
test('cycle changes stages at setup, clamp, cut, and eject boundaries', () => {
  assert.equal(cyclePhase(0, 3, 0.6), 'Setting up');
  assert.equal(cyclePhase(0.6, 3, 0.6), 'Clamping');
  assert.equal(cyclePhase(1.2, 3, 0.6), 'Cutting');
  assert.equal(cyclePhase(2.9, 3, 0.6), 'Ejecting');
  assert.equal(cyclePhase(0, 2, 0), 'Clamping');
});
test('old v1 progress survives save normalization', () => {
  const previous = { v: 1, cash: 4321, lifetime: 12000, runEarned: 900, prestige: 1.25, level: 3,
    levels: { speed: 1 }, flags: { boot: true, operator: true }, paid: { carry: 9 },
    workers: { operator: 2 }, sound: false, servedOnce: true };
  const next = decodeSave(JSON.stringify(previous));
  for (const key of ['cash','lifetime','runEarned','prestige','level','sound','servedOnce']) {
    assert.equal(next[key], previous[key]);
  }
  assert.equal(next.levels.speed, 1);
  assert.deepEqual(next.flags, previous.flags);
  assert.deepEqual(next.paid, previous.paid);
  assert.deepEqual(next.workers, previous.workers);
});
test('invalid saves fail safely; valid fields in partially bad saves are bounded', () => {
  assert.equal(decodeSave('{"v":1'), null);
  assert.equal(decodeSave(null), null);
  assert.equal(normalizeSave({ v: 2, cash: 100 }), null);
  assert.equal(normalizeSave({ v: 1, cash: Infinity }), null);
  const fixed = normalizeSave({ v: 1, cash: 29, lifetime: -10, prestige: -4,
    levels: { speed: 999 }, flags: { boot: true, operator: true, unknown: true },
    paid: { carry: 9999 }, workers: { operator: 40, forklift: 40 } });
  assert.equal(fixed.cash, 29);
  assert.equal(fixed.lifetime, 0);
  assert.equal(fixed.prestige, 1);
  assert.equal(fixed.levels.speed, 8);
  assert.deepEqual(fixed.flags, { boot: true, operator: true });
  assert.deepEqual(fixed.paid, { carry: 29 });
  assert.deepEqual(fixed.workers, { operator: 3 });
});

test('rolling production only counts the most recent simulation minute', () => {
  const shift = new ProductionWindow();
  shift.record('running', 20);
  shift.record('stock', 20);
  shift.record('pickup', 20);
  assert.deepEqual(shift.snapshot(), { running: 33, pickup: 33, stock: 34 });
  shift.record('pickup', 20);
  assert.deepEqual(shift.snapshot(), { running: 0, pickup: 67, stock: 33 });
  shift.record('running', 60);
  assert.deepEqual(shift.snapshot(), { running: 100, pickup: 0, stock: 0 });
});

test('starter cart and operator priority restore only with their unlocks', () => {
  const data = { v: 1, cash: 9, starterChoice: 'cart', operatorPriority: 'lathe' };
  assert.equal(normalizeSave(data).starterChoice, 'boots');
  assert.equal(normalizeSave(data).operatorPriority, null);
  data.flags = { boot: true, operator: true };
  assert.equal(normalizeSave(data).starterChoice, 'cart');
  assert.equal(normalizeSave(data).operatorPriority, 'lathe');
  assert.equal(normalizeSave({ ...data, operatorPriority: 'unknown' }).operatorPriority, null);
});
