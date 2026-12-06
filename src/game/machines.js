import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Sfx } from '../platform/browser.js';
import { addBox, addCyl, makeLabel } from '../render/assets.js';
import { workshopModel } from '../render/workshop.js';
import { buildItemMesh } from '../render/models.js';
import { damp } from '../core/math.js';
import { freeSlots, cyclePhase, ProductionWindow } from '../core/production.js';

class Machine {
  constructor(game, type, x, z, id) {
    this.game = game;
    this.machineType = type;
    this.id = id || type;
    this.x = x;
    this.z = z;
    this.hw = type === 'lathe' ? 1.25 : type === 'fiveaxis' ? 1.2 : 1.15;
    this.hd = 0.86;
    this.root = new THREE.Group();
    this.root.position.set(x, 0, z);
    this.visual = new THREE.Group();
    this.root.add(this.visual);
    this.root.userData.machine = this;
    game.world.add(this.root);
    this.input = [];
    this.output = [];
    this.input.res = 0;
    this.output.res = 0;
    this.inCap = 4;
    this.outCap = this.id === 'mill' ? CONFIG.starterTray : 8;
    this.lastRecipe = null;
    this.changeover = 0;
    this.state = 'idle';
    this.timer = 0;
    this.cycle = 1;
    this.working = null;
    this.recipe = null;
    this.manual = null;
    this.made = 0;
    this.history = new ProductionWindow();
    this.pop = 1;
    this.buildVisual();
    this.visual.scale.set(1.08, 1.1, 1.03);
    const zPad = this.hd + 0.95;
    const xOff = Math.min(0.95, this.hw * 0.78);
    this.inPad = { x: x - xOff, z: z + zPad };
    this.outPad = { x: x + xOff, z: z + zPad };
    this.inAnchor = new THREE.Group();
    this.outAnchor = new THREE.Group();
    this.inAnchor.position.set(-xOff, 0, zPad);
    this.outAnchor.position.set(xOff, 0, zPad);
    this.root.add(this.inAnchor, this.outAnchor);
    for (const [px, color] of [[-xOff, 0x236f94], [xOff, 0x238759]]) {
      addBox(this.root, 1.2, 0.035, 0.95, px, 0.022, zPad, 0x26343d, 'rubber');
      addBox(this.root, 1.11, 0.015, 0.84, px, 0.047, zPad, color, 'decal');
      for (const pz of [-0.36, 0.36]) addBox(this.root, 1.04, 0.007, 0.026, px, 0.058, zPad + pz, 0xa8ced0, 'decal');
    }
    if (this.id === 'mill') this.outAnchor.add(workshopModel('tray'));
    game.addObstacle(x - this.hw, x + this.hw, z - this.hd, z + this.hd, this.id);
    game.addPad({ x: this.inPad.x, z: this.inPad.z, kind: 'in-' + this.id, use: (p) => this.takeFromPlayer(p) });
    game.addPad({ x: this.outPad.x, z: this.outPad.z, kind: 'out-' + this.id, use: (p) => this.giveToPlayer(p) });
    this.label = makeLabel(this.pretty(), { w: 256, h: 96, sx: 1.5, sy: 0.56 });
    this.label.position.set(0, 2.30, this.hd + 0.2);
    this.root.add(this.label);
    this.setLight(0x8298a8);
  }
  pretty() {
    return this.displayName() + '\n' + this.lineStatus().label;
  }
  trayFree() { return freeSlots(this.outCap, this.output.length, this.output.res || 0); }
  stage() {
    return this.state === 'run' ? cyclePhase(this.timer, this.cycle, this.changeover) : null;
  }
  lineStatus() {
    const stage = this.stage();
    if (stage) return { label: stage, tone: 'run', progress: Math.min(1, this.timer / this.cycle), priority: 2 };
    if (this.state === 'blocked') return { label: 'Clear output tray', tone: 'blocked', progress: 0, priority: 4 };
    if (this.output.length) return { label: 'Parts ready', tone: 'ready', progress: 0, priority: 3 };
    const mode = this.manual ? ({ blank: 'Gear blank', bracket: 'Bracket', shaft: 'Shaft', flange: 'Flange', housing: 'Housing', impeller: 'Impeller' })[this.manual] : '';
    return { label: mode || 'Waiting for stock', tone: 'idle', progress: 0, priority: 1 };
  }
  displayName() {
    return { mill: 'CNC Mill', lathe: 'CNC Lathe', fiveaxis: '5-Axis' }[this.machineType];
  }
  buildVisual() {
    if (this.machineType === 'mill') return this.buildMillModel();
    const v = this.visual;
    const body = this.machineType === 'fiveaxis' ? 0xc98232 : this.machineType === 'lathe' ? 0x33696e : 0xdce3e6;
    addBox(v, this.hw * 2, 0.22, this.hd * 2, 0, 0.12, 0, 0x9aa3ad, 'steel');
    addBox(v, this.hw * 2 - 0.08, 0.08, 0.1, 0, 0.28, this.hd - 0.02, 0xe2b007, 'plastic');
    // A hollow enclosure, so the working tool can be seen through the door.
    const side = 0.16, wallX = this.hw - side / 2;
    for (const x of [-wallX, wallX]) addBox(v, side, 1.47, this.hd * 2 - 0.12, x, 1.03, 0, body, 'paint');
    addBox(v, this.hw * 2 - 0.18, 1.42, 0.13, 0, 1.02, -this.hd + 0.08, 0x212e3b, 'paint');
    addBox(v, this.hw * 2 - 0.08, 0.12, this.hd * 2 - 0.1, 0, 1.76, 0, body, 'paint');
    addBox(v, this.hw * 2 - 0.22, 0.38, this.hd * 2 - 0.15, 0, 0.47, 0, 0x293944, 'paint');
    addBox(v, this.hw * 2 - 0.16, 0.044, 0.06, 0, 0.68, this.hd + 0.003, 0xe8a829, 'paint');
    for (let i = 0; i < 5; i++) addBox(v, 0.027, 0.13, 0.018, -0.77 + i * 0.079, 0.49, this.hd - 0.063, 0x101a22, 'decal');
    addBox(v, 0.29, 0.098, 0.014, this.hw - 0.26, 0.52, this.hd - 0.063, 0xf3c041, 'decal');
    addBox(v, this.hw * 1.30, 0.1, this.hd * 1.28, 0, 0.73, 0.13, 0x8c99a3, 'steel');
    for (let i = -2; i <= 2; i++) addBox(v, this.hw, 0.015, 0.021, 0, 0.785, 0.14 + i * 0.15, 0x263c49, 'decal');
    addBox(v, 0.32, 0.58, 0.16, this.hw - 0.29, 1.24, this.hd, 0x25343f, 'plastic');
    addBox(v, 0.21, 0.17, 0.018, this.hw - 0.29, 1.38, this.hd + 0.089, 0x72deba, 'decal');
    for (let i = 0; i < 3; i++) addBox(v, 0.044, 0.036, 0.02, this.hw - 0.36 + i * 0.07, 1.19, this.hd + 0.09, 0xa8bbc8, 'plastic');
    this.door = new THREE.Group();
    this.door.position.set(-0.15, 1.19, this.hd + 0.035);
    this.doorClosed = this.door.position.x;
    v.add(this.door);
    const w = this.hw * 1.32;
    addBox(this.door, w, 0.65, 0.043, 0, 0, 0, 0x8fbed0, 'glass');
    for (const y of [-0.34, 0.34]) addBox(this.door, w + 0.09, 0.073, 0.07, 0, y, 0, 0x283d4d, 'paint');
    for (const x of [-w / 2, w / 2]) addBox(this.door, 0.075, 0.67, 0.07, x, 0, 0, 0x283d4d, 'paint');
    addBox(this.door, 0.055, 0.26, 0.093, w / 2 - 0.07, -0.05, 0.058, 0x91a1ad, 'steel');
    addCyl(v, 0.043, 0.043, 0.19, this.hw - 0.22, 1.89, this.hd - 0.10, 0x283d4d, 10, 'steel');
    this.light = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.086, 0.14, 12), new THREE.MeshBasicMaterial({ color: 0x8298a8 }));
    this.light.position.set(this.hw - 0.22, 2.03, this.hd - 0.10);
    addBox(v, 1.11, 0.035, 0.037, -0.12, 1.64, 0.57, 0xe5f7ff, 'basic');
    v.add(this.light);
    if (this.machineType === 'lathe') {
      this.chuck = addCyl(v, 0.22, 0.22, 0.28, -0.15, 0.85, 0.1, 0xc5ccd3, 20, 'steel');
      this.chuck.rotation.z = Math.PI / 2;
      addBox(v, 0.9, 0.16, 0.35, 0.25, 0.62, 0.05, 0x3a414a, 'steel');
    } else {
      this.head = new THREE.Group();
      this.head.position.set(0, 1.45, 0.15);
      addBox(this.head, 0.7, 0.22, 0.42, 0, 0, 0, 0xd5dbe2, 'aluminum');
      this.spindle = addCyl(this.head, 0.07, 0.05, 0.42, 0, -0.28, 0, 0xe8eef2, 16, 'steel');
      v.add(this.head);
      this.headBase = 1.45;
    }
    if (this.machineType === 'fiveaxis') {
      addBox(v, 0.28, 0.7, 0.28, 0.35, 1.55, -0.1, 0xe0b15a, 'paint');
    }
    this.barBg = addBox(v, 1.2, 0.08, 0.06, 0, 1.95, 0, 0x14181d, 'plastic');
    this.bar = addBox(v, 1.2, 0.06, 0.07, 0, 1.95, 0.02, 0x3ddc78, 'plastic');
    this.workAnchor = new THREE.Group();
    this.workAnchor.position.set(0, 0.9, 0.2);
    v.add(this.workAnchor);
  }
  buildMillModel() {
    const v = this.visual;
    v.add(workshopModel('millShell'));
    this.door = workshopModel('millDoor');
    this.door.position.set(-0.22, 1.215, 0.864);
    this.doorClosed = this.door.position.x;
    v.add(this.door);
    const pane = addBox(this.door, 1.42, 0.66, 0.024, 0, 0, -0.013, 0xa2d2e3, 'glass');
    // Keep slight reflections without hiding the cutter and blank behind it.
    pane.material = pane.material.clone();
    pane.material.userData.shared = false;
    pane.material.opacity = 0.15;
    pane.material.depthWrite = false;
    this.head = workshopModel('millHead');
    this.headBase = 1.45;
    this.head.position.set(0, this.headBase, 0.15);
    this.spindle = workshopModel('millTool');
    this.head.add(this.spindle);
    v.add(this.head);
    const vise = workshopModel('millVise');
    vise.position.set(0, 0.827, 0.23);
    v.add(vise);
    this.jaws = [-1, 1].map((side) => {
      const jaw = workshopModel('millJaw');
      jaw.position.set(side * 0.43, 0.877, 0.23);
      v.add(jaw);
      return jaw;
    });
    this.workAnchor = new THREE.Group();
    this.workAnchor.position.set(0, 0.841, 0.24);
    v.add(this.workAnchor);
    this.blankPreview = buildItemMesh('stock');
    this.blankPreview.scale.set(2.8, 0.82, 1.06);
    this.bracketPreview = buildItemMesh('part', 'bracket');
    this.bracketPreview.scale.setScalar(1.18);
    this.blankPreview.visible = this.bracketPreview.visible = false;
    this.workAnchor.add(this.blankPreview, this.bracketPreview);
    this.light = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.086, 0.12, 16),
      new THREE.MeshBasicMaterial({ color: 0x8298a8 }));
    this.light.position.set(0.91, 2.09, -0.70);
    v.add(this.light);
    this.barBg = addBox(v, 1.24, 0.046, 0.11, 0, 1.877, 0.727, 0x17242f, 'rubber');
    this.bar = addBox(v, 1.20, 0.049, 0.08, 0, 1.882, 0.743, 0x41dca3, 'basic');
    this.taskLight = new THREE.PointLight(0xd8f4ff, 1.45, 2.35, 2);
    this.taskLight.position.set(-0.35, 1.52, 0.56);
    v.add(this.taskLight);
  }
  setLight(hex) { this.light.material.color.setHex(hex); }
  cycleMode() {
    const seq = this.modeList();
    const cur = this.manual || 'auto';
    const i = seq.indexOf(cur);
    this.manual = seq[(i + 1) % seq.length];
    if (this.manual === 'auto') this.manual = null;
    this.refreshLabel();
    this.game.ui.float(this.root.position.clone().setY(2.4), this.manual ? this.manual : 'AUTO', '#1b2430');
  }
  modeList() {
    if (this.machineType === 'mill') {
      const s = ['auto', 'bracket'];
      if (this.game.flags.housing) s.push('housing');
      if (this.game.flags.gear) s.push('blank');
      return s;
    }
    if (this.machineType === 'lathe') return ['auto', 'shaft', 'flange'];
    return ['auto', 'impeller'];
  }
  defaultRecipe() {
    if (this.machineType === 'lathe') return 'shaft';
    if (this.machineType === 'fiveaxis') return 'impeller';
    return 'bracket';
  }
  autoRecipe() {
    const order = this.game.orderedPartIds();
    for (let i = 0; i < order.length; i++) {
      const id = order[i];
      if (this.machineType === 'mill') {
        if (id === 'bracket' && this.game.shortfall('bracket') > 0) return 'bracket';
        if (id === 'housing' && this.game.flags.housing && this.game.shortfall('housing') > 0) return 'housing';
        if (id === 'gear' && this.game.flags.gear && this.game.blankShortage() > 0) return 'blank';
      } else if (this.machineType === 'lathe') {
        if ((id === 'shaft' || id === 'flange') && this.game.shortfall(id) > 0) return id;
      } else if (id === 'impeller' && this.game.shortfall('impeller') > 0) return 'impeller';
    }
    return null;
  }
  chosenStockRecipe() {
    return this.manual || this.autoRecipe() || this.defaultRecipe();
  }
  needsStock() {
    if (this.input.length + (this.input.res || 0) >= 2) return false;
    const recipe = this.manual || this.autoRecipe();
    if (!recipe || this.trayFree() < (recipe === 'blank' ? 1 : this.game.econ.outputCount())) return false;
    if (recipe === 'blank') return this.game.blankShortage() > this.input.length + (this.input.res || 0);
    return this.game.shortfall(recipe) > this.input.length + (this.input.res || 0);
  }
  accepts(item) {
    if (this.input.length + (this.input.res || 0) >= this.inCap) return false;
    if (item.kind === 'blank') return this.machineType === 'lathe';
    if (item.kind === 'stock' || item.kind === 'cut') return true;
    return false;
  }
  takeFromPlayer(player) {
    const item = player.carry.find((it) => this.accepts(it));
    if (!item) return false;
    return this.game.transfer(item, player.carry, this.input, this.inAnchor, this.inCap);
  }
  giveToPlayer(player) {
    if (!this.output.length) return false;
    if (player.carry.length + (player.carry.res || 0) >= this.game.econ.carryCap()) return false;
    return this.game.transfer(this.output[0], this.output, player.carry, player.carryAnchor, this.game.econ.carryCap());
  }
  recipeFor(item) {
    if (item.kind === 'blank' && this.machineType === 'lathe') {
      return { id: 'gear', kind: 'part', partId: 'gear', time: CONFIG.parts.gear.time };
    }
    if (item.kind !== 'stock' && item.kind !== 'cut') return null;
    let id = this.chosenStockRecipe();
    if (this.machineType === 'fiveaxis') id = 'impeller';
    if (this.machineType === 'lathe' && id === 'blank') id = 'shaft';
    if (id === 'blank') return { id: 'blank', kind: 'blank', partId: 'gear', time: CONFIG.parts.gear.time * 0.85 };
    if (!CONFIG.parts[id]) id = this.defaultRecipe();
    if (this.machineType === 'mill' && id === 'shaft') id = 'bracket';
    if (this.machineType === 'lathe' && (id === 'bracket' || id === 'housing' || id === 'impeller')) id = 'shaft';
    return { id, kind: 'part', partId: id, time: CONFIG.parts[id].time };
  }
  tryStart() {
    if (this.state === 'run') return;
    const item = this.input[0];
    const recipe = item ? this.recipeFor(item) : null;
    const make = recipe && recipe.kind !== 'blank' ? this.game.econ.outputCount() : 1;
    if (this.trayFree() < make) {
      this.state = 'blocked';
      this.setLight(0xff4d4d);
      return;
    }
    if (!item) {
      this.state = 'idle';
      this.setLight(this.output.length ? 0x3ddc78 : 0x8298a8);
      return;
    }
    if (!recipe) {
      this.input.shift();
      this.output.push(item);
      this.game.layoutStack(this.outAnchor, this.output, 'pad');
      return;
    }
    this.input.shift();
    this.working = item;
    this.workAnchor.add(item.mesh);
    item.mesh.position.set(0, 0, 0);
    this.recipe = recipe;
    this._visualStage = null;
    this.make = make;
    this.changeover = this.lastRecipe && this.lastRecipe !== recipe.id ? CONFIG.changeover : 0;
    this.cycle = this.game.econ.cycleTime(recipe.time, item.kind === 'cut') + this.changeover;
    this.timer = 0;
    this.state = 'run';
    this.setLight(0xff9f1c);
  }
  finish() {
    if (this.working) this.game.retire(this.working);
    this.working = null;
    const recipe = this.recipe;
    const batch = [];
    for (let i = 0; i < this.make && this.trayFree() > 0; i++) {
      const item = this.game.createItem(recipe.kind, recipe.partId);
      this.output.push(item);
      batch.push(item);
    }
    this.made += batch.length;
    this.lastRecipe = recipe.id;
    this.state = 'idle';
    this.recipe = null;
    this.setLight(0x3ddc78);
    if (batch.length) this.showEjection({ machineId: this.id, partId: recipe.partId, items: batch });
    this.game.layoutStack(this.outAnchor, this.output, 'pad');
  }
  showEjection(event) {
    // Cosmetics consume the committed batch; they never create or reserve inventory.
    const exit = this.visual.localToWorld(new THREE.Vector3(0, 0.89, 0.75));
    for (const item of event.items) {
      item.eject = {
        start: this.outAnchor.worldToLocal(exit.clone()),
        at: this.game.time
      };
    }
    const tray = this.outAnchor.getWorldPosition(new THREE.Vector3());
    tray.y += 0.26;
    this.game.fx.burst(tray, 0xffcf79, 7);
    Sfx.metalTap();

  }
  update(dt) {
    this.tryStart();
    this.history.record(this.state === 'run' ? 'running' : this.state === 'blocked' ? 'pickup' : 'stock', dt);
    if (this.state === 'run') {
      this.timer += dt;
      if (this.timer >= this.cycle) this.finish();
    }
    const stage = this.stage();
    const cutting = stage === 'Cutting';
    if (stage === 'Clamping' && this._visualStage !== stage) Sfx.clamp();
    this._visualStage = stage;
    if (this.jaws) {
      const bracket = this.recipe?.partId === 'bracket';
      if (this.working) this.working.mesh.visible = !bracket;
      this.blankPreview.visible = Boolean(bracket && stage !== 'Ejecting');
      this.bracketPreview.visible = Boolean(bracket && stage === 'Ejecting');
      const closed = stage === 'Clamping' || cutting;
      this.jaws.forEach((jaw, i) => {
        jaw.position.x = damp(jaw.position.x, (i ? 1 : -1) * (closed ? 0.30 : 0.46), 21, dt);
      });
    }
    if (this.taskLight) this.taskLight.intensity = damp(this.taskLight.intensity, cutting ? 3.8 : 1.45, 11, dt);
    if (cutting && this.spindle) this.spindle.rotation.y += dt * (16 + this.game.econ.levels.spindle * 2);
    if (cutting && this.chuck) this.chuck.rotation.x += dt * 10;
    if (this.head) {
      const f = cutting ? (this.timer - this.changeover) / (this.cycle - this.changeover) : 0;
      this.head.position.y = damp(this.head.position.y, this.headBase - (cutting ? (this.taskLight ? 0.117 : 0.23) + Math.sin(f * 17) * 0.035 : 0), 14, dt);
      this.head.position.x = damp(this.head.position.x, cutting ? Math.sin(f * 9) * 0.25 : 0, 14, dt);
    }
    if (cutting && Math.random() < dt * 7) {
      const coolant = this.head
        ? this.head.localToWorld(new THREE.Vector3((Math.random() - 0.5) * 0.15, -0.36, 0.057))
        : this.root.localToWorld(new THREE.Vector3(0, 0.98, 0.34));
      this.game.fx.burst(coolant, 0x98dce8, 1);
    }
    const p = this.state === 'run' ? Math.min(1, this.timer / this.cycle) : 0;
    this.bar.scale.x = Math.max(0.02, p);
    this.bar.position.x = -0.6 + 0.6 * p;
    if (this.head) this.head.position.z = damp(this.head.position.z, cutting ? 0.29 + Math.cos(this.timer * 8) * 0.13 : 0.15, 12, dt);
    const open = !stage || stage === 'Setting up' || stage === 'Ejecting';
    this.door.position.x = damp(this.door.position.x, this.doorClosed - (open ? 0.42 : 0), 18, dt);
    this.visual.position.x = cutting ? Math.sin(this.game.time * 55) * 0.006 : 0;
    if (this.pop < 1) {
      this.pop = Math.min(1, this.pop + dt / 0.4);
      const s = this.pop * (1 + Math.sin(this.pop * Math.PI) * 0.08);
      this.root.scale.setScalar(Math.max(0.05, s));
    }
    this.refreshLabel();
    this.game.layoutStack(this.inAnchor, this.input, 'pad');
    this.game.layoutStack(this.outAnchor, this.output, 'pad');
  }
  refreshLabel() {
    if (!this.label) return;
    const next = this.pretty();
    if (next !== this._lab) { this._lab = next; this.label.userData.setText(next); }
  }
}

