/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";

type Cluster = [number, number, number, number, number, number, number];
type Tree = [number, number, number];

/** A spray of paired leaves, with transparent gaps for light and cast shadows. */
function leafSpray(random: () => number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d")!;
  c.translate(128, 128);
  for (let i = 0; i < 14; i++) {
    c.rotate(2.4);
    const length = 54 + random() * 59;
    c.fillStyle = "#706247";
    c.fillRect(-1, -length, 2, length);
    for (let j = 0; j < 13; j++) {
      const y = -length * (.12 + j / 14);
      const side = j % 2 ? 1 : -1;
      const light = 115 + Math.floor(random() * 140);
      c.fillStyle = `rgb(${light},${light},${light * .85})`;
      c.beginPath();
      c.ellipse(side * 9, y, 5 + random() * 4, 11 + random() * 7, side * .95, 0, Math.PI * 2);
      c.fill();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function addStreetPlanting(scene: THREE.Scene, trees: Tree[], clusters: Cluster[], high: boolean) {
  let seed = 9507;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const item = new THREE.Object3D(), color = new THREE.Color();
  const bark = new THREE.InstancedMesh(new THREE.CylinderGeometry(.55, 1, 1, 8),
    new THREE.MeshStandardMaterial({ color: 0x69513b }), trees.length * 9);
  const up = new THREE.Vector3(0, 1, 0), delta = new THREE.Vector3();
  let branch = 0;
  function limb(a: THREE.Vector3, b: THREE.Vector3, radius: number) {
    delta.subVectors(b, a);
    item.position.lerpVectors(a, b, .5);
    item.scale.set(radius, delta.length(), radius);
    item.quaternion.setFromUnitVectors(up, delta.normalize());
    item.updateMatrix();
    bark.setMatrixAt(branch++, item.matrix);
  }
  for (const [x, z, h] of trees) {
    limb(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, h, z), .19);
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4;
      limb(new THREE.Vector3(x, h * (.46 + random() * .23), z),
        new THREE.Vector3(x + Math.cos(a) * 1.45, h + random() * .45, z + Math.sin(a) * 1.45), .068);
    }
  }
  bark.castShadow = bark.receiveShadow = true;
  scene.add(bark);

  const density = high ? 13 : 5;
  const foliage = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshLambertMaterial({ map: leafSpray(random), alphaTest: .39, side: THREE.DoubleSide }),
    clusters.length * density);
  const blooms = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshLambertMaterial(), clusters.length * 6);
  let leaf = 0, flower = 0;
  for (const [x, y, z, w, h, d, tint] of clusters) {
    const bush = y < 1.5;
    for (let i = 0; i < density; i++) {
      const a = i * 2.4, r = Math.sqrt(random()) * .85;
      item.position.set(x + Math.cos(a) * r * w, y + (random() - .5) * h, z + Math.sin(a) * r * d);
      item.scale.set(w * 1.65, h * 1.85, 1);
      item.rotation.set(random() * Math.PI, a, random() * Math.PI);
      item.updateMatrix();
      foliage.setMatrixAt(leaf, item.matrix);
      foliage.setColorAt(leaf++, color.set(tint).multiplyScalar(1.2 + random() * .85));
    }
    if (bush && high && random() < .42) {
      const petal = random() < .5 ? 0xffb42d : 0xfff3ce;
      for (let i = 0; i < 6; i++) {
        item.position.set(x + random() * .55 - .28, y + h * .71 + random() * .16, z + random() * .6 - .3);
        item.scale.setScalar(.035 + random() * .035);
        item.updateMatrix();
        blooms.setMatrixAt(flower, item.matrix);
        blooms.setColorAt(flower++, color.set(petal));
      }
    }
  }
  foliage.castShadow = foliage.receiveShadow = true;
  blooms.count = flower;
  scene.add(foliage, blooms);
}
