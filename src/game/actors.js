import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Input, Sfx } from '../platform/browser.js';
import { mat, addBox, addCyl, makeLabel } from '../render/assets.js';
import { faceYaw, money } from '../core/math.js';
import { makePerson, animatePerson } from '../render/models.js';
import { loadDock } from './machines.js';
import { readMove } from '../platform/browser.js';

class Player {
  constructor(game) {
    this.game = game;
    this.person = makePerson(0xff7a1a, 0xffd23f);
    this.root = this.person.root;
    this.root.position.set(0, 0, 0.35);
    game.world.add(this.root);
    this.carry = [];
    this.carry.res = 0;
    this.xferCd = 0;
    this.everPicked = false;
    this.speed = 0;
    this.cart = new THREE.Group();
    this.cart.position.set(0, 0, 0.64);
    this.cart.visible = false;
    addBox(this.cart, 0.62, 0.11, 0.58, 0, 0.20, 0.04, 0xdb9e37, 'paint');
    for (const side of [-1, 1]) {
      const wheel = addCyl(this.cart, 0.125, 0.125, 0.075, side * 0.33, 0.13, 0.07, 0x27343c, 12, 'rubber');
      wheel.rotation.z = Math.PI / 2;
      addBox(this.cart, 0.04, 0.41, 0.035, side * 0.24, 0.37, -0.20, 0xa6bbc7, 'steel');
    }
    addBox(this.cart, 0.53, 0.045, 0.045, 0, 0.58, -0.20, 0x27343c, 'rubber');
    this.cartLoad = new THREE.Group();
    this.cartLoad.position.set(0, 0.28, 0.04);
    this.cart.add(this.cartLoad);
    this.person.visual.add(this.cart);
  }
  get carryAnchor() {
    return this.game.starterChoice === 'cart' ? this.cartLoad : this.person.carry;
  }
  update(dt) {
    const basis = this.game.cameraBasis();
    const stick = readMove();
    const pos = this.root.position;
    let mx = 0;
    let mz = 0;
    let capStep = this.game.econ.playerSpeed() * dt;
    if (Math.hypot(stick.x, stick.y) > 0.01) {
      if (!Input.force) Input.pointer = null;
      const move = new THREE.Vector3();
      move.addScaledVector(basis.fwd, stick.y);
      move.addScaledVector(basis.right, stick.x);
      if (move.lengthSq() > 1e-8) {
        move.normalize();
        mx = move.x;
        mz = move.z;
      }
    } else if (Input.pointer) {
      const dx = Input.pointer.x - pos.x;
      const dz = Input.pointer.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.28) Input.pointer = null;
      else {
        mx = dx / dist;
        mz = dz / dist;
        capStep = Math.min(capStep, dist);
      }
    }
    this.speed = Math.hypot(stick.x, stick.y) > 0.01 ? Math.min(1, Math.hypot(stick.x, stick.y)) : Math.hypot(mx, mz);
    if (this.speed > 0.01) {
      const yaw = faceYaw(mx, mz);
      if (yaw != null) this.person.visual.rotation.y = yaw;
      const beforeX = pos.x;
      const beforeZ = pos.z;
      this.game.moveBody(pos, mx * capStep, mz * capStep, CONFIG.player.radius);
      if (Input.pointer) {
        const left = Math.hypot(Input.pointer.x - pos.x, Input.pointer.z - pos.z);
        const gained = Math.hypot(pos.x - beforeX, pos.z - beforeZ);
        if (left < 0.28 || gained < capStep * 0.15) Input.pointer = null;
      }
    }
    if (this.game.marker) {
      this.game.marker.visible = !!Input.pointer;
      if (Input.pointer) this.game.marker.position.set(Input.pointer.x, 0.04, Input.pointer.z);
    }
    this.cart.visible = this.game.starterChoice === 'cart';
    animatePerson(this.person, this.speed * this.game.econ.playerSpeed(), dt, this.carry.length > 0 && !this.cart.visible);
    this.game.layoutStack(this.carryAnchor, this.carry, this.cart.visible ? 'pad' : 'carry', this.speed);
    this.xferCd -= dt;
    const pad = this.game.nearestPad(this.root.position.x, this.root.position.z);
    this.stand = pad;
    if (pad && pad.drain) pad.drain(dt);
    else if (pad && this.xferCd <= 0 && pad.use && pad.use(this)) {
      this.xferCd = CONFIG.transfer;
    }
  }
}
class Client {
  constructor(game, order, opts) {
    this.game = game;
    this.order = order;
    this.payMult = opts.payMult;
    this.patience = opts.patience;
    this.maxPatience = opts.patience;
    this.tutorialOrder = !!opts.tutorialOrder;
    this.slot = 0;
    this.leaving = false;
    this.angry = false;
    this.held = [];
    this.speed = 2.35;
    this.dead = false;
    const shirt = opts.shirt;
    this.person = makePerson(shirt, opts.hat);
    this.root = this.person.root;
    this.root.position.set(opts.x, 0, opts.z);
    game.world.add(this.root);
    this.ui = new THREE.Group();
    this.root.add(this.ui);
    this.ui.position.y = 1.85;
    this.bubble = makeLabel(this.bubbleText(), { w: 320, h: 140, sx: 1.35, sy: 0.6, bg: 'rgba(234,242,247,0.98)', fg: '#162834' });
    this.bubble.position.set(0, 0.55, 0);
    this.ui.add(this.bubble);
    const bg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.09, 0.03), mat(0x1b2430, { basic: true }));
    this.fillMat = new THREE.MeshBasicMaterial({ color: 0x3ddc78 });
    this.fill = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.07, 0.04), this.fillMat);
    bg.position.set(0, 0.22, 0);
    this.fill.position.set(0, 0.22, 0.01);
    this.ui.add(bg, this.fill);
    this._bubble = this.bubbleText();
  }
  bubbleText() {
    const part = CONFIG.parts[this.order.partId];
    const left = this.order.need - this.held.length;
    return part.name + '\nx' + left;
  }
  update(dt) {
    const goal = this.leaving ? { x: 7.4, z: 8.35 } : this.game.queueSlot(this.slot);
    const dx = goal.x - this.root.position.x;
    const dz = goal.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.12) {
      const step = Math.min(dist, this.speed * dt);
      const before = this.root.position.x + this.root.position.z;
      this.game.moveBody(this.root.position, (dx / dist) * step, (dz / dist) * step, 0.36);
      const after = this.root.position.x + this.root.position.z;
      if (Math.abs(after - before) < 0.002) this.stuck = (this.stuck || 0) + dt;
      else this.stuck = 0;
      if (this.stuck > 1.6) {
        this.root.position.x += 0.4;
        this.stuck = 0;
      }
      const yaw = faceYaw(dx, dz);
      if (yaw != null) this.person.visual.rotation.y = yaw;
      animatePerson(this.person, this.speed, dt, false);
      this.inPlace = false;
    } else {
      this.inPlace = !this.leaving;
      this.person.visual.rotation.y = 0;
      animatePerson(this.person, 0, dt, false);
      if (this.leaving) this.dead = true;
      else {
        if (!this.tutorialOrder || this.game.servedOnce) this.patience -= dt;
        if (this.patience <= 0) this.bail();
      }
    }
    const t = Math.max(0, Math.min(1, this.patience / this.maxPatience));
    this.fill.scale.x = Math.max(0.02, t);
    this.fill.position.x = -0.33 + 0.33 * t;
    this.fillMat.color.setHSL(t * 0.33, 0.85, 0.45);
    const text = this.angry ? 'Too slow!' : this.bubbleText();
    if (text !== this._bubble) { this._bubble = text; this.bubble.userData.setText(text); }
    this.ui.quaternion.copy(this.game.camera.quaternion);
  }
  bail() {
    if (this.leaving) return;
    this.leaving = true;
    this.angry = true;
    this.held.forEach((item) => {
      item.committed = false;
      if (this.game.counter.shelf.length < 18) this.game.counter.shelf.push(item);
      else this.game.dropNear(item, this.game.counter.serve.x, this.game.counter.serve.z);
    });
    this.held = [];
    this.game.layoutStack(this.game.counter.shelfAnchor, this.game.counter.shelf, 'shelf');
    Sfx.bad();
    this.game.ui.float(this.root.position.clone().setY(2.2), 'Left angry', '#c0392b');
  }
  complete() {
    let total = 0;
    this.held.forEach((item) => {
      total += this.game.econ.saleValue(item, this.payMult);
      this.game.retire(item);
    });
    this.held = [];
    this.game.spawnCash(total, this.game.counter.cash.x, this.game.counter.cash.z);
    this.game.servedOnce = true;
    this.leaving = true;
    Sfx.cash();
  }
}