class Station {
  constructor(game, cfg) {
    this.game = game;
    Object.assign(this, cfg);
    this.input = [];
    this.output = [];
    this.input.res = 0;
    this.output.res = 0;
    this.root = new THREE.Group();
    this.root.position.set(cfg.x, 0, cfg.z);
    game.world.add(this.root);
    this.busy = false;
    this.timer = 0;
    this.working = [];
    this.build();
    if (cfg.solid) game.addObstacle(cfg.x - cfg.hw, cfg.x + cfg.hw, cfg.z - cfg.hd, cfg.z + cfg.hd, cfg.id);
  }
  build() { /* overridden via kind in create */ }
  update() {}
}

function buildRack(game) {
  const s = new Station(game, { id: 'rack', kind: 'rack', x: -6.7, z: -4.65, hw: 0.72, hd: 0.5, solid: true, inCap: 0, outCap: 99 });
  s.root.add(workshopModel('rack'));
  const label = makeLabel('Raw stock\nwalk in to grab', { w: 256, h: 128, sx: 1.5, sy: 0.75 });
  label.position.set(0, 2.0, 0.4);
  s.root.add(label);
  s.pad = { x: s.x, z: s.z + s.hd + 0.95 };
  addBox(s.root, 1.45, 0.026, 1.03, 0, 0.025, s.pad.z - s.z, 0x376582, 'paint');
  for (const edge of [-0.45, 0.45]) {
    addBox(s.root, 1.37, 0.007, 0.038, 0, 0.042, s.pad.z - s.z + edge, 0x8ec4d5, 'decal');
  }
  const anchor = new THREE.Group();
  anchor.position.set(0, 0.2, s.hd + 0.2);
  s.root.add(anchor);
  s.outAnchor = anchor;
  game.addPad({
    x: s.pad.x, z: s.pad.z, kind: 'rack',
    use: (player) => {
      const cap = game.econ.carryCap();
      if (player.carry.length + (player.carry.res || 0) >= cap) return false;
      const item = game.createItem('stock');
      const from = new THREE.Vector3(s.x, 1.1, s.z);
      game.flyNew(item, from, player.carry, player.carryAnchor, cap);
      player.everPicked = true;
      return true;
    }
  });
  return s;
}

