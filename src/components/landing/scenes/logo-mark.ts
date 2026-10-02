import * as THREE from "three";

import type { HalftoneRenderer } from "../lib/halftone";
import { MARK_POINTS } from "../logo";

/** Footer scene: the Vilopran mark extruded in clear-coated metal, with its blue square. */
export function buildLogoMark(ht: HalftoneRenderer) {
  const { scene, camera } = ht;
  scene.background = new THREE.Color(0x000000);

  const shape = new THREE.Shape();
  MARK_POINTS.forEach(([x, y], i) => (i ? shape.lineTo(x - 12, -(y - 12)) : shape.moveTo(x - 12, -(y - 12))));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 3.2, bevelEnabled: true, bevelSize: 0.35, bevelThickness: 0.35, bevelSegments: 3 });
  geo.center();

  const group = new THREE.Group();
  group.add(
    new THREE.Mesh(
      geo,
      new THREE.MeshPhysicalMaterial({
        color: 0xd8dde8,
        roughness: 0.32,
        metalness: 0.15,
        clearcoat: 1,
        clearcoatRoughness: 0.2,
        iridescence: 0.45,
        sheen: 1,
        sheenColor: new THREE.Color(0xdfe9ff),
      }),
    ),
  );
  const cube = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.2, 3.2), new THREE.MeshStandardMaterial({ color: 0x2c63ff, emissive: 0x14318f }));
  cube.position.set(0, 12.6, 0);
  group.add(cube);
  scene.add(group);

  (
    [
      [6, 8, 10, 1],
      [-8, 4, 6, 0.5],
      [0, -8, 8, 0.35],
      [-4, 10, -8, 0.6],
    ] as const
  ).forEach(([x, y, z, k]) => {
    const l = new THREE.DirectionalLight(0xdfe9ff, k * Math.PI);
    l.position.set(x, y, z);
    scene.add(l);
  });
  scene.add(new THREE.AmbientLight(0xffffff, 0.15 * Math.PI));

  camera.position.set(0, 1.5, 48);
  camera.lookAt(0, 1.5, 0);

  /** angle in radians around the vertical axis */
  return (angle: number) => {
    group.rotation.y = angle;
    ht.render();
  };
}
