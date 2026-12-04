import * as THREE from 'three';

class FX {
  constructor(parent) {
    this.parts = [];
    for (let i = 0; i < 40; i++) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffe08a }));
      mesh.visible = false;
      parent.add(mesh);
      this.parts.push({ mesh, life: 0, vel: new THREE.Vector3() });
    }
  }
  burst(pos, color, n) {
    let left = n;
    for (let i = 0; i < this.parts.length && left > 0; i++) {
      const p = this.parts[i];
      if (p.life > 0) continue;
      p.life = 0.35 + Math.random() * 0.25;
      p.mesh.visible = true;
      p.mesh.position.copy(pos);
      p.mesh.material.color.setHex(color);
      p.vel.set((Math.random() - 0.5) * 2.2, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 2.2);
      left--;
    }
  }
  update(dt) {
    this.parts.forEach((p) => {
      if (p.life <= 0) return;
      p.life -= dt;
      p.vel.y -= dt * 6;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.life <= 0) p.mesh.visible = false;
    });
  }
}

export { FX };
