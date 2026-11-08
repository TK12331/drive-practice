/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";
import type { cabinGeometry } from "./driver-view.ts";
type Cabin = ReturnType<typeof cabinGeometry>;

/** Lower the front edge of the sedan bonnet by six centimetres. */
export function slopeHood(geometry: THREE.BufferGeometry, length: number): void {
  // RoundedBoxGeometry is non-indexed. Recomputing normals would flatten every
  // triangle independently; this shear transforms its original smooth normals.
  geometry.applyMatrix4(new THREE.Matrix4().set(
    1, 0, 0, 0,
    0, 1, -.06 / length, -.03,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ));
}

/** A shallow shared crown for the roof, inner lining, window tops and pillars. */
export function roofHeightAt(cabin: Cabin, z: number): number {
  const along = THREE.MathUtils.clamp((z - cabin.roofZ) / (cabin.roofLength / 2), -1, 1);
  return cabin.roofY - cabin.roofCrown * along * along;
}

export function bendRoof(geometry: THREE.BufferGeometry, cabin: Cabin, centerZ: number): void {
  const positions = geometry.getAttribute("position");
  for (let i = 0; i < positions.count; i++) {
    positions.setY(i, positions.getY(i) + roofHeightAt(cabin, positions.getZ(i) + centerZ) - cabin.roofY);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
}

/** A tapered solid trim piece; all views use the same pillar boundaries. */
export function pillarGeometry(cabin: Cabin, side: number, bottomZ: number): THREE.BufferGeometry {
  const isA = bottomZ === cabin.aPillarZ, isB = bottomZ === cabin.bPillarZ;
  const topZ = isA ? cabin.roofFrontZ : isB ? bottomZ : cabin.roofRearZ;
  const bottomWidth = isA ? .095 : isB ? .095 : .18;
  const topWidth = isA ? .065 : isB ? .08 : .095;
  const bottomX = side * cabin.greenhouseWidth * .51, topX = bottomX * .92;
  const vertices: number[] = [];
  for (const [x, y, z, width] of [
    [bottomX, cabin.greenhouseBottom, bottomZ, bottomWidth],
    [topX, roofHeightAt(cabin, topZ), topZ, topWidth],
  ]) {
    for (const [dx, dz] of [[-.025, -width / 2], [.025, -width / 2], [.025, width / 2], [-.025, width / 2]]) vertices.push(x + dx, y, z + dz);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 5, 1, 0, 4, 5, 1, 6, 2, 1, 5, 6, 2, 7, 3, 2, 6, 7, 3, 4, 0, 3, 7, 4]);
  geometry.computeVertexNormals();
  return geometry;
}

/** Soften the sedan's shoulder and nose without moving wheel-arch contact geometry. */
export function contourSedanBody(geometry: THREE.BufferGeometry, length: number, bottom: number, top: number,
  cabin: Pick<Cabin, "hoodZ" | "hoodLength">): void {
  const positions = geometry.getAttribute("position");
  for (let i = 0; i < positions.count; i++) {
    const t = THREE.MathUtils.clamp((positions.getY(i) - bottom) / (top - bottom), 0, 1);
    const end = THREE.MathUtils.smoothstep(Math.abs(positions.getZ(i)), length * .32, length * .5);
    const z = positions.getZ(i), hoodRear = cabin.hoodZ - cabin.hoodLength / 2;
    // The sloping bonnet must be the visible upper surface, not the large
    // triangulated cap of the wheel-arch extrusion protruding through it.
    const hoodDrop = THREE.MathUtils.smoothstep(z, hoodRear - .3, hoodRear)
      * (.055 + .06 * THREE.MathUtils.clamp((z - hoodRear) / cabin.hoodLength, 0, 1));
    positions.setX(i, positions.getX(i) * (1 - .07 * t * t));
    positions.setY(i, positions.getY(i) - Math.max(.075 * end, hoodDrop) * t * t);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
}