function buildProcessor(game, cfg) {
  const s = new Station(game, cfg);
  const color = cfg.color;
  addBox(s.root, cfg.hw * 2, 0.22, cfg.hd * 2, 0, 0.12, 0, 0x1c2128, 'steel');
  addBox(s.root, cfg.hw * 2 - 0.1, 0.9, cfg.hd * 2 - 0.1, 0, 0.72, 0, color, 'paint');
  if (cfg.kind === 'saw') {
    s.blade = addCyl(s.root, 0.28, 0.28, 0.05, 0, 0.85, 0.1, 0xdfe6ea, 16);
    s.blade.rotation.z = Math.PI / 2;
  } else if (cfg.kind === 'deburr') {
    s.drum = addCyl(s.root, 0.32, 0.32, 0.7, 0, 0.85, 0, 0xced4da, 14);
    s.drum.rotation.z = Math.PI / 2;
  } else if (cfg.kind === 'inspection') {
    s.scan = addBox(s.root, 0.7, 0.06, 0.08, 0, 1.15, 0.2, 0x4cc9f0, true);
  } else if (cfg.kind === 'packing') {
    addBox(s.root, 0.4, 0.3, 0.4, 0, 1.15, 0, 0xc68642);
  }
  const label = makeLabel(cfg.title, { w: 256, h: 96, sx: 1.45, sy: 0.55 });
  label.position.set(0, 1.7, cfg.hd);
  s.root.add(label);
  s.pad = { x: cfg.x, z: cfg.z + cfg.hd + 0.95 };
  s.inAnchor = new THREE.Group();
  s.outAnchor = new THREE.Group();
  s.inAnchor.position.set(-0.28, 0, cfg.hd + 0.15);
  s.outAnchor.position.set(0.28, 0, cfg.hd + 0.55);
  s.root.add(s.inAnchor, s.outAnchor);
  s.inCap = cfg.inCap || 6;
  s.outCap = cfg.outCap || 6;
  game.addPad({
    x: s.pad.x, z: s.pad.z, kind: cfg.kind,
    use: (player) => interactProcessor(game, s, player)
  });
  s.tick = (dt) => tickProcessor(game, s, dt);
  return s;
}
function interactProcessor(game, s, player) {
  if (s.output.length && player.carry.length + (player.carry.res || 0) < game.econ.carryCap()) {
    return game.transfer(s.output[0], s.output, player.carry, player.carryAnchor, game.econ.carryCap());
  }
  const item = player.carry.find((it) => processorAccepts(s, it));
  if (!item) return false;
  if (s.input.length + (s.input.res || 0) >= s.inCap) return false;
  return game.transfer(item, player.carry, s.input, s.inAnchor, s.inCap);
}
function processorAccepts(s, item) {
  if (s.kind === 'saw') return item.kind === 'stock';
  if (s.kind === 'deburr') return item.kind === 'part' && !item.deburred;
  if (s.kind === 'inspection') return item.kind === 'part' && !item.inspected;
  if (s.kind === 'packing') return item.kind === 'part';
  return false;
}
function tickProcessor(game, s, dt) {
  if (s.blade) s.blade.rotation.x += dt * (s.busy ? 14 : 1);
  if (s.drum) s.drum.rotation.x += dt * (s.busy ? 6 : 0.2);
  if (s.scan) s.scan.position.x = Math.sin(game.time * 3) * 0.28;
  if (s.busy) {
    s.timer += dt;
    if (s.timer >= s.cycle) {
      if (s.kind === 'saw') {
        game.retire(s.working[0]);
        s.output.push(game.createItem('cut'));
      } else if (s.kind === 'deburr') {
        const it = s.working[0];
        it.deburred = true;
        it.bonus = Math.max(it.bonus || 1, CONFIG.deburrMult);
        s.output.push(it);
      } else if (s.kind === 'inspection') {
        const it = s.working[0];
        it.inspected = true;
        it.tip = Math.max(it.tip || 0, CONFIG.inspectTip);
        s.output.push(it);
      } else if (s.kind === 'packing') {
        const partId = s.working[0].partId;
        s.working.forEach((it) => game.retire(it));
        const crate = game.createItem('crate', partId);
        s.output.push(crate);
      }
      s.working = [];
      s.busy = false;
      game.layoutStack(s.outAnchor, s.output, 'pad');
    }
  } else if (s.kind === 'packing') {
    const counts = {};
    s.input.forEach((it) => { if (it.kind === 'part') counts[it.partId] = (counts[it.partId] || 0) + 1; });
    let pick = null;
    Object.keys(counts).forEach((id) => { if (counts[id] >= 3 && !pick) pick = id; });
    if (pick && s.output.length + (s.output.res || 0) < s.outCap) {
      const grabbed = [];
      for (let i = s.input.length - 1; i >= 0 && grabbed.length < 3; i--) {
        if (s.input[i].partId === pick && s.input[i].kind === 'part') grabbed.push(s.input.splice(i, 1)[0]);
      }
      s.working = grabbed;
      s.busy = true;
      s.timer = 0;
      s.cycle = 0.85;
    }
  } else if (s.input.length && s.output.length + (s.output.res || 0) < s.outCap) {
    const item = s.input[0];
    if (!processorAccepts(s, item)) {
      s.input.shift();
      s.output.push(item);
    } else {
      s.input.shift();
      s.working = [item];
      s.busy = true;
      s.timer = 0;
      s.cycle = s.kind === 'saw' ? 0.55 : s.kind === 'deburr' ? 0.5 : 0.45;
    }
  }
  // Eject anything that landed in input but can never process (safety).
  if (!s.busy) {
    for (let i = s.input.length - 1; i >= 0; i--) {
      const it = s.input[i];
      if (!processorAccepts(s, it) && s.output.length < s.outCap) {
        s.input.splice(i, 1);
        s.output.push(it);
      }
    }
  }
  game.layoutStack(s.inAnchor, s.input, 'pad');
  game.layoutStack(s.outAnchor, s.output, 'pad');
}

