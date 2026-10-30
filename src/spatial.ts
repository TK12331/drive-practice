/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
export interface Footprint { x: number; z: number; rotation?: number; width: number; length: number }

export function rectangleCorners(x: number, z: number, heading: number, width: number, length: number) {
  const c = Math.cos(heading), s = Math.sin(heading);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({
    x: x + c * a * width / 2 + s * b * length / 2,
    z: z - s * a * width / 2 + c * b * length / 2,
  }));
}

/** Full-size oriented footprints; touching edges are allowed, penetration is not. */
export function footprintsOverlap(a: Footprint, b: Footprint): boolean {
  const ar = a.rotation ?? 0, br = b.rotation ?? 0;
  const aRight = { x: Math.cos(ar), z: -Math.sin(ar) }, aForward = { x: Math.sin(ar), z: Math.cos(ar) };
  const bRight = { x: Math.cos(br), z: -Math.sin(br) }, bForward = { x: Math.sin(br), z: Math.cos(br) };
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const axis of [aRight, aForward, bRight, bForward]) {
    const radiusA = a.width / 2 * Math.abs(aRight.x * axis.x + aRight.z * axis.z)
      + a.length / 2 * Math.abs(aForward.x * axis.x + aForward.z * axis.z);
    const radiusB = b.width / 2 * Math.abs(bRight.x * axis.x + bRight.z * axis.z)
      + b.length / 2 * Math.abs(bForward.x * axis.x + bForward.z * axis.z);
    if (Math.abs(dx * axis.x + dz * axis.z) >= radiusA + radiusB - 1e-9) return false;
  }
  return true;
}
