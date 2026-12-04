import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Save, Input, TOUCH, Sfx } from '../platform/browser.js';
import { mat } from '../render/assets.js';
import { $ } from '../platform/dom.js';
import { money } from '../core/math.js';
import { capacityPercent } from '../core/production.js';

class UIManager {
  constructor(game) {
    this.game = game;
    this.cashShown = '';
    this.tip = '';
    this.milestoneQ = [];
    this.sheetOpen = false;
    this.boardOpen = false;
    $('btn-up').onclick = () => this.toggleSheet(!this.sheetOpen);
    $('btn-line').onclick = () => this.toggleBoard(!this.boardOpen);
    $('btn-line-close').onclick = () => this.toggleBoard(false, true);
    $('btn-close').onclick = () => this.toggleSheet(false);
    $('btn-sound').onclick = () => {
      Input.soundWanted = !Input.soundWanted;
      $('btn-sound').textContent = Input.soundWanted ? 'Sound on' : 'Sound off';
      if (Input.soundWanted) Sfx.ensure();
    };
    $('btn-start').onclick = () => {
      $('start-card').hidden = true;
      Sfx.ensure();
      const live = window.__game;
      if (live) {
        live.paused = false;
        Save.write(live);
      }
    };
    $('sheet-body').onclick = (e) => {
      const live = window.__game;
      if (!live) return;
      const buy = e.target.dataset.buy;
      const hire = e.target.dataset.hire;
      if (buy) live.econ.buyUpgrade(buy);
      if (hire === 'manager') {
        const cost = live.econ.managerCost();
        if (live.econ.spend(cost)) {
          live.econ.levels.managers += 1;
          live.ui.milestone('Manager hired', 'Office income is up');
          live.ui.refreshSheet();
        }
      } else if (hire) {
        const cost = live.econ.hireCost(hire);
        if (live.workers.filter((w) => w.role === hire).length >= (hire === 'forklift' ? 1 : 3)) return;
        if (!live.flags[hire]) return;
        if (live.econ.spend(cost)) {
          live.spawnWorker(hire);
          live.ui.refreshSheet();
        }
      }
      if (e.target.dataset.prestige) live.askPrestige();
      if (e.target.dataset.reset) {
        live.ui.confirm('Reset this test save?', 'Clears cash, machines, and crew on this device.', () => {
          Save.clear();
          location.reload();
        });
      }
    };
    $('modal-no').onclick = () => { $('modal').classList.remove('show'); this._modalYes = null; };
    $('modal-yes').onclick = () => {
      $('modal').classList.remove('show');
      if (this._modalYes) this._modalYes();
      this._modalYes = null;
    };
    this.floats = [];
  }
  overlayOpen() {
    return this.sheetOpen || this.boardOpen || $('modal').classList.contains('show');
  }
  toggleBoard(open, restoreFocus = false) {
    if (open && !$('start-card').hidden) return;
    if (open && this.sheetOpen) this.toggleSheet(false);
    this.boardOpen = open;
    $('line-sheet').hidden = !open;
    $('btn-line').setAttribute('aria-expanded', String(open));
    if (open) {
      Input.pointer = null;
      this.boardKey = '';
      this.refreshBoard();
      $('btn-line-close').focus();
    } else if (restoreFocus) $('btn-line').focus();
  }
  refreshBoard() {
    const rows = this.game.machines.map((m) => {
      const status = m.lineStatus();
      return {
        name: m.displayName() + (m.id === 'mill2' ? ' 2' : ''),
        label: status.label, tone: status.tone,
        queued: m.input.length, inputCap: m.inCap,
        out: m.output.length, outCap: m.outCap, made: m.made
      };
    });
    const key = JSON.stringify(rows);
    if (key === this.boardKey) return;
    this.boardKey = key;
    const fragment = document.createDocumentFragment();
    for (const row of rows) {
      const card = document.createElement('div');
      card.className = 'line-card';
      card.dataset.tone = row.tone;
      const head = document.createElement('div');
      head.className = 'line-card-head';
      const name = document.createElement('strong');
      name.textContent = row.name;
      const status = document.createElement('span');
      status.className = 'line-card-state';
      status.textContent = row.label;
      const detail = document.createElement('div');
      detail.className = 'line-card-detail';
      detail.textContent = 'Input ' + row.queued + '/' + row.inputCap +
        ' · Output ' + row.out + '/' + row.outCap + ' · Produced this shift: ' + row.made;
      const meter = document.createElement('div');
      meter.className = 'line-card-meter';
      meter.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('i');
      fill.style.width = capacityPercent(row.out, row.outCap) + '%';
      meter.append(fill);
      head.append(name, status);
      card.append(head, detail, meter);
      fragment.append(card);
    }
    $('line-board').replaceChildren(fragment);
  }
  toggleSheet(open) {
    if (open && !$('start-card').hidden) return;
    if (open && this.boardOpen) this.toggleBoard(false);
    if (open) Input.pointer = null;
    this.sheetOpen = open;
    $('sheet').hidden = !open;
    if (open) this.refreshSheet();
  }
  refreshSheet() {
    if (!this.sheetOpen) return;
    const econ = this.game.econ;
    let html = '';
    CONFIG.upgrades.forEach((u) => {
      const lv = econ.levels[u.id];
      const cost = econ.upgradeCost(u.id);
      const maxed = lv >= u.max;
      html += '<div class="row"><div><b>' + u.name + '  ' + lv + '/' + u.max + '</b><span>' + u.blurb + '</span></div>' +
        '<button class="buy" data-buy="' + u.id + '"' + (maxed || econ.cash < cost ? ' disabled' : '') + '>' +
        (maxed ? 'MAX' : money(cost)) + '</button></div>';
    });
    ['operator', 'hauler', 'cashier', 'forklift'].forEach((role) => {
      if (!this.game.flags[role]) return;
      const n = this.game.workers.filter((w) => w.role === role).length;
      const max = role === 'forklift' ? 1 : 3;
      if (n >= max || n < 1) return;
      const cost = econ.hireCost(role);
      html += '<div class="row"><div><b>Another ' + role + '</b><span>' + n + '/' + max + ' on the floor</span></div>' +
        '<button class="buy" data-hire="' + role + '"' + (econ.cash < cost ? ' disabled' : '') + '>' + money(cost) + '</button></div>';
    });
    if (this.game.flags.office) {
      const cost = econ.managerCost();
      const maxed = econ.levels.managers >= 3;
      html += '<div class="row"><div><b>Hire manager ' + econ.levels.managers + '/3</b><span>Boosts office income</span></div>' +
        '<button class="buy" data-hire="manager"' + (maxed || econ.cash < cost ? ' disabled' : '') + '>' +
        (maxed ? 'MAX' : money(cost)) + '</button></div>';
    }
    const gate = econ.lifetime >= CONFIG.prestigeGate || this.game.flags.office;
    html += '<div class="row"><div><b>Open a new factory</b><span>Reset this shop for +25% permanent pay. Needs ' + money(CONFIG.prestigeGate) + ' lifetime or the office.</span></div>' +
      '<button class="buy" data-prestige="1"' + (gate ? '' : ' disabled') + '>x' + econ.prestige.toFixed(2) + '</button></div>';
    html += '<div class="row"><div><b>Reset test save</b><span>Start the shop over on this device</span></div>' +
      '<button class="buy" data-reset="1" style="background:#c0392b;box-shadow:0 3px 0 #8e2a20">Reset</button></div>';
    $('sheet-body').innerHTML = html;
  }
  update() {
    const econ = this.game.econ;
    const cash = money(econ.cash);
    if (cash !== this.cashShown) {
      const up = econ.cash > (this._lastCash || 0);
      this._lastCash = econ.cash;
      this.cashShown = cash;
      $('cash-pill').textContent = cash;
      if (up) {
        $('cash-pill').classList.remove('pop');
        void $('cash-pill').offsetWidth;
        $('cash-pill').classList.add('pop');
      }
    }
    const cap = econ.carryCap();
    $('meta').innerHTML = 'Lv ' + this.game.level + '<br>Carry ' + this.game.player.carry.length + '/' + cap;
    $('zone-pill').innerHTML = this.game.zoneName() + '<br>Pay x' + econ.prestige.toFixed(2);
    const goal = this.game.nextGoal();
    if (goal !== this._goal) { this._goal = goal; $('goal').textContent = goal; }
    const order = this.game.frontOrderText();
    $('order-text').textContent = order.text;
    $('swatch').style.background = order.color;
    this.updateLine();
    this._sheetFrame = (this._sheetFrame || 0) + 1;
    if (this.sheetOpen && this._sheetFrame % 20 === 0) this.refreshSheet();
    if (this.boardOpen && this._sheetFrame % 10 === 0) this.refreshBoard();
    const cam = this.game.camera;
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.floats = this.floats.filter((f) => {
      f.age += 1 / 60;
      f.pos.y += 0.6 / 60;
      const p = f.pos.clone().project(cam);
      f.el.style.left = (p.x * 0.5 + 0.5) * w + 'px';
      f.el.style.top = (-p.y * 0.5 + 0.5) * h + 'px';
      f.el.style.opacity = String(Math.max(0, 1 - f.age / 0.9));
      if (f.age > 0.9) { f.el.remove(); return false; }
      return true;
    });
  }
  updateLine() {
    let machine = null, status = null;
    for (const m of this.game.machines) {
      const next = m.lineStatus();
      if (!status || next.priority > status.priority) { machine = m; status = next; }
    }
    const hud = $('line-hud');
    hud.hidden = !machine || !$('start-card').hidden;
    if (hud.hidden) return;
    const count = machine.input.length + ' queued / ' + machine.output.length + ' of ' + machine.outCap + ' out';
    const name = machine.displayName() + (machine.id === 'mill2' ? ' 2' : '');
    const key = [name, status.label, count, status.tone].join('|');
    if (key !== this._lineKey) {
      this._lineKey = key;
      $('line-name').textContent = name;
      $('line-state').textContent = status.label;
      $('line-count').textContent = count;
      hud.dataset.tone = status.tone;
    }
    $('line-fill').style.transform = 'scaleX(' + status.progress.toFixed(3) + ')';
  }
  float(pos, text, color) {
    const el = document.createElement('div');
    el.className = 'float';
    el.textContent = text;
    if (color) el.style.color = color;
    $('floats').appendChild(el);
    this.floats.push({ el, pos: pos.clone(), age: 0 });
  }
  setTip(text) {
    if (text === this.tip) return;
    this.tip = text;
    $('tip').textContent = text || '';
  }
  milestone(title, sub) {
    this.milestoneQ.push({ title, sub });
    if (this.milestoneQ.length === 1) this._showMs();
  }
  _showMs() {
    const item = this.milestoneQ[0];
    if (!item) return;
    const el = $('milestone');
    el.querySelector('h2').textContent = item.title;
    el.querySelector('p').textContent = item.sub || '';
    el.classList.add('show');
    clearTimeout(this._msT);
    this._msT = setTimeout(() => {
      el.classList.remove('show');
      this.milestoneQ.shift();
      if (this.milestoneQ.length) setTimeout(() => this._showMs(), 220);
    }, 2200);
  }
  confirm(title, sub, yes) {
    $('modal').querySelector('h2').textContent = title;
    $('modal').querySelector('p').textContent = sub;
    $('modal').classList.add('show');
    this._modalYes = yes;
  }
}

