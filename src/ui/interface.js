import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Save, Input, Sfx } from '../platform/browser.js';
import { mat } from '../render/assets.js';
import { $ } from '../platform/dom.js';
import { money } from '../core/math.js';
import { partBadge } from '../render/models.js';
import { capacityPercent } from '../core/production.js';

class UIManager {
  constructor(game) {
    this.game = game;
    this.cashShown = '';
    this.tip = '';
    $('tip-go').onclick = () => {
      const target = this.game.tutorial.step();
      if (target?.walk && !this.overlayOpen()) Input.pointer = { x: target.x, z: target.z };
    };
    $('starter-choice').onclick = (event) => {
      const button = event.target.closest('[data-starter]');
      if (button) this.game.buyStarter(button.dataset.starter);
    };
    $('crew-priority').onchange = (event) => {
      this.game.operatorPriority = this.game.machines.some((m) => m.id === event.target.value)
        ? event.target.value : null;
      Save.write(this.game);
    };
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
        out: m.output.length, outCap: m.outCap, made: m.made, stats: m.history.snapshot()
      };
    });
    const crew = $('crew-control');
    crew.hidden = !this.game.workers.some((w) => w.role === 'operator');
    const priority = $('crew-priority');
    const machinesKey = this.game.machines.map((m) => m.id).join(',');
    if (!crew.hidden && machinesKey !== this._machinesKey) {
      priority.replaceChildren(new Option('Automatic', ''), ...this.game.machines.map(
        (m) => new Option(m.displayName() + (m.id === 'mill2' ? ' 2' : ''), m.id)));
      this._machinesKey = machinesKey;
    }
    if (!crew.hidden && document.activeElement !== priority) priority.value = this.game.operatorPriority || '';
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
      const activity = document.createElement('div');
      activity.className = 'line-activity';
      const stat = row.stats;
      activity.textContent = stat
        ? 'Last 60s · ' + stat.running + '% running · ' + stat.stock + '% waiting for stock · ' + stat.pickup + '% waiting for pickup'
        : 'Measuring time on this line…';
      card.append(head, detail, meter, activity);
      if (stat?.pickup >= 35) {
        const advice = document.createElement('div');
        advice.className = 'line-advice';
        advice.textContent = 'Pickup bottleneck: clear the tray more often or hire a hauler when available.';
        card.append(advice);
      }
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
    if (order.text !== this._orderText) {
      this._orderText = order.text;
      $('order-text').textContent = order.text;
      const badge = partBadge(order.partId);
      const icon = $('part-badge');
      if (badge) icon.removeAttribute('hidden');
      else icon.setAttribute('hidden', '');
      icon.querySelector('path').setAttribute('d', badge);
      $('swatch').hidden = Boolean(badge);
      $('swatch').style.background = order.color;
    }
    const starter = $('starter-choice');
    const rec = CONFIG.unlocks[0]._rec;
    const cost = rec.cfg.cost - rec.paid;
    const show = $('start-card').hidden && !rec.done && econ.runEarned > 0 && econ.cash >= cost && !this.overlayOpen();
    starter.hidden = !show;
    if (show && cost !== this._starterPrice) {
      this._starterPrice = cost;
      starter.querySelectorAll('.starter-price').forEach((el) => { el.textContent = money(cost); });
    }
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
  setTip(text, walk = false) {
    const key = text + '|' + walk;
    if (key === this.tip) return;
    this.tip = key;
    $('tip').hidden = !text;
    $('tip-text').textContent = text || '';
    $('tip-go').hidden = !walk;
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
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.48, 0.61, 36),
      new THREE.MeshBasicMaterial({ color: 0xffdb69, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    game.world.add(this.ring);
  }
  step() {
    const g = this.game;
    const p = g.player;
    const mill = g.machines.find((m) => m.id === 'mill');
    if (!g.servedOnce) {
      if (p.carry.some((i) => i.partId === 'bracket')) return { ...g.counter.serve, walk: true, text: '4 / 5 · Deliver your bracket at the order counter.' };
      if (mill.output.length) {
        if (p.carry.length + (p.carry.res || 0) >= g.econ.carryCap() && p.carry.some((item) => mill.accepts(item))) {
          return { ...mill.inPad, walk: true, text: 'Free a carry slot at the blue input pad first.' };
        }
        return { ...mill.outPad, walk: true, text: '3 / 5 · Pick up your bracket at the green output pad.' };
      }
      if (mill.state === 'run' || mill.input.length || mill.input.res) {
        return { x: mill.x, z: mill.z, text: 'Watch the blank become a bracket.' };
      }
      if (p.carry.some((i) => i.kind === 'stock' || i.kind === 'cut') || p.carry.res) {
        return { ...mill.inPad, walk: true, text: '2 / 5 · Load the mill at the blue input pad.' };
      }
      return { ...g.station('rack').pad, walk: true, text: '1 / 5 · Pick up an aluminum blank.' };
    }
    if (!g.flags.boot && g.cashPiles.length) {
      return { ...g.counter.cash, walk: true, text: '5 / 5 · Collect your payout.' };
    }
    return null;
  }
  update(dt) {
    this.t += dt;
    const s = this.game.econ.runEarned === 0 || this.t < 120 ? this.step() : null;
    this.arrow.visible = !!s;
    this.ring.visible = !!s?.walk;
    if (s) {
      this.arrow.position.set(s.x, 2.15 + Math.sin(this.t * 4) * 0.12, s.z);
      this.ring.position.set(s.x, 0.077, s.z);
      this.ring.scale.setScalar(1 + Math.sin(this.t * 5) * 0.13);
      this.game.ui.setTip(s.text, s.walk === true);
    } else this.game.ui.setTip('');
  }
}

// ---------------------------------------------------------------------------
// Game
// ---------------------------------------------------------------------------

export { UIManager, Tutorial };
