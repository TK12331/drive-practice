/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";
import type { LevelConfig } from "./data";

/** Build readable everyday surroundings around the authoritative bay/obstacle layout. */
export function buildTrainingEnvironment(scene: THREE.Scene, level: LevelConfig): THREE.Group | undefined {
  const road = level.id === "parallel";
  const garage = !!level.garage;
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const concrete = new THREE.MeshStandardMaterial({ color: garage ? 0x858b86 : 0xa9aaa0, roughness: .96 });
  const grass = new THREE.MeshStandardMaterial({ color: 0x697b51, roughness: 1 });
  const white = new THREE.MeshBasicMaterial({ color: 0xe5e3d5 });
  const yellow = new THREE.MeshBasicMaterial({ color: 0xd8bd60 });
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(unit, material);
    mesh.position.set(x, y, z); mesh.scale.set(w, h, d);
    mesh.receiveShadow = true; scene.add(mesh); return mesh;
  };
  const asphalt = document.createElement("canvas"); asphalt.width = asphalt.height = 128;
  const ctx = asphalt.getContext("2d")!;
  ctx.fillStyle = garage ? "#737b77" : "#737772"; ctx.fillRect(0, 0, 128, 128);
  let seed = 1234;
  for (let i = 0; i < 3200; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const x = seed % 128, y = (seed >>> 8) % 128;
    ctx.fillStyle = i % 2 ? "#ffffff0c" : "#00000010"; ctx.fillRect(x, y, 1, 1);
  }
  const texture = new THREE.CanvasTexture(asphalt);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(16, 16);
  texture.colorSpace = THREE.SRGBColorSpace;
  box(0, .005, 0, level.worldSize, .008, level.worldSize,
    new THREE.MeshStandardMaterial({ color: garage ? 0x9da49d : 0x858b87, map: texture, roughness: .98 }));

  const edges = new Set<string>();
  const line = (ax: number, az: number, bx: number, bz: number, material: THREE.Material = white, width = .075) => {
    const keys = [`${ax.toFixed(3)},${az.toFixed(3)}`, `${bx.toFixed(3)},${bz.toFixed(3)}`].sort();
    const key = keys.join("/"); if (edges.has(key)) return; edges.add(key);
    const mesh = box((ax + bx) / 2, .019, (az + bz) / 2, Math.hypot(bx - ax, bz - az), .008, width, material);
    mesh.rotation.y = -Math.atan2(bz - az, bx - ax);
  };
  // Every bay is a closed rectangle, including occupied bays. No independent decorative grid.
  for (const bay of level.bays) {
    const c = Math.cos(bay.rotation), s = Math.sin(bay.rotation);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => ({
      x: bay.x + c * x * bay.width / 2 + s * z * bay.length / 2,
      z: bay.z - s * x * bay.width / 2 + c * z * bay.length / 2,
    }));
    corners.forEach((a, i) => { const b = corners[(i + 1) % 4]; line(a.x, a.z, b.x, b.z); });
  }

  for (const curb of level.obstacles.filter(o => o.kind === "curb")) {
    const sign = Math.sign(curb.z);
    box(0, .055, curb.z + sign * 1.18, curb.width, .1, 2.05, concrete);
    if (!garage) box(0, .025, curb.z + sign * 3.4, curb.width, .045, 2.3, grass);
    // Regular paving joints provide a useful, stable scale cue.
    for (let x = -curb.width / 2 + 1.2; x < curb.width / 2; x += 1.2) {
      const joint = new THREE.MeshBasicMaterial({ color: 0x858b83 });
      box(x, .108, curb.z + sign * 1.18, .018, .004, 2, joint);
    }
  }

  if (road) {
    // A road, rather than an empty test square: center lines and an end crossing.
    for (let x = -21; x <= 21; x += 3) line(x, -.1, x + 1.6, -.1, yellow, .09);
    for (let x = -18; x <= -15; x += .65) box(x, .023, 0, .35, .009, level.aisleWidth - .4, white);
  } else {
    // Flat aisle arrows, kept away from the turning area immediately opposite the target.
    for (const x of [-8, 8]) {
      line(x - .65, 0, x + .65, 0, white, .12);
      line(x + .65, 0, x + .1, -.4, white, .12);
      line(x + .65, 0, x + .1, .4, white, .12);
    }
  }

  if (garage) {
    const roof = new THREE.Group(); roof.name = "garage-cutaway-roof";
    const ceilingMat = new THREE.MeshStandardMaterial({ color: 0x7d827b, roughness: .96 });
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(30, .22, 27), ceilingMat);
    ceiling.position.set(0, 3.85, 0); roof.add(ceiling);
    for (const x of [-9, -3, 3, 9]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(.24, .35, 27), ceilingMat);
      beam.position.set(x, 3.6, 0); roof.add(beam);
      for (const z of [-3, 3]) {
        const light = new THREE.Mesh(new THREE.BoxGeometry(1.9, .035, .18), new THREE.MeshBasicMaterial({ color: 0xf3f3de }));
        light.position.set(x, 3.43, z); roof.add(light);
      }
    }
    scene.add(roof); return roof;
  }

  // Sidewalk trees and a regular street frontage replace the ring of floating blocks.
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x75674e, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x506b45, roughness: 1 });
  for (const curb of level.obstacles.filter(o => o.kind === "curb")) {
    const sign = Math.sign(curb.z);
    for (const x of [-12, -6, 6, 12]) {
      const z = curb.z + sign * 3.5;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.1, .15, 2.1, 7), trunkMat);
      trunk.position.set(x, 1.05, z); trunk.castShadow = true; scene.add(trunk);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 1), leafMat);
      crown.position.set(x, 2.5, z); crown.scale.y = 1.25; crown.castShadow = true; scene.add(crown);
    }
  }
  const facade = new THREE.MeshStandardMaterial({ color: 0xc1c1af, roughness: .95 });
  const glazing = new THREE.MeshStandardMaterial({ color: 0x566d74, roughness: .5 });
  for (const x of [-16, -8, 0, 8, 16]) {
    const z = road ? -13 : 19.5;
    const height = 5.5 + (Math.abs(x) % 3);
    box(x, height / 2, z, 7.5, height, 3, facade).castShadow = true;
    for (const y of [1.5, 3.3, 5.1]) if (y < height) for (const dx of [-2.4, -.8, .8, 2.4])
      box(x + dx, y, z + (road ? 1.51 : -1.51), .85, 1.1, .04, glazing);
  }
  return undefined;
}
