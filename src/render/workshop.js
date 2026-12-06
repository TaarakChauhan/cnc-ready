import * as THREE from 'three';
import { palette, workshop } from './generated/workshop.js';

const unpack = (encoded, make) => {
  const raw = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  return make(raw.buffer);
};
const materials = new Map();
const templates = new Map();

function getMaterial(key) {
  if (!materials.has(key)) {
    const [color, metalness, roughness] = palette[key];
    const emissiveIntensity = key === 'pale' ? 0.48 : key === 'turquoise' ? 0.26 : 0;
    const m = new THREE.MeshStandardMaterial({
      name: 'Workshop · ' + key, color, metalness, roughness,
      emissive: emissiveIntensity ? color : 0, emissiveIntensity,
      envMapIntensity: metalness > 0.5 ? 1.05 : 0.65
    });
    m.userData.shared = true;
    materials.set(key, m);
  }
  return materials.get(key);
}

/** Built once per assembly; exported Blender poses and geometry are in local game coordinates. */
export function workshopModel(role) {
  if (!templates.has(role)) {
    if (!workshop[role]) throw Error('Unknown workshop model: ' + role);
    const template = new THREE.Group();
    template.name = 'Blender · ' + role;
    template.userData.workshopRole = role;
    for (const [materialKey, p, n, i] of workshop[role]) {
      const quantized = unpack(p, (b) => new Int16Array(b));
      const points = Float32Array.from(quantized, (value) => value * 0.0001);
      const directions = unpack(n, (b) => new Int8Array(b));
      const indices = unpack(i, (b) => new Uint16Array(b));
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(points, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(directions, 3, true));
      geo.setIndex(new THREE.BufferAttribute(indices, 1));
      geo.computeBoundingSphere();
      geo.userData.shared = true;
      const mesh = new THREE.Mesh(geo, getMaterial(materialKey));
      mesh.castShadow = materialKey !== 'pale';
      mesh.receiveShadow = true;
      template.add(mesh);
    }
    templates.set(role, template);
  }
  return templates.get(role).clone(true);
}