function buildCounter(game) {
  const x = 3.55;
  const z = 6.05;
  const hw = 2.55;
  const hd = 0.42;
  const root = new THREE.Group();
  root.position.set(x, 0, z);
  game.world.add(root);
  root.add(workshopModel('counter'));
  const label = makeLabel('Order counter', { w: 256, h: 80, sx: 1.6, sy: 0.5 });
  label.position.set(0, 1.7, 0);
  root.add(label);
  game.addObstacle(x - hw, x + hw, z - hd, z + hd, 'counter');
  const serve = { x: x - 1.15, z: z - hd - 1.0 };
  const cash = { x: x + 1.35, z: z - hd - 1.0 };
  const shelfAnchor = new THREE.Group();
  shelfAnchor.position.set(-0.4, 1.05, 0);
  root.add(shelfAnchor);
  const counter = {
    id: 'counter', root, shelf: [], serve, cash, shelfAnchor, stand: { x: x - 1.15, z: z - hd - 1.55 }
  };
  counter.shelf.res = 0;
  game.addPad({
    x: serve.x, z: serve.z, kind: 'serve',
    use: (player) => {
      const item = player.carry.find((it) => it.kind === 'part' || it.kind === 'crate');
      if (!item) {
        if (player.carry.length && game.time - (game._hintAt || 0) > 1.4) {
          game._hintAt = game.time;
          game.ui.float(player.root.position.clone().setY(2), 'Finish it before serving', '#c0392b');
        }
        return false;
      }
      if (counter.shelf.length + (counter.shelf.res || 0) >= 18) return false;
      return game.transfer(item, player.carry, counter.shelf, shelfAnchor, 18);
    }
  });
  game.addPad({
    x: cash.x, z: cash.z, kind: 'cash',
    use: () => game.collectNearestCash(cash.x, cash.z, 1.4)
  });
  game.counter = counter;
  return counter;
}

