import * as THREE from "three";

import { addStudioLights, type HalftoneRenderer } from "../lib/halftone";
import { lerp, seeded, smoothstep } from "../lib/math";

/**
 * "How it works" scene: four slabs (pages, routes, services, data) that start
 * as one block, separate, light up one file and its links, then grow new blue
 * files. Driven by a continuous step value 0..4.
 */
export function buildLayerStack(ht: HalftoneRenderer) {
  const { scene, camera } = ht;
  scene.background = new THREE.Color(0xffffff);
  addStudioLights(scene, 1.05);

  const grey = new THREE.MeshStandardMaterial({ color: 0x9aa0ad, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x4a515d, roughness: 0.9 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x2c63ff, roughness: 0.5, emissive: 0x14318f });
  const rand = seeded(11);

  const slabs: THREE.Group[] = [];
  const added: THREE.Mesh[] = [];
  let focus: THREE.Mesh | null = null;

  for (let layer = 0; layer < 4; layer++) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(9, 0.35, 6), grey));
    const count = [5, 6, 5, 3][layer];
    for (let k = 0; k < count; k++) {
      const h = 0.5 + rand() * 1.2;
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1, 1.1), dark);
      m.scale.y = h;
      m.position.set(-3.4 + (k % 3) * 2.6 + (layer % 2) * 0.9, 0.17 + h / 2, -1.6 + Math.floor(k / 3) * 2.8);
      g.add(m);
      if (layer === 1 && k === 1) focus = m;
    }
    if (layer >= 1) {
      const a = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1, 1.1), blue);
      a.position.set(3.2, 0.17, 1.5);
      a.scale.y = 0.001;
      g.add(a);
      added.push(a);
    }
    scene.add(g);
    slabs.push(g);
  }

  const links = [0, 1, 2].map((i) => {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1, 0.14), blue);
    c.position.set(-0.8 + (i % 2) * 0.9, 0, 1.2);
    scene.add(c);
    return c;
  });

  return (step: number) => {
    const separate = smoothstep(step - 0.6);
    slabs.forEach((g, i) => {
      g.position.y = (1.5 - i) * lerp(0.36, 3.1, separate);
      g.rotation.y = lerp(-0.2, 0.25, step / 4);
    });

    const explain = smoothstep(step - 1.6);
    if (focus) focus.material = explain > 0.5 ? blue : dark;
    links.forEach((c, i) => {
      const y0 = slabs[i].position.y;
      const y1 = slabs[i + 1].position.y;
      c.position.y = (y0 + y1) / 2;
      c.scale.y = Math.max(0.001, (y0 - y1) * explain);
    });

    const track = smoothstep(step - 2.6);
    added.forEach((a, i) => {
      const h = Math.max(0.001, (1 + i * 0.3) * smoothstep(track * 1.4 - i * 0.15));
      a.scale.y = h;
      a.position.y = 0.17 + h / 2;
    });

    const radius = lerp(20, 27, separate);
    camera.position.set(radius * 0.72, lerp(9, 13, separate), radius * 0.72);
    camera.lookAt(0, 0, 0);
    ht.render();
  };
}
