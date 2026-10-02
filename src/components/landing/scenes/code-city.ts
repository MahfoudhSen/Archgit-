import * as THREE from "three";

import { addStudioLights, type HalftoneRenderer } from "../lib/halftone";
import { lerp, seeded, smoothstep } from "../lib/math";

/** Hero scene: a grid of boxes, one per file, with a few blue "AI-written" files. */
export function buildCodeCity(ht: HalftoneRenderer) {
  const { scene, camera } = ht;
  scene.background = new THREE.Color(0x000000);
  addStudioLights(scene);

  const rand = seeded(7);
  const N = 26;
  const gap = 1.35;
  const grey = new THREE.MeshStandardMaterial({ color: 0xbfc4cf, roughness: 0.8, metalness: 0 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x2c63ff, roughness: 0.6, emissive: 0x0c1f5c });
  const geo = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (i % 6 === 2 || j % 7 === 3) continue; // streets between "folders"
      const x = (i - N / 2) * gap;
      const z = (j - N / 2) * gap;
      const h = 0.25 + Math.pow(rand(), 2.2) * (6.5 - Math.min(5.2, Math.hypot(x, z) * 0.28));
      const m = new THREE.Mesh(geo, rand() < 0.045 ? blue : grey);
      m.scale.set(1, h, 1);
      m.position.set(x, h / 2, z);
      scene.add(m);
    }
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: 0x050709 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  /** t: 0..1 along the fly-through. `phone` frames the city above the copy instead of beside it. */
  return (t: number, phone: boolean) => {
    const a = 0.35 + t * 1.25;
    const radius = lerp(46, 15, smoothstep(t));
    const y = lerp(40, 7, Math.pow(t, 0.8));
    camera.position.set(Math.cos(a) * radius, y, Math.sin(a) * radius);
    camera.lookAt(lerp(0, Math.cos(a + 1.2) * 4, t), lerp(0, 1.8, t), lerp(0, Math.sin(a + 1.2) * 4, t));
    ht.resize();
    const { width: w, height: h } = ht;
    if (w && h) {
      const k = 1 - smoothstep(t * 1.4);
      camera.setViewOffset(w, h, phone ? 0 : -w * 0.2 * k, phone ? h * 0.12 * k : 0, w, h);
    }
    ht.render();
  };
}
