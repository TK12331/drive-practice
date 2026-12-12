/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";
import { addDaylight } from "./daylight";
import { RENDER_OPTIONS, type RenderOptions } from "./render-options";
import type { LevelConfig } from "./data";

/** Build readable everyday surroundings around the authoritative bay/obstacle layout. */
export function buildTrainingEnvironment(scene: THREE.Scene, level: LevelConfig, options: RenderOptions): THREE.Group | undefined {
  const road = level.id === "parallel";
  const garage = !!level.garage;
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const concrete = new THREE.MeshStandardMaterial({ color: garage ? 0x858b86 : 0xa9aaa0, roughness: .96 });
  const grass = new THREE.MeshStandardMaterial({ color: 0x809b55, roughness: 1 });
  const white = new THREE.MeshBasicMaterial({ color: 0xe5e3d5 });
  const yellow = new THREE.MeshBasicMaterial({ color: 0xd8bd60 });
  const joint = new THREE.MeshBasicMaterial({ color: 0x858b83 });
  const markings = new Map<THREE.Material, THREE.Mesh[]>();
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(unit, material);
    mesh.position.set(x, y, z); mesh.scale.set(w, h, d);
    mesh.receiveShadow = true;
    if (material === white || material === yellow || material === joint) {
      if (!markings.has(material)) markings.set(material, []);
      markings.get(material)!.push(mesh);
    } else scene.add(mesh);
    return mesh;
  };
  const asphalt = document.createElement("canvas"); asphalt.width = asphalt.height = 128;
  const ctx = asphalt.getContext("2d")!;
  ctx.fillStyle = garage ? "#737b77" : "#92908d"; ctx.fillRect(0, 0, 128, 128);
  let seed = 1234;
  for (let i = 0; i < 3200; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const x = seed % 128, y = (seed >>> 8) % 128;
    ctx.fillStyle = i % 2 ? "#ffffff0c" : "#00000010"; ctx.fillRect(x, y, 1, 1);
  }
  const texture = new THREE.CanvasTexture(asphalt);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(16, 16);
  texture.colorSpace = THREE.SRGBColorSpace;
  const pavement = !options.shadowSize && !garage && !level.night
    ? new THREE.MeshBasicMaterial({ color: 0xb5b8be, map: texture, aoMapIntensity: .52 })
    : new THREE.MeshStandardMaterial({ color: garage ? 0x9da49d : 0x929292, map: texture, roughness: .98 });
  if (pavement instanceof THREE.MeshStandardMaterial && options.shadowSize && !garage) {
    const loader = new THREE.TextureLoader();
    const root = import.meta.env.BASE_URL + "assets/daylight/";
    let released = false;
    pavement.addEventListener("dispose", () => { released = true; });
    loader.load(root + "aerial_asphalt_01_diff_1k.jpg", map => {
      if (released) { map.dispose(); return; }
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.setScalar(4);
      map.anisotropy = 8;
      map.colorSpace = THREE.SRGBColorSpace;
      pavement.color.set(0xc1bdb5);
      pavement.map = map;
      texture.dispose();
    });
    if (options === RENDER_OPTIONS.high) {
      loader.load(root + "asphalt_02_nor_gl_1k.jpg", map => {
        if (released) { map.dispose(); return; }
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.repeat.setScalar(16);
        map.anisotropy = 8;
        pavement.normalMap = map;
        pavement.normalScale.setScalar(.25);
        pavement.roughness = .84;
        pavement.needsUpdate = true;
      });
    }
  }
  box(0, .005, 0, level.worldSize, .008, level.worldSize, pavement);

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

  for (const [material, pieces] of markings) {
    const batch = new THREE.InstancedMesh(unit, material, pieces.length);
    pieces.forEach((piece, i) => { piece.updateMatrix(); batch.setMatrixAt(i, piece.matrix); });
    scene.add(batch);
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

  if (!level.night) pavement.aoMap = addDaylight(scene, level, options) ?? null;
  return undefined;
}
