/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
export interface VehiclePose { x: number; z: number; heading: number }

/** Mesh origin remains at body center; all rolling constraints use the rear axle. */
export function wheelLayout(car: { id: string; width: number; wheelbase: number }) {
  const wheelWidth = car.id === "suv" ? .29 : .255;
  return {
    radius: car.id === "suv" ? .41 : car.id === "sedan" ? .355 : .35,
    wheelWidth,
    track: car.width - wheelWidth,
    frontZ: car.wheelbase / 2,
    rearZ: -car.wheelbase / 2,
  };
}

/** Exact constant-steer arc, with signed rear-axle travel; +X and positive steer are left. */
export function advanceVehicle(pose: VehiclePose, distance: number, steer: number, wheelbase: number): VehiclePose {
  const half = wheelbase / 2;
  const curvature = Math.tan(steer) / wheelbase;
  const turn = distance * curvature;
  const middle = pose.heading + turn / 2;
  // sinc formulation avoids cancellation near straight travel and is exactly reversible.
  const sinc = Math.abs(turn) < 1e-8 ? 1 - turn * turn / 24 : Math.sin(turn / 2) / (turn / 2);
  const rearX = pose.x - Math.sin(pose.heading) * half + distance * sinc * Math.sin(middle);
  const rearZ = pose.z - Math.cos(pose.heading) * half + distance * sinc * Math.cos(middle);
  const heading = pose.heading + turn;
  return { x: rearX + Math.sin(heading) * half, z: rearZ + Math.cos(heading) * half, heading };
}

/** Each front tire shares the rear axle's instantaneous center of rotation. */
export function wheelSteerAngle(steer: number, wheelbase: number, lateralOffset: number): number {
  const curvature = Math.tan(steer) / wheelbase;
  return Math.atan2(wheelbase * curvature, 1 - lateralOffset * curvature);
}

export function wheelTravelScale(steer: number, wheelbase: number, lateralOffset: number, front: boolean): number {
  const curvature = Math.tan(steer) / wheelbase;
  return Math.hypot(1 - lateralOffset * curvature, front ? wheelbase * curvature : 0);
}
