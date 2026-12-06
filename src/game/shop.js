import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Save, Input, Sfx } from '../platform/browser.js';
import { mat, addBox, addCyl, makeLabel, disposeTree, scaleUVs, makeCanvasTex } from '../render/assets.js';
import { $ } from '../platform/dom.js';
import { money } from '../core/math.js';
import { buildItemMesh } from '../render/models.js';
import { FX } from '../render/effects.js';
import { EconomyManager } from './economy.js';
import { Player, Client, Worker, Truck } from './actors.js';
import { Machine, buildRack, buildProcessor, buildCounter, buildDock } from './machines.js';
import { UIManager, Tutorial } from '../ui/interface.js';

const UP = new THREE.Vector3(0, 1, 0);

class Game {
  constructor(scene, camera, opts) {
    this.scene = scene;
    this.camera = camera;
    opts = opts || {};
    this.flags = { mill: true };
    this.world = new THREE.Group();
    scene.add(this.world);
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.48, 24),
      new THREE.MeshBasicMaterial({ color: 0xffd23a, side: THREE.DoubleSide, depthWrite: false })
    );
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.position.y = 0.04;
    this.marker.visible = false;
    this.marker.renderOrder = 2;
    this.world.add(this.marker);
    this.obstacles = [];
    this.pads = [];
    this.machines = [];
    this.stations = [];
    this.clients = [];
    this.workers = [];
    this.liveItems = [];
    this.flyers = [];
    this.cashPiles = [];
    this.time = 0;
    this.uid = 1;
    this.level = 1;
    this.servedOnce = false;
    this.starterChoice = 'boots';
    this.operatorPriority = null;
    this.spawnIn = 0.4;
    this.truckIn = 8;
    this.shake = 0;
    this.look = new THREE.Vector3(0, 0, 0.35);
    this.camReady = false;
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this.econ = new EconomyManager(this, opts.prestige, opts.lifetime);
    this.ui = new UIManager(this);
    this.fx = new FX(this.world);
    this.buildWorld();
    this.player = new Player(this);
    this.tutorial = new Tutorial(this);
    this.spawnClient(true);
    if (opts.save) this.importState(opts.save);
    this.ui.update();
    this.updateCamera(1 / 60);
    this._saveT = 0;
  }
  exportState() {
    const flags = {};
    const paid = {};
    CONFIG.unlocks.forEach((u) => {
      const rec = u._rec;
      if (!rec) return;
      if (rec.done) flags[u.id] = true;
      else if (rec.paid > 0) paid[u.id] = rec.paid;
    });
    const workers = {};
    this.workers.forEach((w) => { workers[w.role] = (workers[w.role] || 0) + 1; });
    return {
      v: 1,
      cash: this.econ.cash,
      runEarned: this.econ.runEarned,
      lifetime: this.econ.lifetime,
      prestige: this.econ.prestige,
      level: this.level,
      servedOnce: !!this.servedOnce,
      levels: Object.assign({}, this.econ.levels),
      flags: flags,
      paid: paid,
      workers: workers,
      starterChoice: this.starterChoice,
      operatorPriority: this.operatorPriority,
      sound: Input.soundWanted
    };
  }
  importState(data) {
    const econ = this.econ;
    econ.cash = Math.max(0, Math.round(data.cash) || 0);
    econ.runEarned = Math.max(0, Math.round(data.runEarned) || 0);
    econ.lifetime = Math.max(0, Math.round(data.lifetime) || 0);
    econ.prestige = Math.max(1, Number(data.prestige) || 1);
    if (data.levels && typeof data.levels === 'object') {
      Object.keys(econ.levels).forEach((k) => {
        const n = Math.round(Number(data.levels[k]));
        if (n >= 0 && n < 100) econ.levels[k] = n;
      });
    }
    this.level = Math.max(1, Math.round(Number(data.level)) || 1);
    this.servedOnce = !!data.servedOnce;
    const flags = data.flags || {};
    this.starterChoice = flags.boot && data.starterChoice === 'cart' ? 'cart' : 'boots';
    this.operatorPriority = data.operatorPriority ?? null;
    if (econ.runEarned > 0 || this.servedOnce || Object.keys(flags).length) this.tutorial.t = 999;
    CONFIG.unlocks.forEach((u) => {
      if (!flags[u.id] || !u._rec || u._rec.done) return;
      u._rec.paid = u.cost;
      this.finishUnlock(u._rec, true);
    });
    const paid = data.paid || {};
    CONFIG.unlocks.forEach((u) => {
      const rec = u._rec;
      if (!rec || rec.done) return;
      const n = Math.round(Number(paid[u.id]));
      if (n > 0) {
        rec.paid = Math.min(u.cost - 1, n);
        const text = u.name + '\n' + money(u.cost - rec.paid);
        rec._t = text;
        if (rec.label && rec.label.userData.setText) rec.label.userData.setText(text);
      }
    });
    const workers = data.workers || {};
    ['operator', 'hauler', 'cashier', 'forklift'].forEach((role) => {
      const cap = role === 'forklift' ? 1 : 3;
      const want = Math.max(0, Math.min(cap, Math.round(Number(workers[role])) || 0));
      let have = this.workers.filter((w) => w.role === role).length;
      while (have < want) {
        this.spawnWorker(role);
        have += 1;
      }
    });
    if (data.sound === false) {
      Input.soundWanted = false;
      $('btn-sound').textContent = 'Sound off';
    }
    this.recolorFloors();
    this.syncGates();
  }
  syncGates() {
    this.obstacles.forEach((o) => {
      if (!o.gate || !o.mesh) return;
      const open = !!this.flags[o.gate];
      o.mesh.visible = !open;
      if (open) o.active = false;
    });
  }
  recolorFloors() {
    const colors = { garage: 0xbdc9d1, workshop: 0xd2c6a9, factory: 0x9cbbc9, industrial: 0xb2c7b9 };
    Object.keys(CONFIG.zones).forEach((name) => {
      const zone = CONFIG.zones[name];
      const group = this['floor_' + name];
      if (!group) return;
      const locked = !!(zone.flag && !this.flags[zone.flag]);
      const color = locked ? 0x6e818f : colors[name];
      group.traverse((obj) => {
        if (!obj.isMesh || obj.userData.base == null) return;
        obj.material = mat(color, { kind: 'concrete' });
        obj.userData.base = color;
      });
    });
  }
  unmount() {
    disposeTree(this.world);
    this.scene.remove(this.world);
  }
  buildWorld() {
    this.yard();
    this.floors();
    this.walls();
    this.sign();
    this.stations.push(buildRack(this));
    this.counter = buildCounter(this);
    this.dock = null;
    const mill = new Machine(this, 'mill', 0.05, -4.7, 'mill');
    this.machines.push(mill);
    CONFIG.unlocks.forEach((u) => this.makeUnlock(u));
    this.detailShop();
  }
  yard() {
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(115, 115), mat(0x495967, { kind: 'concrete' }));
    scaleUVs(yard.geometry, 14);
    yard.rotation.x = -Math.PI / 2;
    yard.position.y = -0.11;
    yard.receiveShadow = true;
    this.world.add(yard);
    // The shop is an isometric cutaway, sitting on a framed industrial site.
    addBox(this.world, 49,0.10,34,1,-0.12,-4,0x677886,'concrete');
    addBox(this.world, 45,0.04,3.2,0,-0.045,11,0x364754,'paint');
    for (let x=-20; x<=20; x+=4) addBox(this.world,1.94,0.015,0.066,x,-0.015,11,0xadb6b4,'decal');
  }
  floors() {
    const colors = { garage: 0xbdc9d1, workshop: 0xd2c6a9, factory: 0x9cbbc9, industrial: 0xb2c7b9 };
    Object.keys(CONFIG.zones).forEach((name) => {
      const zone = CONFIG.zones[name];
      const group = new THREE.Group();
      group.userData.zone = name;
      const locked = !!(zone.flag && !this.flags[zone.flag]);
      const color = locked ? 0x6e818f : colors[name];
      const w = zone.vx1 - zone.vx0;
      const d = zone.vz1 - zone.vz0;
      const slab = addBox(group, w, 0.22, d, zone.vx0 + w / 2, -0.11, zone.vz0 + d / 2, color, 'concrete');
      slab.userData.base = color;
      this.world.add(group);
      this['floor_' + name] = group;
    });
    // Painted route in the garage: rack to mill to counter.
    [[-6.7, -3.2, 0.35, 0.08], [-4.2, -3.0, 0.35, 0.08], [-2.2, -2.9, 0.35, 0.08], [-0.9, -2.6, 0.2, 0.5], [0.9, -2.2, 0.2, 0.5], [1.4, 0.2, 0.2, 0.6], [1.8, 2.2, 0.2, 0.6], [2.2, 3.8, 0.2, 0.5]].forEach((s) => {
      addBox(this.world, s[2], 0.015, s[3], s[0], 0.012, s[1], 0xe2b007, 'decal');
    });
  }
  setZoneVisual(name, open) {
    const g = this['floor_' + name];
    if (!g) return;
    g.visible = true;
    g.position.y = open ? 0 : -0.02;
    g.traverse((o) => { if (o.isMesh) o.material = mat(open ? o.userData.base || o.material.color.getHex() : 0xb0b8c0); });
  }
  walls() {
    const segs = [
      // south
      { x: 0, z: 9, w: 18, d: 0.35 },
      // north sides + factory gate
      { x: -7.25, z: -7, w: 3.5, d: 0.4 },
      { x: 0, z: -7, w: 11, d: 0.4, gate: 'factory' },
      { x: 7.25, z: -7, w: 3.5, d: 0.4 },
      // west
      { x: -9, z: -4.5, w: 0.4, d: 5 },
      { x: -9, z: 1.5, w: 0.4, d: 7, gate: 'workshop' },
      { x: -9, z: 7, w: 0.4, d: 4 },
      // east
      { x: 9, z: -4.5, w: 0.4, d: 5 },
      { x: 9, z: 1.5, w: 0.4, d: 7, gate: 'industrial' },
      { x: 9, z: 7, w: 0.4, d: 4 },
      // outer shells
      { x: -21, z: 1, w: 0.35, d: 16 },
      { x: 0, z: -19, w: 18, d: 0.35 },
      { x: 23, z: 0.5, w: 0.35, d: 17 },
      { x: 16, z: -8, w: 14, d: 0.35 },
      { x: 16, z: 9, w: 14, d: 0.35 },
      { x: -15, z: -7, w: 12, d: 0.35 },
      { x: -15, z: 9, w: 12, d: 0.35 }
    ];
    segs.forEach((s, i) => {
      const group = new THREE.Group();
      const back = s.z <= -6 || s.x <= -8.9;
      const tall = back ? (s.gate ? 2.75 : 2.97) : 0.67;
      addBox(group, s.w, tall, s.d, 0, tall / 2, 0, back ? 0x718798 : 0x617789, 'paint');
      addBox(group, s.w + 0.03, 0.16, s.d + 0.04, 0, tall - 0.03, 0, 0x283944, 'paint');
      addBox(group, s.w + 0.015, 0.18, s.d + 0.015, 0, 0.12, 0, 0x314450, 'paint');
      const isWide = s.w > s.d;
      if (back || s.gate) {
        const len = isWide ? s.w : s.d;
        const front = isWide ? s.d / 2 + 0.012 : s.w / 2 + 0.012;
        const count = Math.max(2, Math.ceil(len / 3.2));
        for (let j = 0; j <= count; j++) {
          const n = (j / count - 0.5) * (len - 0.14);
          addBox(group, isWide ? 0.10 : 0.070, tall - 0.18, isWide ? 0.070 : 0.10,
            isWide ? n : front, tall/2, isWide ? front : n, 0x314854, 'paint');
        }
        if (s.gate && back) {
          for (let j=1;j<=9;j++) addBox(group,isWide ? len-0.22 : 0.025,0.025,isWide ? 0.025 : len-0.22,
            isWide ? 0 : front+0.035,j*0.23,isWide ? front+0.035 : 0,0x48616e,'decal');
        }
      }
      group.position.set(s.x, 0, s.z);
      this.world.add(group);
      const obs = this.addObstacle(s.x - s.w / 2, s.x + s.w / 2, s.z - s.d / 2, s.z + s.d / 2, 'wall' + i);
      obs.gate = s.gate || null;
      obs.mesh = group;
    });
  }
  sign() {
    // Back-wall billboard. The label is a sprite, so the words stay readable from the isometric camera.
    const board = new THREE.Group();
    addBox(board, 0.08, 2.5, 0.08, -1.15, -1.25, 0, 0xc5ccd3, 'steel');
    addBox(board, 0.08, 2.5, 0.08, 1.15, -1.25, 0, 0xc5ccd3, 'steel');
    addBox(board, 2.5, 0.06, 0.06, 0, 0.42, 0, 0xe2b007, 'plastic');
    const label = makeLabel('CNC READY', { w: 512, h: 150, sx: 2.35, sy: 0.68, bg: '#1d2a3a', fg: '#ffffff' });
    board.add(label);
    board.position.set(5.85, 2.55, -6.55);
    this.world.add(board);
    this.addObstacle(4.6, 7.1, -6.75, -6.35, 'sign');
  }
  detailShop() {
    const floor = this.world;
    const paint = (x,z,w,d,c) => addBox(floor,w,0.012,d,x,0.008,z,c,'decal');
    // Painted traffic lanes and darker work cells break up the slab and orient the player.
    paint(-4.25,-3.38,7.7,1.15,0x7897a5);
    paint(-0.04,-4.84,3.6,2.72,0x465e70);
    // Matte isolation mat, pale safety stencils and an amber perimeter frame the workcell.
    const edge = (x,z,w,d) => addBox(floor,w,0.011,d,x,0.024,z,0xeac374,'decal');
    for (const x of [-1.85, 1.77]) edge(x,-4.84,0.055,2.74);
    for (const z of [-6.2, -3.47]) edge(-0.04,z,3.62,0.055);
    for (let i=0;i<5;i++) {
      const stripe = edge(-1.68+i*0.135,-3.54,0.058,0.162);
      stripe.rotation.y = -Math.PI/4;
    }
    paint(2.3,1.25,1.45,7.6,0x86a497);
    paint(3.62,5.55,5.62,2.10,0x8ea69b);
    paint(0.0,0.6,1.6,2.24,0xb5bfbe);
    for(const [title,x,z,w] of [['01  /  MATERIALS',-5.9,-2.12,2.55],
                               ['CNC  /  CELL 01',0.0,-5.84,2.55],
                               ['SHIPPING',4.67,4.69,2.0],
                               ['02',-15.2,0.8,2.2],['03',0,-13.8,2.2],['04',15.9,0,2.2]]) {
      const tex = makeCanvasTex(256,(ctx)=>{
        ctx.clearRect(0,0,256,256);
        ctx.fillStyle='rgba(222,235,241,.78)';
        ctx.font=title.length<4?'800 130px sans-serif':'800 29px sans-serif';
        ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillText(title,128,128,247);
      });
      // makeCanvasTex defaults to shared resources; these belong to this shop instance.
      tex.userData.shared=false;
      const stencil = new THREE.Mesh(new THREE.PlaneGeometry(w,w),new THREE.MeshBasicMaterial({
        map:tex,transparent:true,depthWrite:false }));
      stencil.rotation.x=-Math.PI/2;
      stencil.position.set(x,0.024,z);
      floor.add(stencil);
    }
    const lane = (x,z,w,d) => addBox(floor,w,0.017,d,x,0.017,z,0xc8a34c,'decal');
    lane(-7.95,1.1,0.055,12.8); lane(7.86,1.1,0.055,12.8);
    lane(0,-5.86,15.9,0.055); lane(0,7.5,15.9,0.055);
    for(let i=0;i<6;i++) lane(-3.52+i*0.29,3.54,0.14,1.3);
    for (let x=-6; x<=6; x+=2.4) {
      addBox(floor,1.64,0.06,0.055,x,1.73,-6.57,0xd6a747,'paint');
    }
    // Back-wall fixtures and visual landmarks stay off the playable floor.
    for (const x of [-6.35,-1.85,2.7,6.65]) {
      addBox(floor,1.70,0.14,0.19,x,2.46,-6.53,0x263845,'paint');
      addBox(floor,1.48,0.063,0.046,x,2.45,-6.414,0xe0f6ff,'basic');
    }
    for (const x of [-4.35, 3.6]) {
      addBox(floor,1.1,0.62,0.26,x,0.4,-6.71,0x354d5b,'paint');
      addBox(floor,1.02,0.075,0.285,x,0.73,-6.68,0x6a8190,'steel');
      for(let i=0;i<3;i++) addBox(floor,0.72,0.04,0.03,x,0.24+i*0.17,-6.55,0xc4d1da,'steel');
    }
    for (const [x,z] of [[-8.25,-5.55],[8.21,-5.55],[-8.25,6.74],[8.21,6.74]]) {
      addCyl(floor,0.09,0.12,0.58,x,0.30,z,0xe8a829,12,'paint');
      addCyl(floor,0.092,0.092,0.08,x,0.43,z,0x273740,12,'paint');
    }
    for(const [title,x,z] of [['01  /  MACHINE SHOP',-4.2,-6.29],['02  /  WORKSHOP',-15,-6.18],['03  /  PRODUCTION',0,-17.8],['04  /  SHIPPING',16,-7.25]]) {
      const id = makeLabel(title,{w:420,h:82,sx:2.9,sy:0.52,bg:'#233846',fg:'#fcdb92'});
      id.position.set(x,3.23,z+0.09);
      floor.add(id);
    }
  }
  addObstacle(minX, maxX, minZ, maxZ, id) {
    const o = { minX, maxX, minZ, maxZ, id, active: true, gate: null };
    this.obstacles.push(o);
    return o;
  }
  addPad(pad) {
    pad.radius = pad.radius || CONFIG.interact;
    if (!pad.active) pad.active = () => true;
    this.pads.push(pad);
    return pad;
  }
  makeUnlock(u) {
    const padPos = this.unlockPadPosition(u);
    const root = new THREE.Group();
    root.position.set(padPos.x, 0.03, padPos.z);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.08, 20), new THREE.MeshBasicMaterial({ color: 0xffd23a }));
    root.add(disc);
    const label = makeLabel(u.name + '\n' + money(u.cost), { w: 320, h: 160, sx: 1.55, sy: 0.78 });
    label.position.y = 0.85;
    root.add(label);
    this.world.add(root);
    let ghost = null;
    if (u.type === 'machine' || u.type === 'station') {
      ghost = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.2), mat(0x9ad0ff, { basic: true, opacity: 0.18 }));
      ghost.position.set(u.x, 0.7, u.z);
      this.world.add(ghost);
    }
    const rec = {
      cfg: u, root, disc, label, ghost, paid: 0, done: false, bank: 0,
      x: padPos.x, z: padPos.z,
      active: () => u.id !== 'boot' && !rec.done && u.requires.every((id) => this.flags[id]),
      drain: (dt) => this.drainUnlock(rec, dt),
      use: null
    };
    this.addPad(rec);
    rec.root.visible = false;
    if (ghost) ghost.visible = false;
    u._rec = rec;
  }
  unlockPadPosition(u) {
    if (u.type === 'machine') {
      const hd = 0.86;
      return { x: u.x, z: u.z + hd + 0.95 };
    }
    if (u.type === 'station') {
      const hd = u.station === 'saw' ? 0.55 : 0.62;
      return { x: u.x, z: u.z + hd + 0.95 };
    }
    return { x: u.x, z: u.z };
  }
  drainUnlock(rec, dt) {
    if (!rec.active() || rec.done) return;
    const playerOn = Math.hypot(this.player.root.position.x - rec.x, this.player.root.position.z - rec.z) <= CONFIG.interact;
    if (!playerOn || this.econ.cash <= 0 || rec.paid >= rec.cfg.cost) return;
    const rate = Math.max(18, rec.cfg.cost * 0.55);
    rec.bank += rate * dt;
    let pay = Math.floor(rec.bank);
    rec.bank -= pay;
    pay = Math.min(pay, this.econ.cash, rec.cfg.cost - rec.paid);
    if (pay > 0) {
      this.econ.cash -= pay;
      rec.paid += pay;
      if (Math.random() < 0.35) this.fx.burst(new THREE.Vector3(rec.x, 0.4, rec.z), 0xffd23a, 1);
    }
    const left = rec.cfg.cost - rec.paid;
    const text = rec.cfg.name + '\n' + (left <= 0 ? 'READY' : money(left));
    if (text !== rec._t) { rec._t = text; rec.label.userData.setText(text); }
    if (rec.paid >= rec.cfg.cost) this.finishUnlock(rec);
  }
  buyStarter(choice) {
    const rec = CONFIG.unlocks[0]._rec;
    if (!rec || rec.done || this.econ.runEarned <= 0 || !['boots', 'cart'].includes(choice)) return false;
    if (!this.econ.spend(rec.cfg.cost - rec.paid)) return false;
    rec.paid = rec.cfg.cost;
    this.starterChoice = choice;
    this.finishUnlock(rec);
    Save.write(this);
    return true;
  }
  finishUnlock(rec, quiet) {
    if (rec.done) return;
    rec.done = true;
    const u = rec.cfg;
    this.flags[u.id] = true;
    rec.root.visible = false;
    if (rec.ghost) { this.world.remove(rec.ghost); disposeTree(rec.ghost); rec.ghost = null; }
    if (u.type === 'stat' && !quiet && !(u.id === 'boot' && this.starterChoice === 'cart')) this.econ.levels[u.stat] += u.amount;
    if (u.type === 'machine') {
      this.buildMachine(u);
      if (quiet) {
        const built = this.machines[this.machines.length - 1];
        built.pop = 1;
        built.root.scale.setScalar(1);
      }
    }
    if (u.type === 'station') this.buildStation(u);
    if (u.type === 'zone') this.openZone(u);
    if (u.type === 'hire') this.spawnWorker(u.role);
    if (u.type === 'dock') {
      this.dock = buildDock(this);
      this.truckIn = quiet ? 8 : 4;
    } else if (u.type === 'office') this.buildOffice(!!quiet);
    if (quiet) return;
    if (u.type === 'flag') this.ui.milestone(u.name, u.blurb);
    if (u.type === 'dock') this.ui.milestone('Loading dock open', 'Trucks will pull up for crate orders');
    if (u.type !== 'flag' && u.type !== 'dock') {
      const titles = { stat: 'Upgrade installed', machine: 'New machine unlocked!', station: 'New station unlocked!', zone: 'Shop expanded!', hire: 'Crew hired', office: 'Office open' };
      this.ui.milestone(titles[u.type] || 'Unlocked', u.id === 'boot' && this.starterChoice === 'cart' ? 'Stock Cart' : u.name);
    }
    this.shake = Math.min(0.4, this.shake + (u.type === 'zone' ? 0.28 : 0.12));
    Sfx.unlock();
    if (u.pan) this.pan = { x: u.pan[0], z: u.pan[1], t: 0, dur: 2.5 };
  }
  buildMachine(u) {
    const id = u.id === 'mill2' ? 'mill2' : u.machine;
    const m = new Machine(this, u.machine, u.x, u.z, id);
    m.pop = 0.05;
    m.root.scale.setScalar(0.05);
    this.machines.push(m);
    if (this.blocked(this.player.root.position.x, this.player.root.position.z, CONFIG.player.radius)) {
      this.player.root.position.z += 1.5;
    }
  }
  buildStation(u) {
    const map = {
      saw: { kind: 'saw', title: 'Manual saw', color: 0x6c757d, hw: 0.7, hd: 0.55 },
      deburr: { kind: 'deburr', title: 'Deburr', color: 0x495057, hw: 0.8, hd: 0.62 },
      inspection: { kind: 'inspection', title: 'Inspection', color: 0x1d3557, hw: 0.8, hd: 0.62 },
      packing: { kind: 'packing', title: 'Packing', color: 0xbc6c25, hw: 0.85, hd: 0.65 }
    };
    const spec = map[u.station];
    const s = buildProcessor(this, Object.assign({ id: u.id, x: u.x, z: u.z, solid: true }, spec));
    this.stations.push(s);
  }
  openZone(u) {
    this.flags[u.zone] = true;
    this.obstacles.forEach((o) => { if (o.gate === u.zone) o.active = false; });
    // Hide the gate wall meshes that share this gate id. They were stored only on the obstacle.
    this.world.traverse((obj) => {
      if (obj.userData && obj.userData.gate === u.zone) obj.visible = false;
    });
  }
  buildOffice(quiet) {
    const root = new THREE.Group();
    root.position.set(14.6, 0, -4.3);
    addBox(root, 2.4, 1.0, 1.4, 0, 0.5, 0, 0xe7dfd2, 'paint');
    addBox(root, 1.1, 0.08, 0.6, 0, 1.02, 0, 0x6f4e37);
    addBox(root, 0.7, 0.45, 0.05, 0.4, 1.25, -0.3, 0x48cae4, true);
    addBox(root, 0.4, 0.45, 0.4, -0.7, 0.25, 0.4, 0x343a40);
    this.world.add(root);
    this.addObstacle(14.6 - 1.2, 14.6 + 1.2, -4.3 - 0.7, -4.3 + 0.7, 'office');
    this.officePos = new THREE.Vector3(14.6, 1.4, -4.3);
    if (!quiet) this.ui.milestone('Office open', 'The shop now earns passive income');
  }
  spawnWorker(role) {
    const spots = { operator: [-6.2, -2.2], hauler: [1.5, -2.2], cashier: [2.2, 3.6], forklift: [14, 5.2] };
    const s = spots[role];
    const w = new Worker(this, role, s[0], s[1]);
    this.workers.push(w);
    this.flags[role] = true;
  }
  station(id) { return this.stations.find((s) => s.id === id); }
  inside(x, zz, r) {
    const names = Object.keys(CONFIG.zones);
    for (let i = 0; i < names.length; i++) {
      const zone = CONFIG.zones[names[i]];
      if (zone.flag && !this.flags[zone.flag]) continue;
      if (x >= zone.x0 + r && x <= zone.x1 - r && zz >= zone.z0 + r && zz <= zone.z1 - r) return true;
    }
    return false;
  }
  blocked(x, z, r) {
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      if (!o.active) continue;
      if (o.gate && this.flags[o.gate]) continue;
      const cx = Math.max(o.minX, Math.min(x, o.maxX));
      const cz = Math.max(o.minZ, Math.min(z, o.maxZ));
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  }
  moveBody(pos, dx, dz, r) {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.2));
    const sx = dx / steps;
    const sz = dz / steps;
    for (let i = 0; i < steps; i++) {
      const nx = pos.x + sx;
      if (this.inside(nx, pos.z, r) && !this.blocked(nx, pos.z, r)) pos.x = nx;
      const nz = pos.z + sz;
      if (this.inside(pos.x, nz, r) && !this.blocked(pos.x, nz, r)) pos.z = nz;
    }
  }
  nearestPad(x, z) {
    let best = null;
    let bestD = CONFIG.interact;
    for (let i = 0; i < this.pads.length; i++) {
      const p = this.pads[i];
      if (p.active && !p.active()) continue;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }
  cameraBasis() {
    this.camera.getWorldDirection(this._fwd);
    this._fwd.y = 0;
    if (this._fwd.lengthSq() < 1e-8) this._fwd.set(0, 0, -1);
    else this._fwd.normalize();
    this._right.crossVectors(this._fwd, UP);
    if (this._right.lengthSq() < 1e-8) this._right.set(1, 0, 0);
    else this._right.normalize();
    return { fwd: this._fwd, right: this._right };
  }
  updateCamera(dt) {
    const anchor = this.player.root.position;
    let ax = anchor.x;
    let az = anchor.z + CONFIG.cam.lookZ;
    if (this.pan) {
      this.pan.t += dt;
      const u = Math.min(1, this.pan.t / this.pan.dur);
      const tri = u < 0.5 ? u * 2 : (1 - u) * 2;
      const k = tri * tri * (3 - 2 * tri);
      ax = anchor.x + (this.pan.x - anchor.x) * k;
      az = anchor.z + CONFIG.cam.lookZ + (this.pan.z - anchor.z) * k;
      if (u >= 1) this.pan = null;
    }
    let zoom = 1, lift = 1;
    if (!this.servedOnce && !this.pan) {
      const mill = this.machines[0];
      const atRack = !this.player.everPicked;
      const wide = this.camera.aspect >= 1 ? 1 : Math.max(0.56, this.camera.aspect);
      zoom = 0.71 + (1 - wide) * 0.28;
      if (atRack) { ax = ax * 0.50 - 1.65; az -= 0.83; }
      else if (mill?.state === 'run' && Math.hypot(anchor.x-mill.x, anchor.z-mill.z) < 3.1) {
        ax += (mill.x - anchor.x) * 0.52;
        az += (mill.z - anchor.z) * 0.56;
        zoom = 0.57 + (1 - wide) * 0.29;
        lift = 0.83;
      }
    }
    this.cameraZoom = this.cameraZoom === undefined ? zoom : THREE.MathUtils.lerp(this.cameraZoom, zoom, 1 - Math.exp(-3.6 * dt));
    this.cameraLift = this.cameraLift === undefined ? lift : THREE.MathUtils.lerp(this.cameraLift, lift, 1 - Math.exp(-3.6 * dt));
    const desired = this._camTarget || (this._camTarget = new THREE.Vector3());
    desired.set(ax, 0, az);
    if (!this.camReady) { this.look.copy(desired); this.camReady = true; }
    else this.look.lerp(desired, 1 - Math.exp(-4.2 * Math.max(dt, 1 / 120)));
    this.camera.position.copy(this.look);
    this.camera.position.x += CONFIG.cam.x * this.cameraZoom;
    this.camera.position.y += CONFIG.cam.y * this.cameraZoom * this.cameraLift;
    this.camera.position.z += CONFIG.cam.z * this.cameraZoom;
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.shake *= Math.exp(-6 * dt);
      if (this.shake < 0.004) this.shake = 0;
    }
    this.camera.lookAt(this.look.x, this.look.y + 1.05, this.look.z);
    this.camera.updateMatrixWorld();
    const sun = this.scene.userData.sun;
    if (sun) {
      sun.position.set(this.look.x + 12, 26, this.look.z + 7);
      sun.target.position.set(this.look.x, 0, this.look.z);
      sun.target.updateMatrixWorld();
    }
  }
  createItem(kind, partId) {
    const item = {
      id: this.uid++, kind, partId: partId || null, bonus: 1, tip: 0,
      deburred: false, inspected: false, committed: false, flying: false, dead: false,
      mesh: buildItemMesh(kind, partId)
    };
    this.liveItems.push(item);
    this.world.add(item.mesh);
    return item;
  }
  retire(item) {
    if (!item || item.dead) return;
    item.dead = true;
    const i = this.liveItems.indexOf(item);
    if (i >= 0) this.liveItems.splice(i, 1);
    if (item.mesh.parent) item.mesh.parent.remove(item.mesh);
    disposeTree(item.mesh);
  }
  transfer(item, fromList, toList, toAnchor, cap) {
    if (!item || item.flying || item.dead) return false;
    const idx = fromList.indexOf(item);
    if (idx < 0) return false;
    if (toList.length + (toList.res || 0) >= cap) return false;
    fromList.splice(idx, 1);
    item.eject = null;
    toList.res = (toList.res || 0) + 1;
    item.flying = true;
    const from = item.mesh.getWorldPosition(new THREE.Vector3());
    if (item.mesh.parent) item.mesh.parent.remove(item.mesh);
    this.world.add(item.mesh);
    item.mesh.position.copy(from);
    this.flyers.push({ item, from, toList, toAnchor, t: 0, dur: 0.18 });
    Sfx.pickup();
    item.squash = 1;
    return true;
  }
  flyNew(item, from, toList, toAnchor, cap) {
    if (toList.length + (toList.res || 0) >= cap) { this.retire(item); return false; }
    toList.res = (toList.res || 0) + 1;
    item.flying = true;
    if (item.mesh.parent) item.mesh.parent.remove(item.mesh);
    this.world.add(item.mesh);
    item.mesh.position.copy(from);
    this.flyers.push({ item, from: from.clone(), toList, toAnchor, t: 0, dur: 0.18 });
    Sfx.pickup();
    return true;
  }
  updateFlyers(dt) {
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      f.t += dt;
      const u = Math.min(1, f.t / f.dur);
      const e = u * u * (3 - 2 * u);
      const target = f.toAnchor.getWorldPosition(new THREE.Vector3());
      target.y += 0.25 + Math.min(5, f.toList.length) * 0.12;
      const y = Math.sin(Math.PI * u) * 0.85;
      f.item.mesh.position.lerpVectors(f.from, target, e);
      f.item.mesh.position.y += y;
      if (u >= 1) {
        f.toList.res = Math.max(0, (f.toList.res || 1) - 1);
        f.item.flying = false;
        f.toList.push(f.item);
        this.flyers.splice(i, 1);
        Sfx.drop();
      }
    }
  }
  layoutStack(anchor, list, mode, speed) {
    if (!anchor || !list) return;
    const wobble = mode === 'carry' ? (speed || 0) : 0;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item || item.flying || item.dead) continue;
      if (item.mesh.parent !== anchor) anchor.add(item.mesh);
      if (mode === 'carry') {
        item.mesh.position.set(Math.sin(this.time * 7 + i) * 0.03 * Math.min(1, wobble), i * 0.2, 0);
        item.mesh.rotation.z = Math.sin(this.time * 6 + i) * 0.08 * Math.min(1, wobble);
      } else if (mode === 'shelf') {
        const col = i % 6;
        item.mesh.position.set((col - 2.5) * 0.28, Math.floor(i / 6) * 0.22, 0);
      } else {
        item.mesh.position.set(((i % 3) - 1) * 0.2, 0.12 + Math.floor(i / 3) * 0.2, 0);
      }
      if (item.eject) {
        const u = Math.max(0, Math.min(1, (this.time - item.eject.at) / 0.38));
        item.mesh.position.lerp(item.eject.start, 1 - u * u * (3 - 2 * u));
        item.mesh.position.y += Math.sin(Math.PI * u) * 0.24;
        if (u >= 1) item.eject = null;
      }
      if (item.squash) {
        item.squash = Math.max(0, item.squash - 0.08);
        const s = 1 + item.squash * 0.35;
        item.mesh.scale.set(1 / s, s, 1 / s);
      } else if (item.mesh.scale.y !== 1) item.mesh.scale.set(1, 1, 1);
    }
  }
  dropNear(item, x, z) {
    item.committed = false;
    item.flying = false;
    this.world.add(item.mesh);
    item.mesh.position.set(x, 0.4, z);
    // Park recovered parts on the counter shelf if there is room, else a loose pile list.
    if (!this.loose) { this.loose = []; this.loose.res = 0; this.looseAnchor = new THREE.Group(); this.world.add(this.looseAnchor); this.looseAnchor.position.set(x, 0, z); }
    this.loose.push(item);
  }
  spawnCash(total, x, z) {
    total = Math.round(total);
    if (total <= 0) return;
    // A few visible piles that sum to the payout.
    const piles = Math.min(6, Math.max(1, Math.round(total / 20)));
    let left = total;
    for (let i = 0; i < piles; i++) {
      const value = i === piles - 1 ? left : Math.max(1, Math.round(total / piles));
      left -= value;
      const mesh = new THREE.Group();
      const discs = Math.min(5, 1 + Math.round(value / 15));
      for (let d = 0; d < discs; d++) addCyl(mesh, 0.12, 0.12, 0.035, 0, 0.04 + d * 0.04, 0, 0xffc107, 10);
      mesh.position.set(x + (i - piles / 2) * 0.22, 0.05, z);
      this.world.add(mesh);
      this.cashPiles.push({ value, mesh, x: mesh.position.x, z: mesh.position.z, taken: false });
    }
    this.ui.float(new THREE.Vector3(x, 1.6, z), '+' + money(total), '#128a4a');
  }
  collectNearestCash(x, z, rad) {
    let best = null;
    let bestD = rad;
    for (let i = 0; i < this.cashPiles.length; i++) {
      const p = this.cashPiles[i];
      if (p.taken) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (!best) return false;
    return this.collectPile(best);
  }
  collectPile(pile) {
    if (!pile || pile.taken) return false;
    pile.taken = true;
    this.econ.addCash(pile.value, pile.mesh.position, false);
    this.world.remove(pile.mesh);
    disposeTree(pile.mesh);
    this.cashPiles = this.cashPiles.filter((p) => p !== pile);
    Sfx.cash();
    return true;
  }
  nearestLooseCash() {
    let best = null;
    let bestD = 1e9;
    const origin = this.workers.find((w) => w.role === 'cashier');
    if (!origin) return this.cashPiles.find((p) => !p.taken) || null;
    this.cashPiles.forEach((p) => {
      if (p.taken) return;
      const d = Math.hypot(p.x - origin.root.position.x, p.z - origin.root.position.z);
      if (d < bestD) { bestD = d; best = p; }
    });
    return best;
  }
  onEarned(amount, pos) {
    const prev = this.level;
    this.level = 1;
    for (let i = 0; i < CONFIG.levels.length; i++) if (this.econ.runEarned >= CONFIG.levels[i]) this.level = i + 1;
    if (this.level > prev) this.ui.milestone('Level ' + this.level, this.zoneName());
  }
  zoneName() {
    if (this.flags.industrial) return 'Industrial Plant';
    if (this.flags.factory) return 'Factory Floor';
    if (this.flags.workshop) return 'Workshop';
    return 'Garage';
  }
  nextGoal() {
    if (!this.servedOnce) return 'First job · Make 1 aluminum bracket';
    if (this.cashPiles.length && this.econ.runEarned === 0) return 'First job · Collect your pay';
    if (!this.flags.boot && this.econ.runEarned > 0) return 'Choose your first upgrade';
    let best = null;
    CONFIG.unlocks.forEach((u) => {
      if (u._rec && u._rec.done) return;
      if (!u.requires.every((id) => this.flags[id])) return;
      if (!best || u.cost < best.cost) best = u;
    });
    if (!best) return this.flags.office ? 'Keep the spindles fed' : 'Run the floor';
    const left = best._rec ? best.cost - best._rec.paid : best.cost;
    return 'Next: ' + best.name + '  ' + money(left);
  }
  partsAvailable() {
    const p = ['bracket'];
    if (this.flags.lathe) p.push('shaft', 'flange');
    if (this.flags.gear) p.push('gear');
    if (this.flags.housing) p.push('housing');
    if (this.flags.fiveaxis) p.push('impeller');
    return p;
  }
  pickPart() {
    const parts = this.partsAvailable();
    let total = 0;
    const w = parts.map((id) => { const wt = 1 / Math.sqrt(CONFIG.parts[id].price); total += wt; return wt; });
    let r = Math.random() * total;
    for (let i = 0; i < parts.length; i++) { r -= w[i]; if (r <= 0) return parts[i]; }
    return parts[0];
  }
  queueSlot(i) {
    return { x: 1.7 + i * 1.45, z: 7.45 };
  }
  spawnClient(first) {
    if (this.clients.filter((c) => !c.leaving).length >= 4) return;
    const partId = first ? 'bracket' : this.pickPart();
    const contractor = !first && this.flags.lathe && Math.random() < 0.26;
    const price = CONFIG.parts[partId].price;
    let qty = 1;
    if (!first && contractor) qty = price > 60 ? 2 : 3;
    else if (!first && price < 20 && Math.random() < 0.5) qty = 2;
    const order = { partId, need: qty };
    const client = new Client(this, order, {
      payMult: contractor ? 1.55 : 1,
      tutorialOrder: first && !this.servedOnce,
      patience: (first ? 90 : (contractor ? 40 : 32)) * this.econ.patienceMult(),
      shirt: contractor ? 0x1d3557 : [0xef476f, 0x06d6a0, 0x118ab2, 0xffd166, 0x9b5de5][Math.floor(Math.random() * 5)],
      hat: contractor ? 0xf8f9fa : 0x343a40,
      x: first ? 3.2 : 8.2,
      z: first ? 8.1 : 7.6
    });
    this.clients.push(client);
    this.assignSlots();
  }
  assignSlots() {
    let i = 0;
    this.clients.forEach((c) => { if (!c.leaving) c.slot = i++; });
  }
  frontOrderText() {
    const c = this.clients.find((x) => !x.leaving);
    if (!c) return { text: 'Waiting for a client…', color: '#ccc' };
    const part = CONFIG.parts[c.order.partId];
    return { text: part.name + '  ×' + (c.order.need - c.held.length), color: part.color, partId: c.order.partId };
  }
  serveTick(dt) {
    const near = this.player && Math.hypot(this.player.root.position.x - this.counter.serve.x, this.player.root.position.z - this.counter.serve.z) < 1.15;
    const cashier = this.workers.some((w) => w.role === 'cashier');
    if (!near && !cashier) return;
    this._serveCd = (this._serveCd || 0) - dt;
    if (this._serveCd > 0) return;
    const shelf = this.counter.shelf;
    for (let ci = 0; ci < this.clients.length; ci++) {
      const c = this.clients[ci];
      if (c.leaving || !c.inPlace) continue;
      const needLeft = c.order.need - c.held.length;
      if (needLeft <= 0) continue;
      let idx = -1;
      if (needLeft >= 3) idx = shelf.findIndex((it) => it.kind === 'crate' && it.partId === c.order.partId && !it.flying);
      if (idx < 0) idx = shelf.findIndex((it) => it.kind === 'part' && it.partId === c.order.partId && !it.flying);
      if (idx < 0) continue;
      const item = shelf.splice(idx, 1)[0];
      item.committed = true;
      c.held.push(item);
      if (item.kind === 'crate') {
        // A crate covers 3 units. If that overshoots, still accept when needLeft >= 3.
      }
      if (item.mesh.parent) item.mesh.parent.remove(item.mesh);
      if (c.held.reduce((s, it) => s + (it.kind === 'crate' ? 3 : 1), 0) >= c.order.need) c.complete();
      this._serveCd = cashier ? 0.06 : 0.12;
      return;
    }
  }
  orderedPartIds() {
    const ids = [];
    this.clients.forEach((c) => {
      if (c.leaving) return;
      if (c.order.need - c.held.length > 0 && ids.indexOf(c.order.partId) < 0) ids.push(c.order.partId);
    });
    if (this.truck && this.truck.state === 'wait' && ids.indexOf(this.truck.partId) < 0) ids.push(this.truck.partId);
    return ids;
  }
  unfilled(partId) {
    let n = 0;
    this.clients.forEach((c) => {
      if (c.leaving || c.order.partId !== partId) return;
      const have = c.held.reduce((s, it) => s + (it.kind === 'crate' ? 3 : 1), 0);
      n += Math.max(0, c.order.need - have);
    });
    if (this.truck && this.truck.state === 'wait' && this.truck.partId === partId) {
      n += Math.max(0, this.truck.need - this.truck.loaded.length) * 3;
    }
    return n;
  }
  freeSupply(partId) {
    let n = 0;
    this.liveItems.forEach((it) => {
      if (it.dead || it.committed) return;
      if (it.kind === 'part' && it.partId === partId) n += 1;
      else if (it.kind === 'crate' && it.partId === partId) n += 3;
    });
    return n;
  }
  incoming(partId) {
    let n = 0;
    this.machines.forEach((m) => {
      if (m.state !== 'run' || !m.recipe) return;
      if (m.recipe.kind === 'part' && m.recipe.partId === partId) n += m.make || 1;
    });
    return n;
  }
  shortfall(partId) {
    return Math.max(0, this.unfilled(partId) - this.freeSupply(partId) - this.incoming(partId));
  }
  blankShortage() {
    let blanks = 0;
    let incomingB = 0;
    this.liveItems.forEach((it) => { if (!it.dead && !it.committed && it.kind === 'blank') blanks++; });
    this.machines.forEach((m) => { if (m.state === 'run' && m.recipe && m.recipe.kind === 'blank') incomingB += 1; });
    const gearsIncoming = this.incoming('gear');
    return Math.max(0, this.unfilled('gear') - this.freeSupply('gear') - gearsIncoming - blanks - incomingB);
  }
  hungryMachine() {
    // A preference, not a hard assignment: help other lines if this one cannot run.
    return this.machines.find((m) => m.id === this.operatorPriority && m.needsStock())
      || this.machines.find((m) => m.needsStock()) || null;
  }
  destFor(item) {
    if (item.kind === 'blank') {
      const lathe = this.machines.find((m) => m.machineType === 'lathe' && m.input.length + (m.input.res || 0) < m.inCap);
      if (!lathe) return null;
      return { x: lathe.inPad.x, z: lathe.inPad.z, take: (it) => this.transfer(it, this.workerCarryOf(it), lathe.input, lathe.inAnchor, lathe.inCap) };
    }
    if (item.kind === 'crate') {
      if (this.truck && this.truck.state === 'wait' && item.partId === this.truck.partId && this.dock) {
        return { x: this.dock.pad.x, z: this.dock.pad.z, take: (it) => loadDock(this, this.dock, { carry: this.workerCarryOf(it) }) };
      }
      return null;
    }
    if (item.kind === 'part') {
      const deburr = this.station('deburr');
      if (deburr && !item.deburred && deburr.input.length + (deburr.input.res || 0) < deburr.inCap) {
        return { x: deburr.pad.x, z: deburr.pad.z, take: (it) => this.transfer(it, this.workerCarryOf(it), deburr.input, deburr.inAnchor, deburr.inCap) };
      }
      const ins = this.station('inspection');
      if (ins && !item.inspected && (item.deburred || !deburr) && ins.input.length + (ins.input.res || 0) < ins.inCap) {
        return { x: ins.pad.x, z: ins.pad.z, take: (it) => this.transfer(it, this.workerCarryOf(it), ins.input, ins.inAnchor, ins.inCap) };
      }
      if (this.shouldPack(item)) {
        const pack = this.station('packing');
        if (pack && pack.input.length + (pack.input.res || 0) < pack.inCap) {
          return { x: pack.pad.x, z: pack.pad.z, take: (it) => this.transfer(it, this.workerCarryOf(it), pack.input, pack.inAnchor, pack.inCap) };
        }
      }
      if (this.counter.shelf.length + (this.counter.shelf.res || 0) < 18) {
        return {
          x: this.counter.serve.x, z: this.counter.serve.z,
          take: (it) => this.transfer(it, this.workerCarryOf(it), this.counter.shelf, this.counter.shelfAnchor, 18)
        };
      }
    }
    return null;
  }
  workerCarryOf(item) {
    const w = this.workers.find((wk) => wk.carry.indexOf(item) >= 0);
    return w ? w.carry : [];
  }
  shouldPack(item) {
    if (!this.flags.packing || !this.truck || this.truck.state !== 'wait') return false;
    if (item.partId !== this.truck.partId) return false;
    const need = (this.truck.need - this.truck.loaded.length) * 3;
    let crates = 0;
    let loose = 0;
    this.liveItems.forEach((it) => {
      if (it.dead || it.committed || it.partId !== item.partId) return;
      if (it.kind === 'crate') crates++;
      if (it.kind === 'part') loose++;
    });
    return crates < (this.truck.need - this.truck.loaded.length) && loose + 1 >= 3 && need > crates * 3;
  }
  findHaulItem() {
    const pools = [];
    this.machines.forEach((m) => pools.push({ list: m.output, pad: m.outPad, anchor: m.outAnchor }));
    this.stations.forEach((s) => { if (s.output && s.pad) pools.push({ list: s.output, pad: s.pad }); });
    if (this.loose) pools.push({ list: this.loose, pad: { x: this.looseAnchor.position.x, z: this.looseAnchor.position.z } });
    // Blanks first so gears don't stall.
    for (let p = 0; p < pools.length; p++) {
      const list = pools[p].list;
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (!item || item.flying || item.dead) continue;
        if (item.kind === 'blank' && this.destFor(item)) return { item, list, pad: pools[p].pad };
      }
    }
    for (let p = 0; p < pools.length; p++) {
      const list = pools[p].list;
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (!item || item.flying || item.dead || item.kind === 'stock' || item.kind === 'cut') continue;
        if (item.kind === 'blank') continue;
        if (this.destFor(item)) return { item, list, pad: pools[p].pad };
      }
    }
    return null;
  }
  findCrate(partId) {
    const pools = [];
    const pack = this.station('packing');
    if (pack) pools.push({ list: pack.output, pad: pack.pad });
    if (this.dock) pools.push({ list: this.dock.holding, pad: this.dock.pad });
    this.workers.forEach(() => {});
    for (let p = 0; p < pools.length; p++) {
      const list = pools[p].list;
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (!item || item.flying || item.kind !== 'crate') continue;
        if (partId && item.partId !== partId) continue;
        return { item, list, pad: pools[p].pad };
      }
    }
    return null;
  }
  update(dt) {
    this.time += dt;
    if (!this.ui.overlayOpen()) this.player.update(dt);
    this.machines.forEach((m) => m.update(dt));
    this.stations.forEach((s) => { if (s.tick) s.tick(dt); });
    this.assignSlots();
    this.clients.forEach((c) => c.update(dt));
    this.clients = this.clients.filter((c) => {
      if (!c.dead) return true;
      this.world.remove(c.root);
      disposeTree(c.root);
      return false;
    });
    this.serveTick(dt);
    this.workers.forEach((w) => w.update(dt));
    if (this.truck) {
      this.truck.update(dt);
      if (this.truck.dead) {
        this.world.remove(this.truck.root);
        disposeTree(this.truck.root);
        this.truck.obstacle.active = false;
        this.truck = null;
      }
    }
    this.updateFlyers(dt);
    this.updatePads(dt);
    this.updateSpawns(dt);
    this.updatePassive(dt);
    this.fx.update(dt);
    this.tutorial.update(dt);
    this.updateCamera(dt);
    this.ui.update();
    this.syncGates();
    this._saveT = (this._saveT || 0) + dt;
    if (this._saveT >= 2) {
      this._saveT = 0;
      Save.write(this);
    }
  }
  updatePads(dt) {
    CONFIG.unlocks.forEach((u) => {
      const rec = u._rec;
      if (!rec || rec.done) return;
      const on = rec.active();
      rec.root.visible = on;
      if (rec.ghost) rec.ghost.visible = on;
      if (on) {
        const pulse = 1 + Math.sin(this.time * 4) * 0.06;
        rec.disc.scale.setScalar(pulse);
      }
    });
    void dt;
  }
  updateSpawns(dt) {
    if (!this.servedOnce) return;
    this.spawnIn -= dt;
    if (this.spawnIn <= 0) {
      this.spawnClient(false);
      this.spawnIn = this.econ.clientInterval();
    }
    if (this.flags.dock) {
      this.truckIn -= dt;
      if (!this.truck && this.truckIn <= 0) {
        this.truck = new Truck(this);
        this.truckIn = 55;
      }
    }
  }
  updatePassive(dt) {
    const rate = this.econ.officeRate();
    if (rate <= 0) return;
    this.econ.passiveFrac += rate * dt;
    if (this.econ.passiveFrac >= 1) {
      const n = Math.floor(this.econ.passiveFrac);
      this.econ.passiveFrac -= n;
      this.econ.addCash(n, this.officePos, true);
      if (n > 0 && this.officePos) this.ui.float(this.officePos.clone(), '+' + money(n), '#1d6dff');
    }
  }
  askPrestige() {
    if (!(this.econ.lifetime >= CONFIG.prestigeGate || this.flags.office)) return;
    this.ui.confirm('Open a new factory?', 'Resets machines, cash, and upgrades. Permanent pay becomes x' + (this.econ.prestige + CONFIG.prestigeStep).toFixed(2) + '.', () => {
      this.pendingPrestige = true;
    });
  }
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

export { Game };
