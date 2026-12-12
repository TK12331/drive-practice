/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";
import type { LevelConfig } from "./data";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { addStreetPlanting } from "./streetscape.ts";
import { RENDER_OPTIONS, type RenderOptions } from "./render-options.ts";

// Shared sky and reflection panorama. The horizon band gives glass and paint
// a continuous highlight even in the preset without real-time shadows.
export function addDaylight(scene: THREE.Scene, level: LevelConfig, options: RenderOptions) {
  const realtimeShadows = options.shadowSize > 0;
  const high = options === RENDER_OPTIONS.high;
  const canvas = document.createElement("canvas");
  canvas.width = 1024; canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  for (const [stop, color] of [
    [0, "#2364ae"], [.36, "#68aff1"], [.49, "#e6f3ff"],
    [.51, "#ffe8c9"], [.54, "#536577"], [1, "#353943"],
  ] as const) sky.addColorStop(stop, color);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, 1024, 512);
  const panorama = new THREE.CanvasTexture(canvas);
  panorama.colorSpace = THREE.SRGBColorSpace;
  panorama.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = panorama;
  if (realtimeShadows) {
    scene.environment = panorama;
    new RGBELoader().load(import.meta.env.BASE_URL + "assets/daylight/park_parking_1k.hdr", hdr => {
      // A quality or level switch can finish while the panorama is decoding.
      if (scene.background !== panorama) { hdr.dispose(); return; }
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = hdr;
    });
  }
  scene.environmentIntensity = high ? .42 : .38;
  const shadows = document.createElement("canvas");
  shadows.width = shadows.height = 1024;
  const shade = shadows.getContext("2d")!;
  const scale = shadows.width / level.worldSize;
  shade.translate(512, 512);
  shade.scale(scale, scale);
  shade.fillStyle = "#0d1828";
  for (const car of level.obstacles.filter(o => o.kind === "car")) {
    shade.save();
    shade.translate(car.x + .52, car.z + .34);
    shade.rotate(-(car.rotation ?? 0));
    shade.beginPath();
    shade.roundRect(-car.width / 2, -car.length / 2, car.width + .25, car.length, .38);
    shade.fill();
    shade.restore();
  }

  // Batch repeating street details to keep the extra mirror views inexpensive.
  type Part = [number, number, number, number, number, number, number];
  const blocks: Part[] = [], leaves: Part[] = [], hills: Part[] = [];
  const trees: [number, number, number][] = [];
  let seed = 38;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const foliage = [0x52774b, 0x669045, 0x849e46, 0x98ad58, 0x456d50];
  const tree = (x: number, z: number) => {
    const h = 3.6 + random() * 1.3;
    if (realtimeShadows) trees.push([x, z, h]);
    else blocks.push([x, h / 2, z, .21, h, .21, 0x775b45]);
    for (let i = 0; i < 19; i++) {
      const a = i * 2.4, r = Math.sqrt(random()) * 1.8;
      const size = .65 + random() * .65;
      const cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r;
      if (!realtimeShadows) {
        shade.beginPath();
        shade.ellipse(cx + h * .89, cz + h * .56, size, size * .85, a, 0, 2 * Math.PI);
        shade.fill();
      }
      leaves.push([cx, h + 1.1 - r * .8 + random(), cz,
        size, size * .86, size, foliage[i % foliage.length]]);
    }
  };
  for (const curb of level.obstacles.filter(o => o.kind === "curb")) {
    const side = Math.sign(curb.z), z = curb.z + side * 3.5;
    for (let x = -curb.width / 2 + 1; x < curb.width / 2; x += 5.6) tree(x, z);
    for (let x = -curb.width / 2; x < curb.width / 2; x += .55) {
      leaves.push([x, .38, z + random() * .4, .66, .35 + random() * .45, .65, foliage[Math.floor(random() * 5)]]);
    }
    blocks.push([0, .13, z - side * 1.2, curb.width, .26, .16, 0xd2c6b1]);
    if (realtimeShadows) {
      for (let x = -curb.width / 2 + 3.8; x < curb.width / 2; x += 11.2) {
        const pole = z - side * .95;
        blocks.push([x, 2.38, pole, .095, 4.7, .095, 0x263343],
          [x, .31, pole, .18, .6, .18, 0x414855],
          [x, 4.7, pole - side * .49, .16, .09, 1.1, 0x263343],
          [x, 4.64, pole - side * .76, .145, .04, .52, 0xfff7db]);
      }
    }
    // Recessed glazing, timber fins and projecting balcony slabs.
    for (let i = -2; i <= 2; i++) {
      const x = i * 12.6, front = z + side * (3.4 + random() * 4);
      const stories = 2 + Math.floor(random() * 4);
      blocks.push([x, stories * 1.55, front + side * 4, 11.6, stories * 3.1, 8, i % 2 ? 0xe7dcc6 : 0xf6efe1]);
      for (let j = 0; j < stories; j++) {
        const y = j * 3.1;
        blocks.push([x, y + 3.04, front - side * .6, 11.9, .24, 2, 0xfff6e4]);
        for (const dx of [-3.6, 0, 3.6]) {
          blocks.push([x + dx, y + 1.46, front, 3.15, 2.6, .12, j % 2 ? 0x52758e : 0x354f60],
            [x + dx, y + 1.46, front - side * .1, .09, 2.62, .14, 0x273744],
            [x + dx - 1.72, y + 1.5, front - side * .55, .32, 3, 1.22, 0xaf7952]);
        }
        if (high) {
          for (let k = -5; k <= 5; k++) {
            blocks.push([x + k, y + .55, front - side * 1.52, .03, .86, .04, 0x374559]);
          }
          const dx = j % 2 ? -3.6 : 3.6;
          blocks.push([x + dx, y + .34, front - side * 1.1, 2.7, .45, .6, 0xc1aa91],
            [x + dx, y + .74, front - side * 1.1, 2.55, .45, .52, 0x6b8944]);
        }
        if (j) blocks.push([x, y + .55, front - side * 1.5, 11.6, .78, .08, 0x73919e],
          [x, y + .98, front - side * 1.5, 11.6, .06, .1, 0x344857]);
      }
    }
  }
  // Close both ends of the horizon outside the playable square.
  blocks.push([0, -.12, 0, 180, .2, 180, 0x8a9768]);
  for (const side of [-1, 1]) {
    for (let z = -22; z <= 22; z += 4) {
      tree(side * (26 + random() * 3), z);
      blocks.push([side * 25, .2, z, 1, .4, 4, 0xcabfaf]);
      for (let i = 0; i < 5; i++) {
        leaves.push([side * 25, .62, z - 2 + i * .8, .55, .4 + random() * .52, .72, foliage[i]]);
      }
    }
    for (let i = 0; i < 17; i++) {
      const h = 6 + random() * 10, x = side * (38 + random() * 15), z = i * 5 - 40;
      blocks.push([x, h / 2, z, 7, h, 4.6, i % 2 ? 0xb5c3cd : 0xe1dcd1]);
      for (let y = h - 1.6; y > 0; y -= 2.8) {
        blocks.push([x - side * 3.51, y, z, .1, 1.65, 3.7, 0x3b586e],
          [x - side * 3.7, y - .85, z, .6, .18, 4.7, 0xffedd7]);
      }
    }
    for (let i = -4; i <= 4; i++) hills.push([side * 74, -5, i * 20, 22, 19 + random() * 17, 26, 0x7398bd]);
  }
  function batch(parts: Part[], geometry: THREE.BufferGeometry, cast: boolean) {
    // A single world-spanning batch intersects every mirror. Split by street
    // side so the camera frustum can reject entire rows and the distant skyline.
    const rows = new Map<number, Part[]>();
    for (const part of parts) {
      const [x, , z, width] = part;
      const key = width > level.worldSize ? 0 : Math.abs(x) >= 24 ? Math.sign(x) : Math.sign(z) * 2;
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key)!.push(part);
    }
    const material = realtimeShadows ? new THREE.MeshStandardMaterial({ roughness: .94 }) : new THREE.MeshLambertMaterial();
    const matrix = new THREE.Matrix4(), tint = new THREE.Color();
    for (const row of rows.values()) {
      const mesh = new THREE.InstancedMesh(geometry, material, row.length);
      if (!realtimeShadows) mesh.layers.set(SCENERY_LAYER);
      row.forEach(([x, y, z, w, h, d, color], i) => {
        mesh.setMatrixAt(i, matrix.makeScale(w, h, d).setPosition(x, y, z));
        mesh.setColorAt(i, tint.set(color));
      });
      mesh.castShadow = cast; mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
  batch(blocks, new THREE.BoxGeometry(), high);
  if (realtimeShadows) {
    addStreetPlanting(scene, trees, leaves, high);
    for (const part of leaves) {
      part[3] *= .58; part[4] *= .57; part[5] *= .58;
    }
  }
  const crown = new THREE.IcosahedronGeometry(1, 0);
  // Smooth the facets without multiplying triangles in the mirror passes.
  crown.setAttribute("normal", crown.getAttribute("position").clone());
  batch(leaves, crown, true);
  batch(hills, new THREE.IcosahedronGeometry(1, 1), false);
  if (realtimeShadows) return;
  shade.resetTransform();
  shade.filter = "blur(3px)";
  shade.globalCompositeOperation = "copy";
  shade.drawImage(shadows, 0, 0);
  // The paved surface uses this as an occlusion mask, avoiding a second
  // full-screen transparent draw in every camera.
  shade.filter = "none";
  shade.globalCompositeOperation = "destination-over";
  shade.fillStyle = "white";
  shade.fillRect(0, 0, shadows.width, shadows.height);
  return new THREE.CanvasTexture(shadows);
}

export const SCENERY_LAYER = 1;

export function carShadow(width: number, length: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 128; canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.filter = "blur(5px)";
  ctx.fillStyle = "#080e19";
  ctx.fillRect(14, 18, 100, 220);
  ctx.filter = "blur(2px)";
  for (const x of [12, 103]) for (const y of [60, 184]) ctx.fillRect(x, y, 13, 12);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.43, length * 1.19),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, opacity: .68, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = .035;
  mesh.renderOrder = 1;
  return mesh;
}