function buildDock(game) {
  const root = new THREE.Group();
  root.position.set(16.2, 0, 3.25);
  game.world.add(root);
  addBox(root, 6.2, 0.12, 3.4, 0, 0.06, 0, 0x9aa3ab, 'concrete');
  addBox(root, 0.2, 0.9, 3.2, -3, 0.5, 0, 0xf5c518);
  addBox(root, 0.2, 0.9, 3.2, 3, 0.5, 0, 0xf5c518);
  const label = makeLabel('Loading dock', { w: 256, h: 80, sx: 1.8, sy: 0.55 });
  label.position.set(0, 1.6, 0);
  root.add(label);
  const holdAnchor = new THREE.Group();
  holdAnchor.position.set(-1.2, 0.2, 0);
  root.add(holdAnchor);
  const dock = {
    id: 'dock', root, holding: [], holdAnchor,
    pad: { x: 15.3, z: 3.25 },
    cash: { x: 13.6, z: 4.5 }
  };
  dock.holding.res = 0;
  game.addPad({
    x: dock.pad.x, z: dock.pad.z, kind: 'dock',
    use: (player) => loadDock(game, dock, player)
  });
  game.addPad({
    x: dock.cash.x, z: dock.cash.z, kind: 'dock-cash',
    active: () => game.flags.dock,
    use: () => game.collectNearestCash(dock.cash.x, dock.cash.z, 1.6)
  });
  game.dock = dock;
  return dock;
}
function loadDock(game, dock, player) {
  const truck = game.truck;
  if (truck && truck.state === 'wait') {
    const crate = player.carry.find((it) => it.kind === 'crate' && it.partId === truck.partId);
    if (!crate) return false;
    if (truck.loaded.length >= truck.need) return false;
    const ok = game.transfer(crate, player.carry, truck.loaded, truck.bedAnchor, truck.need);
    if (ok) crate.committed = true;
    return ok;
  }
  return false;
}

export { Machine, Station, buildRack, buildProcessor, buildCounter, buildDock, loadDock };
