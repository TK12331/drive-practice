/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
export const PHYSICS_STEP = 1 / 60;
export interface VehicleMotion { x: number; z: number; heading: number; speed: number }

/** Interpolate adjacent simulation states; never feed the visual sample back into physics. */
export class VehiclePresentation {
  private previous: VehicleMotion = { x: 0, z: 0, heading: 0, speed: 0 };

  capture(state: VehicleMotion): void {
    this.previous = { x: state.x, z: state.z, heading: state.heading, speed: state.speed };
  }

  sample(state: VehicleMotion, fraction: number): VehicleMotion {
    const alpha = Math.max(0, Math.min(1, fraction));
    return {
      x: this.previous.x + (state.x - this.previous.x) * alpha,
      z: this.previous.z + (state.z - this.previous.z) * alpha,
      heading: this.previous.heading + (state.heading - this.previous.heading) * alpha,
      speed: this.previous.speed + (state.speed - this.previous.speed) * alpha,
    };
  }
}