class Worker {
  constructor(game, role, x, z) {
    this.game = game;
    this.role = role;
    this.carry = [];
    this.carry.res = 0;
    this.cd = 0;
    this.stuck = 0;
    this.detour = 0;
    if (role === 'forklift') {
      this.root = makeForklift();
      this.visual = this.root;
      this.carryAnchor = new THREE.Group();
      this.carryAnchor.position.set(0, 0.62, -0.45);
      this.root.add(this.carryAnchor);
      this.person = null;
    } else {
      const shirt = { operator: 0x2a9d8f, hauler: 0x457b9d, cashier: 0x9b5de5 }[role];
      this.person = makePerson(shirt, 0xf8f9fa);
      this.root = this.person.root;
      this.carryAnchor = this.person.carry;
    }
    this.root.position.set(x, 0, z);
    game.world.add(this.root);
    const label = makeLabel({ operator: 'Operator', hauler: 'Hauler', cashier: 'Cashier', forklift: 'AGV' }[role], { w: 256, h: 80, sx: 1.15, sy: 0.4, bg: 'rgba(29,42,58,0.9)', fg: '#ffffff' });
    label.position.set(0, role === 'forklift' ? 1.55 : 2.05, 0);
    this.root.add(label);
  }
  update(dt) {
    this.cd -= dt;
    if (this.detour > 0) this.detour -= dt;
    const goal = this.think();
    let moving = 0;
    if (goal) {
      const dx = goal.x - this.root.position.x;
      const dz = goal.z - this.root.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.62) {
        let mx = dx / dist;
        let mz = dz / dist;
        if (this.detour > 0) { const s = mx; mx = -mz; mz = s; }
        const sp = this.game.econ.workerSpeed() * (this.role === 'forklift' ? 1.25 : 1);
        const before = this.root.position.clone();
        this.game.moveBody(this.root.position, mx * sp * dt, mz * sp * dt, this.role === 'forklift' ? 0.55 : 0.38);
        moving = sp;
        const yaw = faceYaw(goal.x - this.root.position.x, goal.z - this.root.position.z);
        if (yaw != null) {
          if (this.person) this.person.visual.rotation.y = yaw;
          else this.root.rotation.y = yaw;
        }
        if (before.distanceTo(this.root.position) < 0.01) this.stuck += dt;
        else this.stuck = 0;
        if (this.stuck > 0.75) { this.detour = 0.4; this.stuck = 0; }
      } else if (goal.act && this.cd <= 0) {
        if (goal.act()) this.cd = 0.12;
        this.stuck = 0;
      }
    }
    if (this.person) animatePerson(this.person, moving, dt, this.carry.length > 0);
    this.game.layoutStack(this.carryAnchor, this.carry, 'carry', moving);
  }
  think() {
    if (this.role === 'operator') return this.thinkOperator();
    if (this.role === 'hauler') return this.thinkHauler();
    if (this.role === 'cashier') return this.thinkCashier();
    return this.thinkFork();
  }
  thinkOperator() {
    const cap = this.game.econ.workerCap('operator');
    const saw = this.game.station('saw');
    if (this.carry.length) {
      const item = this.carry[0];
      if (item.kind === 'cut' || item.kind === 'stock') {
        const m = this.game.hungryMachine();
        if (m) return { x: m.inPad.x, z: m.inPad.z, act: () => this.dropInto(m) };
      }
      if (saw && item.kind === 'stock' && saw.input.length + (saw.input.res || 0) < saw.inCap) {
        return { x: saw.pad.x, z: saw.pad.z, act: () => this.game.transfer(item, this.carry, saw.input, saw.inAnchor, saw.inCap) };
      }
      return { x: -6.7, z: -2.4, act: null };
    }
    const hungry = this.game.hungryMachine();
    if (hungry) {
      if (saw && saw.output.length) return { x: saw.pad.x, z: saw.pad.z, act: () => this.pickFromOutput(saw) };
      const rack = this.game.station('rack');
      return { x: rack.pad.x, z: rack.pad.z, act: () => this.pickStock(cap) };
    }
    if (saw && saw.input.length + (saw.input.res || 0) < 2 && saw.output.length < 3) {
      const rack = this.game.station('rack');
      return { x: rack.pad.x, z: rack.pad.z, act: () => this.pickStock(1) };
    }
    return { x: -6.7, z: -2.4, act: null };
  }
  thinkHauler() {
    if (this.carry.length) {
      const dest = this.game.destFor(this.carry[0]);
      if (!dest) return null;
      return { x: dest.x, z: dest.z, act: () => this.dropAtDest(dest) };
    }
    const found = this.game.findHaulItem();
    if (!found) return { x: 1.2, z: -2.2, act: null };
    return { x: found.pad.x, z: found.pad.z, act: () => this.pickSpecific(found) };
  }
  thinkCashier() {
    const pile = this.game.nearestLooseCash();
    if (pile) return { x: pile.x, z: pile.z, act: () => this.game.collectPile(pile) };
    const c = this.game.counter;
    return { x: c.stand.x, z: c.stand.z, act: null };
  }
  thinkFork() {
    if (this.carry.length) {
      const truck = this.game.truck;
      if (truck && truck.state === 'wait' && this.carry[0].partId === truck.partId) {
        return { x: this.game.dock.pad.x, z: this.game.dock.pad.z, act: () => loadDock(this.game, this.game.dock, this) };
      }
      return null;
    }
    const crate = this.game.findCrate(this.game.truck && this.game.truck.state === 'wait' ? this.game.truck.partId : null);
    if (!crate) return { x: 15, z: 5.2, act: null };
    return { x: crate.pad.x, z: crate.pad.z, act: () => this.pickSpecific(crate) };
  }
  pickStock(maxN) {
    const cap = this.game.econ.workerCap(this.role);
    if (this.carry.length + (this.carry.res || 0) >= Math.min(cap, maxN)) return false;
    const item = this.game.createItem('stock');
    const rack = this.game.station('rack');
    this.game.flyNew(item, new THREE.Vector3(rack.x, 1.1, rack.z), this.carry, this.carryAnchor, cap);
    return true;
  }
  pickFromOutput(station) {
    if (!station.output.length) return false;
    const cap = this.game.econ.workerCap(this.role);
    if (this.carry.length + (this.carry.res || 0) >= cap) return false;
    return this.game.transfer(station.output[0], station.output, this.carry, this.carryAnchor, cap);
  }
  pickSpecific(found) {
    const cap = this.game.econ.workerCap(this.role);
    if (this.carry.length + (this.carry.res || 0) >= cap) return false;
    if (found.list.indexOf(found.item) < 0) return false;
    return this.game.transfer(found.item, found.list, this.carry, this.carryAnchor, cap);
  }
  dropInto(machine) {
    const item = this.carry.find((it) => machine.accepts(it));
    if (!item) return false;
    return this.game.transfer(item, this.carry, machine.input, machine.inAnchor, machine.inCap);
  }
  dropAtDest(dest) {
    const item = this.carry[0];
    if (!item || !dest.take(item)) return false;
    return true;
  }
}

