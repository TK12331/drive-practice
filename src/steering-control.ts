/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
/** Input ownership is separate from the selected mouse steering mode. */
export class SteeringAuthority {
  private held = false;
  private returning = false;

  get usesKeys(): boolean { return this.held || this.returning; }

  setHeld(held: boolean): void {
    this.held = held;
    if (held) this.returning = true;
  }

  pointerMotion(): boolean {
    if (this.held) return false;
    this.returning = false;
    return true;
  }

  settle(roadAngle: number): void { if (roadAngle === 0) this.returning = false; }
  reset(): void { this.held = this.returning = false; }
}

export function directionalSteerAngle(current: number, direction: number, maximum: number, dt: number): number {
  if (direction === 0) return 0;
  const target = Math.max(-1, Math.min(1, direction)) * maximum;
  const step = 1.8 * dt;
  // A quick reversal may arrive between physics steps without a neutral sample.
  // Treat it like release-and-press so the new turn starts at the center.
  const start = current * target < 0 ? 0 : current;
  return start + Math.max(-step, Math.min(step, target - start));
}

/** Remap the travel outside the stick's dead zone to the full steering range. */
export function stickSteering(axis: number): number {
  const dead = .18;
  if (!Number.isFinite(axis) || Math.abs(axis) <= dead) return 0;
  return -Math.sign(axis) * Math.min(1, (Math.abs(axis) - dead) / (1 - dead));
}