class Tutorial {
  constructor(game) {
    this.game = game;
    this.t = 0;
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 10), mat(0xffd23f, { basic: true }));
    this.arrow.rotation.x = Math.PI;
    game.world.add(this.arrow);
  }
  step() {
    const g = this.game;
    const p = g.player;
    const mill = g.machines.find((m) => m.id === 'mill');
    if (!p.everPicked && p.carry.length === 0 && mill.input.length === 0 && mill.made === 0) {
      return { x: g.station('rack').pad.x, z: g.station('rack').pad.z, text: (TOUCH ? 'Use the joystick or tap the floor. ' : 'Click the floor or use WASD. ') + 'Grab stock from the raw rack.' };
    }
    if (mill.made === 0 && mill.state !== 'run' && mill.output.length === 0 && !p.carry.some((i) => i.kind === 'part')) {
      return { x: mill.inPad.x, z: mill.inPad.z, text: 'Stand on the mill INPUT pad. Stock drops in on its own.' };
    }
    if (mill.state === 'run' && mill.output.length === 0 && !p.carry.some((i) => i.kind === 'part')) {
      return { x: mill.x, z: mill.z, text: 'Watch the mill clamp, cut, and eject. Green means a finished part is ready.' };
    }
    if (!g.servedOnce && (mill.output.length || p.carry.some((i) => i.kind === 'part'))) {
      if (p.carry.some((i) => i.kind === 'part')) return { x: g.counter.serve.x, z: g.counter.serve.z, text: 'Deliver the bracket to the order counter.' };
      return { x: mill.outPad.x, z: mill.outPad.z, text: 'Pick up the bracket on the OUTPUT pad.' };
    }
    if (!g.flags.boot && g.econ.runEarned > 0) {
      const boot = CONFIG.unlocks[0]._rec;
      return { x: boot.x, z: boot.z, text: 'Collect the cash, then stand on the glowing pad to buy Work Boots.' };
    }
    if (g.cashPiles.length && !g.flags.boot) return { x: g.counter.cash.x, z: g.counter.cash.z, text: 'Stand on the cash pad to pocket the payout.' };
    return null;
  }
  update(dt) {
    this.t += dt;
    const s = this.t < 120 ? this.step() : null;
    this.arrow.visible = !!s;
    if (s) {
      this.arrow.position.set(s.x, 2.15 + Math.sin(this.t * 4) * 0.12, s.z);
      this.game.ui.setTip(s.text);
    } else this.game.ui.setTip('');
  }
}

// ---------------------------------------------------------------------------
// Game
// ---------------------------------------------------------------------------

export { UIManager, Tutorial };
