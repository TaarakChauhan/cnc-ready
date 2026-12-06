import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { workshopModel } from './workshop.js';

// The order badge matches the footprint and holes authored in Blender.
const bracketOutline = [[0,0],[26,0],[26,10],[10,10],[10,26],[0,26]];
const bracketHoles = [[5,19],[19,5]];
const bracketBadge = 'M' + bracketOutline.map(([x,y]) => x + ' ' + y).join('L') + 'Z' +
  bracketHoles.map(([x,y]) => 'M' + (x-2) + ' ' + y + 'a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z').join('');
function partBadge(id) { return CONFIG.parts[id]?.visual === 'angle-bracket' ? bracketBadge : ''; }

import { mat, addBox, addCyl } from '../render/assets.js';

function buildItemMesh(kind, partId) {
  if (kind === 'stock' || (kind === 'part' && partId === 'bracket')) {
    return workshopModel(kind === 'stock' ? 'stock' : 'bracket');
  }
  const g = new THREE.Group();
  if (kind === 'cut') addBox(g, 0.2, 0.12, 0.22, 0, 0.08, 0, 0x9aa3ab, 'steel');
  else if (kind === 'blank') addCyl(g, 0.12, 0.12, 0.08, 0, 0.06, 0, 0xc6a15a, 16, 'steel');
  else if (kind === 'crate') {
    addBox(g, 0.34, 0.26, 0.34, 0, 0.16, 0, 0x8d5a32, 'wood');
    addBox(g, 0.36, 0.04, 0.08, 0, 0.3, 0, 0xc4a574, 'wood');
  } else if (partId === 'shaft') {
    const c = addCyl(g, 0.045, 0.045, 0.38, 0, 0.08, 0, 0xb7c0c7, 16, 'steel');
    c.rotation.z = Math.PI / 2;
    for (const x of [-0.12,0.12]) {
      const collar = addCyl(g, 0.065, 0.065, 0.073, x, 0.08, 0, 0xcbd5dd, 16, 'steel');
      collar.rotation.z = Math.PI / 2;
    }
  } else if (partId === 'flange') {
    addCyl(g, 0.14, 0.14, 0.06, 0, 0.05, 0, 0xc4a574, 20, 'steel');
    addCyl(g, 0.045, 0.045, 0.09, 0, 0.08, 0, 0x8d6a45, 12, 'steel');
  } else if (partId === 'gear') {
    addCyl(g, 0.11, 0.11, 0.05, 0, 0.06, 0, 0xd7a441, 20, 'steel');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addBox(g, 0.05, 0.05, 0.045, Math.cos(a) * 0.145, 0.06, Math.sin(a) * 0.145, 0xd7a441, 'steel');
    }
  } else if (partId === 'housing') {
    addBox(g, 0.26, 0.16, 0.2, 0, 0.1, 0, 0x3d4f66, 'paint');
    addBox(g, 0.1, 0.08, 0.06, 0, 0.14, 0.08, 0x1b263b, 'steel');
  } else if (partId === 'impeller') {
    addCyl(g, 0.05, 0.1, 0.08, 0, 0.08, 0, 0x8fe0d2, 16, 'aluminum');
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const blade = addBox(g, 0.16, 0.015, 0.045, Math.cos(a) * 0.1, 0.1, Math.sin(a) * 0.1, 0x1a9e86, 'aluminum');
      blade.rotation.y = -a;
    }
  } else addBox(g, 0.16, 0.16, 0.16, 0, 0.1, 0, 0xffffff, 'plastic');
  return g;
}

function makePerson(shirt, hat) {
  const visual = new THREE.Group();
  const legL = new THREE.Group();
  const legR = new THREE.Group();
  legL.position.set(-0.1, 0.62, 0);
  legR.position.set(0.1, 0.62, 0);
  const legGeoL = addBox(legL, 0.12, 0.4, 0.12, 0, -0.2, 0, 0x243056, 'fabric');
  const legGeoR = addBox(legR, 0.12, 0.4, 0.12, 0, -0.2, 0, 0x243056, 'fabric');
  void legGeoL; void legGeoR;
  addBox(legL, 0.13, 0.07, 0.18, 0, -0.38, -0.03, 0x1a1c1f, 'rubber');
  addBox(legR, 0.13, 0.07, 0.18, 0, -0.38, -0.03, 0x1a1c1f, 'rubber');
  const body = addBox(visual, 0.42, 0.46, 0.26, 0, 0.92, 0, shirt, 'fabric');
  const armL = new THREE.Group();
  const armR = new THREE.Group();
  armL.position.set(-0.28, 1.08, 0);
  armR.position.set(0.28, 1.08, 0);
  addBox(armL, 0.1, 0.36, 0.1, 0, -0.16, 0, shirt, 'fabric');
  addBox(armR, 0.1, 0.36, 0.1, 0, -0.16, 0, shirt, 'fabric');
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 18, 14), mat(0xf3c3a1, { kind: 'skin' }));
  head.position.set(0, 1.32, 0);
  head.scale.set(1, 1.08, 0.92);
  head.castShadow = true;
  visual.add(head);
  // Nose sits on local -z so the mesh front matches the facing formula.
  const nose = addBox(visual, 0.055, 0.05, 0.07, 0, 1.3, -0.15, 0xe0a98a, 'skin');
  addBox(visual, 0.03, 0.028, 0.02, -0.05, 1.35, -0.155, 0x1b2430, 'plastic');
  addBox(visual, 0.03, 0.028, 0.02, 0.05, 1.35, -0.155, 0x1b2430, 'plastic');
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.157, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), mat(hat || 0xf0c014,{kind:'plastic'}));
  helmet.position.set(0,1.385,0);
  helmet.scale.set(1,0.93,1.06);
  helmet.castShadow = true;
  visual.add(helmet);
  addBox(visual, 0.23, 0.026, 0.115, 0, 1.405, -0.132, hat || 0xf0c014, 'plastic');
  addBox(visual, 0.32, 0.045, 0.012, 0, 0.82, -0.135, 0xe5dd99, 'fabric');
  addBox(visual, 0.18, 0.22, 0.08, 0, 1.0, 0.14, 0x2b2b2b, 'fabric');
  visual.add(legL, legR, armL, armR);
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.34, 14), mat(0x000000, { basic: true, opacity: 0.16 }));
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.025;
  const root = new THREE.Group();
  root.add(visual, blob);
  const carry = new THREE.Group();
  carry.position.set(0, 1.62, 0);
  visual.add(carry);
  visual.scale.setScalar(1.24);
  visual.position.y = -0.235;
  return { root, visual, body, legL, legR, armL, armR, head, nose, carry, phase: 0, bodyBase: 0.92 };
}
function animatePerson(p, speed, dt, carrying) {
  p.phase += dt * (4 + speed * 2.2);
  const swing = Math.sin(p.phase) * Math.min(0.65, speed * 0.11);
  p.legL.rotation.x = swing;
  p.legR.rotation.x = -swing;
  if (carrying) {
    p.armL.rotation.x = -0.9;
    p.armR.rotation.x = -0.9;
  } else {
    p.armL.rotation.x = -swing * 0.7;
    p.armR.rotation.x = swing * 0.7;
  }
  p.body.position.y = p.bodyBase + Math.abs(Math.sin(p.phase)) * 0.035 * Math.min(1, speed * 0.25);
}

// ---------------------------------------------------------------------------
// Economy
// ---------------------------------------------------------------------------

export { buildItemMesh, makePerson, animatePerson, partBadge };
