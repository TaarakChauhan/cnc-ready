import * as THREE from 'three';

const MATS = new Map();
const SURFACE = { ready: false };
function texRand(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeCanvasTex(size, draw, linear) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = linear ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.userData.shared = true;
  return tex;
}
function paintNoise(ctx, size, rand, contrast) {
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    const n = 188 + (rand() - 0.5) * contrast;
    const v = Math.max(0, Math.min(255, n));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
function heightToNormal(heightCanvas, strength) {
  const size = heightCanvas.width;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, size, size).data;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const at = (x, y) => src[(((y + size) % size) * size + ((x + size) % size)) * 4];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) / 255 * strength;
      const dy = (at(x, y - 1) - at(x, y + 1)) / 255 * strength;
      const i = (y * size + x) * 4;
      img.data[i] = (dx * 0.5 + 0.5) * 255;
      img.data[i + 1] = (dy * 0.5 + 0.5) * 255;
      img.data[i + 2] = 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.userData.shared = true;
  return tex;
}
function buildSurfaces() {
  if (SURFACE.ready) return;
  const size = 256;
  const rand = texRand(0xc0ffee);
  SURFACE.paint = makeCanvasTex(size, (ctx) => paintNoise(ctx, size, rand, 28));
  SURFACE.paintR = makeCanvasTex(size, (ctx) => paintNoise(ctx, size, rand, 40), true);
  const concrete = document.createElement('canvas');
  concrete.width = size;
  concrete.height = size;
  const cctx = concrete.getContext('2d');
  cctx.fillStyle = '#b1b8bc';
  cctx.fillRect(0, 0, size, size);
  const grit = cctx.getImageData(0, 0, size, size);
  for (let i = 0; i < size * size; i++) {
    const n = (rand() - 0.5) * 16;
    grit.data[i * 4] += n;
    grit.data[i * 4 + 1] += n;
    grit.data[i * 4 + 2] += n;
  }
  cctx.putImageData(grit, 0, 0);
  for (let i = 0; i < 12; i++) {
    const x = rand() * size, y = rand() * size, r = 9 + rand() * 38;
    const haze = cctx.createRadialGradient(x,y,0,x,y,r);
    haze.addColorStop(0, i % 2 ? 'rgba(126,144,151,0.14)' : 'rgba(230,235,231,0.14)');
    haze.addColorStop(1, 'rgba(170,180,185,0)');
    cctx.fillStyle = haze;
    cctx.fillRect(x-r,y-r,2*r,2*r);
  }
  cctx.strokeStyle='rgba(46,62,72,.23)';
  cctx.lineWidth=2;
  cctx.strokeRect(0,0,size,size);
  SURFACE.concrete = new THREE.CanvasTexture(concrete);
  SURFACE.concrete.colorSpace = THREE.SRGBColorSpace;
  SURFACE.concrete.wrapS = SURFACE.concrete.wrapT = THREE.RepeatWrapping;
  SURFACE.concrete.anisotropy = 8;
  SURFACE.concrete.userData.shared = true;
  SURFACE.concreteN = heightToNormal(concrete, 0.48);
  const steel = document.createElement('canvas');
  steel.width = size;
  steel.height = size;
  const sctx = steel.getContext('2d');
  const sg = sctx.createLinearGradient(0, 0, size, 0);
  sg.addColorStop(0, '#8d949b');
  sg.addColorStop(0.5, '#d5dbe1');
  sg.addColorStop(1, '#8d949b');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, size, size);
  sctx.globalAlpha = 0.35;
  for (let y = 0; y < size; y += 2) {
    sctx.fillStyle = rand() > 0.5 ? '#ffffff' : '#5c656e';
    sctx.fillRect(0, y, size, 1);
  }
  sctx.globalAlpha = 1;
  SURFACE.steel = new THREE.CanvasTexture(steel);
  SURFACE.steel.colorSpace = THREE.SRGBColorSpace;
  SURFACE.steel.wrapS = SURFACE.steel.wrapT = THREE.RepeatWrapping;
  SURFACE.steel.anisotropy = 8;
  SURFACE.steel.userData.shared = true;
  SURFACE.brushN = heightToNormal(steel, 1.2);
  const wood = document.createElement('canvas');
  wood.width = size;
  wood.height = size;
  const wctx = wood.getContext('2d');
  wctx.fillStyle = '#8a5a32';
  wctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 6) {
    wctx.fillStyle = rand() > 0.5 ? 'rgba(60,30,12,0.25)' : 'rgba(255,220,170,0.12)';
    wctx.fillRect(0, y, size, 3);
  }
  SURFACE.wood = new THREE.CanvasTexture(wood);
  SURFACE.wood.colorSpace = THREE.SRGBColorSpace;
  SURFACE.wood.wrapS = SURFACE.wood.wrapT = THREE.RepeatWrapping;
  SURFACE.wood.anisotropy = 8;
  SURFACE.wood.userData.shared = true;
  const grass = document.createElement('canvas');
  grass.width = size;
  grass.height = size;
  const gctx = grass.getContext('2d');
  gctx.fillStyle = '#4e6a38';
  gctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 26; i++) {
    gctx.fillStyle = rand() > 0.5 ? '#3a5228' : '#6d8a48';
    gctx.beginPath();
    gctx.ellipse(rand() * size, rand() * size, 18 + rand() * 40, 12 + rand() * 24, rand(), 0, Math.PI * 2);
    gctx.fill();
  }
  for (let i = 0; i < 900; i++) {
    gctx.strokeStyle = rand() > 0.45 ? '#2d471c' : '#9bb56a';
    gctx.lineWidth = 1 + rand() * 1.5;
    const x = rand() * size;
    const y = rand() * size;
    gctx.beginPath();
    gctx.moveTo(x, y);
    gctx.lineTo(x + (rand() - 0.5) * 4, y - 6 - rand() * 10);
    gctx.stroke();
  }
  SURFACE.grass = new THREE.CanvasTexture(grass);
  SURFACE.grass.colorSpace = THREE.SRGBColorSpace;
  SURFACE.grass.wrapS = SURFACE.grass.wrapT = THREE.RepeatWrapping;
  SURFACE.grass.anisotropy = 8;
  SURFACE.grass.userData.shared = true;
  SURFACE.grassN = heightToNormal(grass, 1.6);
  const fabric = document.createElement('canvas');
  fabric.width = 128;
  fabric.height = 128;
  const fctx = fabric.getContext('2d');
  paintNoise(fctx, 128, rand, 22);
  SURFACE.fabric = new THREE.CanvasTexture(fabric);
  SURFACE.fabric.colorSpace = THREE.SRGBColorSpace;
  SURFACE.fabric.wrapS = SURFACE.fabric.wrapT = THREE.RepeatWrapping;
  SURFACE.fabric.userData.shared = true;
  SURFACE.softN = heightToNormal(concrete, 0.8);
  SURFACE.ready = true;
}
const TILE = { concrete: 2, grass: 2.4, leaf: 1.1, steel: 0.22, aluminum: 0.18, wood: 0.45, fabric: 0.18, skin: 0.16, paint: 0.7, plastic: 0.45, rubber: 0.3 };
function scaleUVs(geo, reps) {
  const uv = geo.attributes.uv;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * reps, uv.getY(i) * reps);
}
function mat(color, opts) {
  const o = opts || {};
  buildSurfaces();
  const kind = o.basic ? 'basic' : (o.kind || 'paint');
  const opacity = o.opacity == null ? 1 : o.opacity;
  const key = color + '|' + kind + '|' + opacity + '|' + (o.emissive || 0);
  let m = MATS.get(key);
  if (m) return m;
  if (o.basic || kind === 'basic') {
    m = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
  } else {
    const spec = {
      paint: { rough: 0.46, metal: 0.08, map: SURFACE.paint, roughMap: SURFACE.paintR, normal: SURFACE.softN, env: 0.75 },
      concrete: { rough: 0.88, metal: 0.02, map: SURFACE.concrete, normal: SURFACE.concreteN, env: 0.32 },
      steel: { rough: 0.28, metal: 0.94, map: SURFACE.steel, normal: SURFACE.brushN, env: 1.25 },
      aluminum: { rough: 0.2, metal: 1, map: SURFACE.steel, normal: SURFACE.brushN, env: 1.35 },
      wood: { rough: 0.74, metal: 0, map: SURFACE.wood, normal: SURFACE.softN, env: 0.22 },
      fabric: { rough: 0.94, metal: 0, map: SURFACE.fabric, env: 0.12 },
      skin: { rough: 0.58, metal: 0, env: 0.28 },
      rubber: { rough: 0.97, metal: 0, env: 0.08 },
      plastic: { rough: 0.24, metal: 0.05, map: SURFACE.paint, env: 0.85 },
      grass: { rough: 0.96, metal: 0, map: SURFACE.grass, normal: SURFACE.grassN, env: 0.12 },
      leaf: { rough: 0.82, metal: 0, map: SURFACE.grass, normal: SURFACE.grassN, env: 0.18 },
      glass: { rough: 0.05, metal: 0.04, env: 1.7 },
      decal: { rough: 0.5, metal: 0.02, env: 0.2 }
    }[kind] || { rough: 0.55, metal: 0.05, map: SURFACE.paint, env: 0.5 };
    const transparent = kind === 'glass' || opacity < 1;
    const glassOpacity = kind === 'glass' && o.opacity == null ? 0.32 : opacity;
    m = new THREE.MeshStandardMaterial({
      color,
      map: spec.map || null,
      roughness: spec.rough,
      metalness: spec.metal,
      roughnessMap: spec.roughMap || null,
      normalMap: spec.normal || null,
      normalScale: spec.normal ? new THREE.Vector2(kind === 'concrete' ? 1.4 : 0.6, kind === 'concrete' ? 1.4 : 0.6) : new THREE.Vector2(1, 1),
      envMapIntensity: spec.env,
      transparent,
      opacity: glassOpacity,
      depthWrite: !transparent || glassOpacity >= 0.9,
      emissive: o.emissive || 0x000000,
      emissiveIntensity: o.emissive ? 0.8 : 0
    });
  }
  m.userData.shared = true;
  MATS.set(key, m);
  return m;
}
function finishMesh(mesh, kind, span) {
  const basic = kind === 'basic';
  if (!basic) {
    const tile = TILE[kind] || 0.5;
    scaleUVs(mesh.geometry, Math.max(0.2, span / tile));
    mesh.castShadow = kind !== 'decal' && kind !== 'glass';
    mesh.receiveShadow = true;
  }
  return mesh;
}
function addBox(parent, w, h, d, x, y, z, color, basicOrKind) {
  const kind = basicOrKind === true ? 'basic' : (basicOrKind || 'paint');
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, kind === 'basic' ? { basic: true } : { kind }));
  mesh.position.set(x, y, z);
  finishMesh(mesh, kind, Math.max(w, h, d));
  parent.add(mesh);
  return mesh;
}
function addCyl(parent, rt, rb, h, x, y, z, color, segs, kind) {
  const k = kind || 'paint';
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs || 16), mat(color, { kind: k }));
  mesh.position.set(x, y, z);
  finishMesh(mesh, k, Math.max(rt * 2, h));
  parent.add(mesh);
  return mesh;
}
function makeEnvMap(renderer) {
  const env = new THREE.Scene();
  const sky = document.createElement('canvas');
  sky.width = 16;
  sky.height = 128;
  const ctx = sky.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#c5d7e8');
  g.addColorStop(0.45, '#8fb4d4');
  g.addColorStop(0.72, '#d7c4a4');
  g.addColorStop(1, '#6d6458');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 128);
  const tex = new THREE.CanvasTexture(sky);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  env.add(new THREE.Mesh(new THREE.SphereGeometry(12, 24, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide })));
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff3d2 }));
  sunDisc.position.set(6, 7, 3);
  env.add(sunDisc);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const out = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
  return out;
}
function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    const mats = [].concat(o.material || []);
    mats.forEach((m) => {
      if (!m || m.userData.shared) return;
      if (m.map && !m.map.userData.shared) m.map.dispose();
      m.dispose();
    });
  });
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function makeLabel(text, opt) {
  const o = opt || {};
  const w = o.w || 256;
  const h = o.h || 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  function draw(t) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = o.bg || 'rgba(21,34,46,0.92)';
    roundRect(ctx, 6, 6, w - 12, h - 12, 28);
    ctx.fill();
    ctx.fillStyle = o.fg || '#eef7fb';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = String(t).split('\n');
    const size = Math.min(lines.length > 2 ? 36 : 44, (h - 10) / lines.length - 4);
    ctx.font = '800 ' + size + 'px sans-serif';
    lines.forEach((line, i) => {
      ctx.fillText(line, w / 2, h / 2 + (i - (lines.length - 1) / 2) * (size + 6), w - 28);
    });
  }
  draw(text);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.dynamic = true;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sprite.scale.set(o.sx || 1.7, o.sy || 0.85, 1);
  sprite.userData.setText = (t) => { draw(t); tex.needsUpdate = true; };
  return sprite;
}

export { makeCanvasTex, scaleUVs, mat, addBox, addCyl, makeEnvMap, disposeTree, makeLabel };