function makeForklift() {
  const g = new THREE.Group();
  addBox(g, 0.7, 0.28, 1.05, 0, 0.32, 0.05, 0xf0a202);
  addBox(g, 0.48, 0.38, 0.42, 0, 0.62, 0.2, 0x343a40);
  addBox(g, 0.08, 0.7, 0.08, 0.22, 0.7, -0.4, 0x495057);
  addBox(g, 0.08, 0.7, 0.08, -0.22, 0.7, -0.4, 0x495057);
  addBox(g, 0.5, 0.05, 0.55, 0, 0.28, -0.7, 0x868e96);
  [[0.32, 0.35], [-0.32, 0.35], [0.32, -0.3], [-0.32, -0.3]].forEach(([x, z]) => {
    const w = addCyl(g, 0.14, 0.14, 0.1, x, 0.14, z, 0x212529, 10);
    w.rotation.z = Math.PI / 2;
  });
  return g;
}

class Truck {
  constructor(game) {
    this.game = game;
    this.partId = game.pickPart(true);
    this.need = 1 + (Math.random() < 0.5 ? 1 : 0) + (game.econ.levels.clients > 3 && Math.random() < 0.4 ? 1 : 0);
    this.loaded = [];
    this.loaded.res = 0;
    this.patience = 80 * game.econ.patienceMult();
    this.maxP = this.patience;
    this.state = 'arrive';
    this.x = 27;
    this.parkX = 19.4;
    this.root = new THREE.Group();
    game.world.add(this.root);
    addBox(this.root, 1.5, 1.15, 2.1, 1.15, 0.85, 0, 0xf8f9fa);
    addBox(this.root, 1.7, 0.9, 2.5, -0.7, 0.85, 0, 0x4cc9f0);
    addBox(this.root, 0.7, 0.45, 1.2, 1.15, 1.15, 0, 0xdee2e6);
    [[1.5, 0.75], [1.5, -0.75], [-0.8, 0.75], [-0.8, -0.75], [-1.5, 0.75], [-1.5, -0.75]].forEach(([x, z]) => {
      const w = addCyl(this.root, 0.28, 0.28, 0.18, x, 0.28, z, 0x212529, 10);
      w.rotation.x = Math.PI / 2;
    });
    this.bedAnchor = new THREE.Group();
    this.bedAnchor.position.set(-0.7, 1.35, 0);
    this.root.add(this.bedAnchor);
    this.bubble = makeLabel(this.text(), { w: 320, h: 140, sx: 1.8, sy: 0.8 });
    this.bubble.position.set(0, 2.3, 0);
    this.root.add(this.bubble);
    this._txt = this.text();
    this.obstacle = game.addObstacle(0, 0, 0, 0, 'truck');
  }
  text() {
    const left = this.need - this.loaded.length;
    return 'Truck wants\n' + left + 'x ' + CONFIG.parts[this.partId].name + ' crates';
  }
  update(dt) {
    if (this.state === 'arrive') {
      this.x -= dt * 7;
      if (this.x <= this.parkX) {
        this.x = this.parkX;
        this.state = 'wait';
        this.game.ui.milestone('Truck at the dock', CONFIG.parts[this.partId].name + ' crates × ' + this.need);
      }
    } else if (this.state === 'wait') {
      this.patience -= dt;
      if (this.loaded.length >= this.need && (this.loaded.res || 0) === 0) this.pay();
      else if (this.patience <= 0) this.depart(true);
    } else {
      this.x += dt * 9;
      if (this.x > 32) this.dead = true;
    }
    this.root.position.set(this.x, 0, 3.25);
    // Cab blocks the player. The bed stays open so crates can be loaded from the west.
    this.obstacle.minX = this.x + 0.3;
    this.obstacle.maxX = this.x + 2.1;
    this.obstacle.minZ = 2.2;
    this.obstacle.maxZ = 4.3;
    this.obstacle.active = this.state !== 'gone';
    const t = this.text();
    if (t !== this._txt) { this._txt = t; this.bubble.userData.setText(t); }
    gameLayoutTruck(this);
  }
  pay() {
    let total = 0;
    this.loaded.forEach((crate) => {
      total += this.game.econ.saleValue(crate, 1.15);
      this.game.retire(crate);
    });
    this.loaded.length = 0;
    this.game.spawnCash(total, this.game.dock.cash.x, this.game.dock.cash.z);
    this.game.ui.milestone('Truck paid', money(total) + ' for the load');
    this.game.shake = Math.min(0.35, this.game.shake + 0.18);
    Sfx.unlock();
    this.depart(false);
  }
  depart(angry) {
    if (angry) {
      this.loaded.forEach((crate) => {
        crate.committed = false;
        this.game.dock.holding.push(crate);
      });
      this.loaded.length = 0;
      this.game.layoutStack(this.game.dock.holdAnchor, this.game.dock.holding, 'pad');
      this.game.ui.float(this.root.position.clone().setY(2.4), 'Truck left', '#c0392b');
    }
    this.state = 'leave';
  }
}
function gameLayoutTruck(truck) {
  truck.game.layoutStack(truck.bedAnchor, truck.loaded, 'pad');
}

export { Player, Client, Worker, Truck };
