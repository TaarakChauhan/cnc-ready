import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Input } from '../platform/browser.js';
import { faceYaw } from '../core/math.js';
import { $ } from '../platform/dom.js';
import { Game } from './shop.js';
import { Client } from './actors.js';
import { Machine } from './machines.js';

function runTests(g) {
  const errors = [];
  const assert = (cond, msg) => { if (!cond) errors.push(msg); };
  // Facing formula: local -z must map onto +x when yaw = atan2(-1, 0) = -PI/2.
  const probe = new THREE.Object3D();
  probe.rotation.y = faceYaw(1, 0);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(probe.quaternion);
  assert(fwd.dot(new THREE.Vector3(1, 0, 0)) > 0.99, 'faceYaw +x got ' + fwd.x.toFixed(2) + ',' + fwd.z.toFixed(2));

  g.update(1 / 60);
  // Pads the player is meant to stand on are inside the shop and not inside a solid.
  g.pads.forEach((p) => {
    if (p.cfg && p.cfg.requires && p.cfg.requires.length) return;
    if (!p.active()) return;
    const walk = g.inside(p.x, p.z, CONFIG.player.radius) && !g.blocked(p.x, p.z, CONFIG.player.radius);
    assert(walk, 'pad blocked ' + (p.kind || (p.cfg && p.cfg.id)) + ' @' + p.x.toFixed(2) + ',' + p.z.toFixed(2));
  });

  g.player.root.position.set(-1, 0, 3);
  g.look.copy(g.player.root.position);
  g.updateCamera(1 / 60);
  const basis = g.cameraBasis();
  const p0 = g.player.root.position.clone();
  Input.force = { x: 0, y: 1 };
  for (let i = 0; i < 30; i++) g.update(1 / 60);
  const d = g.player.root.position.clone().sub(p0);
  d.y = 0;
  const dir = d.clone().normalize();
  assert(dir.dot(g.cameraBasis().fwd) > 0.85, 'W moved off camera-forward ' + dir.dot(basis.fwd).toFixed(2));
  const facing = new THREE.Vector3(0, 0, -1).applyQuaternion(g.player.person.visual.quaternion);
  assert(facing.dot(dir) > 0.85, 'player faces away from travel ' + facing.dot(dir).toFixed(2));
  const head = g.player.person.head.getWorldPosition(new THREE.Vector3());
  const nose = g.player.person.nose.getWorldPosition(new THREE.Vector3()).sub(head);
  nose.y = 0; nose.normalize();
  assert(nose.dot(facing) > 0.8, 'nose is not on the front ' + nose.dot(facing).toFixed(2));

  const p1 = g.player.root.position.clone();
  Input.force = { x: 1, y: 0 };
  for (let i = 0; i < 20; i++) g.update(1 / 60);
  const side = g.player.root.position.clone().sub(p1);
  side.y = 0; side.normalize();
  assert(side.dot(g.cameraBasis().right) > 0.85, 'D moved off camera-right ' + side.dot(g.cameraBasis().right).toFixed(2));
  Input.force = null;

  // Click-to-move walks in world space toward the ground point, then faces that travel.
  g.player.root.position.set(0, 0, 1);
  g.look.copy(g.player.root.position);
  g.updateCamera(1 / 60);
  Input.pointer = { x: 0, z: -2 };
  const pp = g.player.root.position.clone();
  for (let i = 0; i < 20; i++) g.update(1 / 60);
  const pd = g.player.root.position.clone().sub(pp);
  pd.y = 0;
  assert(pd.z < -1.2, 'click-move did not approach the point ' + pd.z.toFixed(2));
  assert(Math.abs(pd.x) < 0.35, 'click-move drifted off the point ' + pd.x.toFixed(2));
  const clickFacing = new THREE.Vector3(0, 0, -1).applyQuaternion(g.player.person.visual.quaternion);
  const travel = pd.clone().normalize();
  assert(clickFacing.dot(travel) > 0.85, 'click-move faces off travel ' + clickFacing.dot(travel).toFixed(2));
  const clickHead = g.player.person.head.getWorldPosition(new THREE.Vector3());
  const clickNose = g.player.person.nose.getWorldPosition(new THREE.Vector3()).sub(clickHead);
  clickNose.y = 0;
  clickNose.normalize();
  assert(clickNose.dot(clickFacing) > 0.8, 'nose left the front while click-moving');
  assert(g.marker.visible, 'click marker hidden');
  Input.pointer = null;
  g.marker.visible = false;
  Input.force = { x: 0, y: 0 };

  // Economy loop: rack -> mill -> counter -> cash. Teleport so the test is about rules, not pathing.
  const rack = g.station('rack');
  g.player.root.position.set(rack.pad.x, 0, rack.pad.z);
  for (let i = 0; i < 20; i++) g.update(1 / 60);
  assert(g.player.carry.length >= 1 && g.player.carry[0].kind === 'stock', 'rack did not give stock');
  const beforeItems = g.liveItems.length;

  const mill = g.machines[0];
  g.player.root.position.set(mill.inPad.x, 0, mill.inPad.z);
  for (let i = 0; i < 40; i++) g.update(1 / 60);
  assert(mill.state === 'run' || mill.output.length > 0 || mill.made > 0, 'mill did not start');
  if (mill.state === 'run') { mill.timer = mill.cycle; g.update(1 / 60); }
  assert(mill.output.some((it) => it.kind === 'part' && it.partId === 'bracket') || g.player.carry.some((it) => it.partId === 'bracket'), 'no bracket produced');
  assert(g.liveItems.indexOf(null) < 0, 'null item');

  // Put the bracket in hand if it is still on the output.
  if (!g.player.carry.some((it) => it.partId === 'bracket')) {
    g.player.root.position.set(mill.outPad.x, 0, mill.outPad.z);
    for (let i = 0; i < 30; i++) g.update(1 / 60);
  }
  assert(g.player.carry.some((it) => it.partId === 'bracket'), 'player never received the bracket');

  const client = g.clients[0];
  client.order.partId = 'bracket';
  client.order.need = 1;
  client.held = [];
  client.patience = 90;
  client.root.position.set(g.queueSlot(0).x, 0, g.queueSlot(0).z);
  client.inPlace = true;
  client.leaving = false;
  g.player.root.position.set(g.counter.serve.x, 0, g.counter.serve.z);
  for (let i = 0; i < 40; i++) g.update(1 / 60);
  assert(g.servedOnce || g.cashPiles.length > 0 || client.leaving, 'client was not served');
  const pile = g.cashPiles[0];
  assert(pile && pile.value > 0, 'no cash pile');
  const cashBefore = g.econ.cash;
  g.player.root.position.set(g.counter.cash.x, 0, g.counter.cash.z);
  for (let i = 0; i < 30; i++) g.update(1 / 60);
  assert(g.econ.cash > cashBefore, 'cash was not collected');
  $('btn-line').click();
  assert(!$('line-sheet').hidden && $('line-board').textContent.includes('CNC Mill'), 'production board did not list the mill');
  const atBoard = g.player.root.position.clone();
  Input.force = { x: 1, y: 0 };
  g.update(0.05);
  assert(g.player.root.position.equals(atBoard), 'board allowed movement behind it');
  Input.force = { x: 0, y: 0 };
  $('btn-line-close').click();
  assert($('line-sheet').hidden, 'production board did not close');

  // Unlock drain conserves integer cash.
  const beforeChoice = g.econ.cash;
  assert(g.buyStarter('boots'), 'work boots unavailable at first payout');
  assert(g.econ.levels.speed === 1 && g.econ.cash === beforeChoice - 12, 'boots did not apply exactly once');
  assert(!g.buyStarter('cart'), 'allowed both starter upgrades');
  const boot = CONFIG.unlocks.find((u) => u.id === 'carry')._rec;
  g.econ.cash = 5;
  const start = g.econ.cash + boot.paid;
  g.player.root.position.set(boot.x, 0, boot.z);
  g.update(0.5);
  assert(g.econ.cash + boot.paid === start, 'unlock leaked cash ' + (g.econ.cash + boot.paid) + ' vs ' + start);

  // Blocked machine does not eat stock.
  const guard = g.createItem('stock');
  mill.input.length = 0;
  mill.output.length = 0;
  mill.working = null;
  mill.state = 'idle';
  const fullTray = Array.from({ length: mill.outCap }, () => g.createItem('part', 'bracket'));
  mill.output.push(...fullTray);
  mill.input.push(guard);
  mill.update(1 / 60);
  assert(mill.input.indexOf(guard) >= 0 && mill.working !== guard, 'stock vanished while blocked');
  assert(mill.lineStatus().tone === 'blocked', 'full tray did not signal a jam');
  g.retire(mill.output.shift());
  const waitingOutput = mill.output.length;
  mill.tryStart();
  assert(mill.working === guard && mill.stage() === 'Clamping', 'clearing the tray did not restart the mill');
  mill.timer = mill.changeover + (mill.cycle - mill.changeover) * 0.5;
  assert(mill.stage() === 'Cutting', 'mill did not enter the cutting stage');
  mill.timer = mill.changeover + (mill.cycle - mill.changeover) * 0.92;
  assert(mill.stage() === 'Ejecting' && mill.output.length === waitingOutput, 'part appeared before unloading');
  let landed = 0;
  const originalEjection = mill.showEjection.bind(mill);
  mill.showEjection = (event) => {
    landed++;
    assert(event.machineId === 'mill' && event.partId === 'bracket' && event.items.length === 1, 'bad ejection payload');
    originalEjection(event);
  };
  mill.timer = mill.cycle;
  mill.update(0.016);
  assert(mill.output.length === waitingOutput + 1 && mill.lineStatus().tone === 'ready', 'finished work did not appear on the tray');
  mill.update(0.016);
  mill.showEjection = originalEjection;
  assert(landed === 1, 'expected exactly one ejection event after tray unblocked');
  // Gear two-step: blank on the lathe becomes a gear. Build a temporary lathe if needed.
  g.flags.lathe = true;
  g.flags.gear = true;
  let lathe = g.machines.find((m) => m.machineType === 'lathe');
  if (!lathe) {
    lathe = new Machine(g, 'lathe', 5.15, -4.7, 'lathe-test');
    g.machines.push(lathe);
  }
  const blank = g.createItem('blank', 'gear');
  lathe.input.push(blank);
  lathe.state = 'idle';
  lathe.tryStart();
  assert(lathe.state === 'run' && lathe.recipe && lathe.recipe.partId === 'gear', 'lathe did not accept a gear blank');
  lathe.timer = lathe.cycle;
  lathe.update(0.016);
  assert(lathe.output.some((it) => it.kind === 'part' && it.partId === 'gear'), 'blank did not become a gear');
  lathe.input.push(g.createItem('stock'));
  lathe.manual = 'shaft';
  lathe.tryStart();
  assert(lathe.changeover === CONFIG.changeover && lathe.stage() === 'Setting up', 'a new program did not add setup');
  lathe.timer = lathe.cycle;
  lathe.update(0.016);
  assert(lathe.output.some((it) => it.partId === 'shaft'), 'changed program did not finish its part');

  // Client can reach the queue from the door.
  const walker = new Client(g, { partId: 'bracket', need: 1 }, {
    payMult: 1, patience: 40, shirt: 0x118ab2, hat: 0x333333, x: 8.2, z: 7.6
  });
  g.clients.push(walker);
  g.assignSlots();
  const slot = g.queueSlot(walker.slot);
  walker.root.position.set(slot.x + 1.3, 0, slot.z + 0.4);
  for (let i = 0; i < 150; i++) walker.update(1 / 60);
  const qd = Math.hypot(walker.root.position.x - slot.x, walker.root.position.z - slot.z);
  assert(qd < 0.4 || walker.inPlace, 'client stuck ' + qd.toFixed(2) + ' from slot');

  function walkTo(x, zz, tx, tz) {
    const pos = { x: x, z: zz };
    for (let i = 0; i < 500; i++) {
      const dx = tx - pos.x;
      const dz = tz - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.35) return true;
      const step = Math.min(0.18, dist);
      g.moveBody(pos, (dx / dist) * step, (dz / dist) * step, CONFIG.player.radius);
    }
    return false;
  }
  assert(walkTo(rack.pad.x, rack.pad.z, mill.inPad.x, mill.inPad.z), 'route rack to mill');
  assert(walkTo(mill.outPad.x, mill.outPad.z, g.counter.serve.x, g.counter.serve.z), 'route mill to counter');
  g.flags.workshop = true;
  assert(walkTo(-7.4, 1, -15.2, -3.1), 'route into workshop');
  g.flags.factory = true;
  assert(walkTo(3, -2, 3, -12), 'route into factory');
  g.flags.industrial = true;
  assert(walkTo(7.2, 2, 15, 3.2), 'route into plant');

  // Items created above are still tracked or retired, never duplicated.
  const ids = g.liveItems.map((it) => it.id);
  assert(new Set(ids).size === ids.length, 'duplicate item ids');
  assert(beforeItems > 0, 'item tracker empty');

  g.player.root.position.set(0, 0, 0.35);
  Input.force = null;

  // Restore probe. A second shop must not keep the shared unlock records.
  const keptRecs = CONFIG.unlocks.map((u) => u._rec);
  const soundBefore = Input.soundWanted;
  const restored = new Game(g.scene, g.camera, {
    save: {
      v: 1, cash: 4321, runEarned: 900, lifetime: 12000, prestige: 1.25, level: 3, servedOnce: true,
      levels: { speed: 1, carry: 2 },
      flags: { boot: true, lathe: true, operator: true, workshop: true, dock: true, office: true },
      paid: { carry: 9 },
      workers: { operator: 2 },
      sound: false
    }
  });
  assert(restored.econ.cash === 4321, 'restore cash ' + restored.econ.cash);
  assert(restored.econ.prestige === 1.25, 'restore prestige');
  assert(restored.econ.levels.speed === 1, 'boots did not double speed ' + restored.econ.levels.speed);
  assert(restored.flags.lathe && restored.machines.some((m) => m.machineType === 'lathe'), 'lathe rebuilt');
  assert(restored.flags.workshop && restored.inside(-15, 1, 0.4), 'workshop walkable after restore');
  assert(restored.dock && restored.dock.pad && restored.dock.pad.x === 15.3, 'dock rebuilt');
  assert(restored.officePos && restored.flags.office, 'office rebuilt');
  assert(restored.workers.filter((w) => w.role === 'operator').length === 2, 'operator count');
  const carryRec = CONFIG.unlocks.find((u) => u.id === 'carry')._rec;
  assert(carryRec && carryRec.paid === 9 && !carryRec.done, 'partial pad ' + (carryRec && carryRec.paid));
  assert(restored.tutorial.t >= 120, 'tutorial still on for a saved shop');
  assert(restored.ui.milestoneQ.length === 0, 'quiet restore popped a milestone');
  const preferred = restored.machines.find((m) => m.id === 'lathe');
  const stockChecks = restored.machines.map((m) => m.needsStock);
  restored.machines.forEach((m) => { m.needsStock = () => true; });
  restored.operatorPriority = preferred.id;
  assert(restored.hungryMachine() === preferred, 'operator ignored the preferred machine');
  preferred.needsStock = () => false;
  assert(restored.hungryMachine()?.id === 'mill', 'operator did not fall back');
  restored.machines.forEach((m, i) => { m.needsStock = stockChecks[i]; });
  const again = restored.exportState();
  assert(again.operatorPriority === 'lathe', 'crew priority not exported');
  assert(again.cash === 4321 && again.flags.dock && again.flags.office && again.workers.operator === 2, 'round-trip export');
  restored.unmount();
  CONFIG.unlocks.forEach((u, i) => { u._rec = keptRecs[i]; });
  Input.soundWanted = soundBefore;
  $('btn-sound').textContent = soundBefore ? 'Sound on' : 'Sound off';
  g.ui.cashShown = '';
  g.ui.update();

  return errors.length ? ('TEST_FAIL\n' + errors.join('\n')) : 'TEST_OK ' + errors.length;
}

export { runTests };
