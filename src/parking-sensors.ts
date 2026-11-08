/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
interface Footprint { x: number; z: number; width: number; length: number; rotation?: number }
interface Pose { x: number; z: number; heading: number }

export const REAR_SENSOR_RANGE = 2.5;

export type RearAlertLevel = "hidden" | "clear" | "warning" | "danger";

/** Small release margins keep alerts stable when hovering near a threshold. */
export function rearAlertLevel(distance: number, previous: RearAlertLevel): RearAlertLevel {
  if (!Number.isFinite(distance) || distance > (previous === "hidden" ? 1.5 : 1.58)) return "hidden";
  if (distance < .4 || (previous === "danger" && distance < .45)) return "danger";
  if (distance < .8 || ((previous === "warning" || previous === "danger") && distance < .85)) return "warning";
  return "clear";
}

// Ray/slab intersection in the obstacle's own horizontal reference frame.
function rayBox(ox: number, oz: number, dx: number, dz: number, box: Footprint): number {
  const c = Math.cos(box.rotation ?? 0), s = Math.sin(box.rotation ?? 0);
  const x = c * (ox - box.x) - s * (oz - box.z);
  const z = s * (ox - box.x) + c * (oz - box.z);
  const vx = c * dx - s * dz, vz = s * dx + c * dz;
  let near = 0, far = REAR_SENSOR_RANGE;
  for (const [p, v, half] of [[x, vx, box.width / 2], [z, vz, box.length / 2]]) {
    if (Math.abs(v) < 1e-8) {
      if (Math.abs(p) > half) return Infinity;
    } else {
      const a = (-half - p) / v, b = (half - p) / v;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
      if (near > far) return Infinity;
    }
  }
  return near;
}

/** Three rear bumper sensors, each with a sampled 60-degree detection fan. */
export function rearObstacleDistance(pose: Pose, car: { width: number; length: number }, obstacles: Footprint[], worldSize: number): number {
  const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
  const halfWorld = worldSize / 2;
  let nearest = Infinity;
  for (const offset of [-.38, 0, .38]) {
    const ox = pose.x + c * car.width * offset - s * car.length / 2;
    const oz = pose.z - s * car.width * offset - c * car.length / 2;
    for (const angle of [-30, -15, 0, 15, 30]) {
      const yaw = pose.heading + angle * Math.PI / 180;
      const dx = -Math.sin(yaw), dz = -Math.cos(yaw);
      for (const box of obstacles) nearest = Math.min(nearest, rayBox(ox, oz, dx, dz, box));
      if (Math.abs(ox) >= halfWorld || Math.abs(oz) >= halfWorld) nearest = 0;
      for (const [p, v] of [[ox, dx], [oz, dz]]) {
        if (Math.abs(v) > 1e-8) {
          const distance = ((v > 0 ? halfWorld : -halfWorld) - p) / v;
          if (distance >= 0 && distance <= REAR_SENSOR_RANGE) nearest = Math.min(nearest, distance);
        }
      }
    }
  }
  return nearest;
}
