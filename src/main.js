import * as THREE from 'three';
import { CONFIG } from './config.js';
import { $, TESTING, clampFrame } from './platform/dom.js';
import { Save, Input, TOUCH, bindInput } from './platform/browser.js';
import { money } from './core/math.js';
import { makeEnvMap } from './render/assets.js';
import { Game } from './game/shop.js';
import { runTests } from './game/playtest.js';

function applyFov(camera) {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  let fov = CONFIG.cam.fov;
  // Vertical fov. A tall phone would crop the shop sideways, so open the lens until the floor fits.
  if (aspect < 1) fov += Math.min(1, (1 - aspect) / 0.55) * 18;
  camera.fov = fov;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
}
function boot() {
  bindInput();
  const saved = Save.read();
  if (TESTING) $('start-card').hidden = true;
  else if (saved) {
    $('btn-start').textContent = 'Continue the shift';
    $('start-lead').textContent = 'Welcome back. You have ' + money(Math.max(0, Math.round(saved.cash))) + ' saved. Machines and crew are restored. Parts in your hands are not.';
  }
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    const el = document.createElement('pre');
    el.id = 'boot-error';
    el.textContent = 'This browser cannot start 3D graphics. Open the page in Chrome or Safari and reload.';
    document.body.appendChild(el);
    document.title = 'BOOT_FAIL';
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, TOUCH ? 1.35 : 1.7));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x849bad);
  document.body.insertBefore(renderer.domElement, document.body.firstChild);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x849bad, 45, 112);
  scene.environment = makeEnvMap(renderer);
  const camera = new THREE.PerspectiveCamera(CONFIG.cam.fov, window.innerWidth / window.innerHeight, 0.1, 180);
  applyFov(camera);
  scene.add(new THREE.HemisphereLight(0xe2efff, 0x677888, 0.80));
  const fill = new THREE.DirectionalLight(0xb4e4ff,0.52);
  fill.position.set(-10,9,-15);
  scene.add(fill);
  const sun = new THREE.DirectionalLight(0xffecd2, 2.25);
  sun.position.set(16, 28, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(TOUCH ? 1024 : 1536, TOUCH ? 1024 : 1536);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 70;
  sun.shadow.camera.left = -22;
  sun.shadow.camera.right = 22;
  sun.shadow.camera.top = 22;
  sun.shadow.camera.bottom = -22;
  scene.add(sun);
  scene.add(sun.target);
  scene.userData.sun = sun;
  let game = new Game(scene, camera, saved ? { save: saved } : {});
  game.paused = !TESTING;
  window.__game = game;
  const persist = () => { if (game && !game.paused) Save.write(game); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
  window.addEventListener('pagehide', persist);
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const groundHit = new THREE.Vector3();
  let aim = null;
  function groundAt(clientX, clientY) {
    ndc.x = (clientX / window.innerWidth) * 2 - 1;
    ndc.y = -(clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectPlane(groundPlane, groundHit)) return null;
    return { x: groundHit.x, z: groundHit.z };
  }
  function pointerBlocked(e) {
    if (e.button != null && e.button !== 0) return true;
    if (e.target && e.target.closest && e.target.closest('#ui, #joy')) return true;
    if (!$('start-card').hidden) return true;
    if (game.ui.overlayOpen()) return true;
    if ($('modal').classList.contains('show')) return true;
    return false;
  }
  function machineAt(clientX, clientY) {
    ndc.x = (clientX / window.innerWidth) * 2 - 1;
    ndc.y = -(clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(game.machines.map((m) => m.root), true);
    if (!hits.length) return null;
    let o = hits[0].object;
    while (o && !o.userData.machine) o = o.parent;
    return o ? o.userData.machine : null;
  }
  window.addEventListener('pointerdown', (e) => {
    if (pointerBlocked(e)) return;
    const spot = groundAt(e.clientX, e.clientY);
    if (!spot) return;
    aim = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false, gx: spot.x, gz: spot.z };
  });
  window.addEventListener('pointermove', (e) => {
    if (!aim || e.pointerId !== aim.id) return;
    const spot = groundAt(e.clientX, e.clientY);
    if (!spot) return;
    const dx = e.clientX - aim.x;
    const dy = e.clientY - aim.y;
    if (dx * dx + dy * dy > 36) aim.moved = true;
    aim.gx = spot.x;
    aim.gz = spot.z;
    if (aim.moved) Input.pointer = { x: spot.x, z: spot.z };
  });
  function endAim(e) {
    if (!aim || e.pointerId !== aim.id) return;
    const held = aim;
    aim = null;
    const dt = performance.now() - held.t;
    if (!held.moved && dt < 450) {
      const machine = machineAt(e.clientX, e.clientY);
      if (machine) {
        Input.pointer = null;
        machine.cycleMode();
        return;
      }
      Input.pointer = { x: held.gx, z: held.gz };
      return;
    }
    Input.pointer = null;
  }
  window.addEventListener('pointerup', endAim);
  window.addEventListener('pointercancel', (event) => {
    if (aim && aim.id === event.pointerId) { aim = null; Input.pointer = null; }
  });
  window.addEventListener('resize', () => {
    applyFov(camera);
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  let last = performance.now();
  let hidden = document.hidden;
  document.addEventListener('visibilitychange', () => { hidden = document.hidden; });
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = clampFrame(now, last);
    last = now;
    if (!hidden) {
      if (game.pendingPrestige) {
        const prestige = game.econ.prestige + CONFIG.prestigeStep;
        const lifetime = game.econ.lifetime;
        game.unmount();
        game = new Game(scene, camera, { prestige, lifetime });
        window.__game = game;
        Save.write(game);
      }
      if (!game.paused) game.update(dt);
      renderer.render(scene, camera);
    }
  }
  requestAnimationFrame(frame);
  if (TESTING) {
    // Let one frame establish camera matrices, then run the deterministic sim.
    requestAnimationFrame(() => {
      try {
        const result = runTests(window.__game);
        const pre = document.createElement('pre');
        pre.id = 'test-result';
        pre.style.cssText = 'position:fixed;left:0;bottom:0;z-index:20;background:#fff;color:#102;padding:8px;font:12px/1.35 ui-monospace,monospace;max-height:45vh;overflow:auto;margin:0';
        pre.textContent = result;
        document.body.appendChild(pre);
        document.title = result.indexOf('TEST_OK') === 0 ? 'TEST_OK' : 'TEST_FAIL';
      } catch (err) {
        document.title = 'TEST_FAIL';
        const pre = document.createElement('pre');
        pre.id = 'test-result';
        pre.textContent = 'TEST_FAIL\n' + err.stack;
        document.body.appendChild(pre);
      }
    });
  }
}

try {
  boot();
} catch (error) {
  const message = document.createElement('pre');
  message.id = 'boot-error';
  message.textContent = 'CNC Ready could not start. Reload in a browser with 3D graphics enabled.';
  document.body.appendChild(message);
  document.title = 'BOOT_FAIL';
  console.error(error);
}
