/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";

export function createCabinDisplay() {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 192;
  const ctx = canvas.getContext("2d")!;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(.325, .122),
    new THREE.MeshBasicMaterial({ map, toneMapped: false }));
  let previous = "";
  function update(gear: number, speed: number) {
    const label = gear < 0 ? "R" : "D";
    if (previous === label + speed) return;
    previous = label + speed;
    ctx.fillStyle = "#091420";
    ctx.fillRect(0, 0, 512, 192);
    ctx.fillStyle = "#73efc4";
    ctx.font = "bold 72px sans-serif";
    ctx.fillText(label, 50, 122);
    ctx.fillStyle = "#425164";
    ctx.fillRect(151, 40, 3, 112);
    ctx.fillStyle = "#f3f9ff";
    ctx.font = "bold 108px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(speed), 260, 134);
    ctx.textAlign = "left";
    ctx.fillStyle = "#adbecb";
    ctx.font = "36px sans-serif";
    ctx.fillText("km/h", 360, 130);
    map.needsUpdate = true;
  }
  return { screen, update };
}
