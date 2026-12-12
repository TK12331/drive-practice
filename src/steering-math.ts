/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
/** Positive wheel angles turn clockwise (right); the game's road angle is left-positive. */
/** Selected training setup: 2.8 turns lock-to-lock, 1.4 turns from center. */
export const TOTAL_WHEEL_TURNS = 2.8;
export const MAX_WHEEL_DEGREES = Math.round(TOTAL_WHEEL_TURNS * 180);

export function clampWheel(degrees: number): number {
  return Math.max(-MAX_WHEEL_DEGREES, Math.min(MAX_WHEEL_DEGREES, degrees));
}

export function wrappedAngleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function wheelToRoadAngle(degrees: number, maxRoadRadians: number): number {
  return -clampWheel(degrees) / MAX_WHEEL_DEGREES * maxRoadRadians;
}

/** A captured virtual cursor starts on the rotating rim marker, without changing wheel position. */
export function snappedOrbitDelta(wheelDegrees: number, dx: number, dy: number, radius: number): number {
  if (![wheelDegrees, dx, dy, radius].every(Number.isFinite) || radius <= 0) return 0;
  const heading = (wheelDegrees - 90) * Math.PI / 180;
  const x = Math.cos(heading) * radius + dx;
  const y = Math.sin(heading) * radius + dy;
  if (Math.hypot(x, y) < radius * .25) return 0;
  const delta = wrappedAngleDelta(heading, Math.atan2(y, x));
  // Reject a single jump through the hub; normal rim motion is sampled in small arcs.
  return Math.abs(delta) > Math.PI / 2 ? 0 : delta * 180 / Math.PI;
}

export function wheelGauge(degrees: number): { first: number; second: number; direction: -1 | 0 | 1 } {
  const angle = clampWheel(degrees);
  const magnitude = Math.abs(angle);
  return {
    first: Math.min(magnitude, 360),
    second: Math.max(0, magnitude - 360),
    direction: angle === 0 ? 0 : angle > 0 ? 1 : -1,
  };
}

/** A new stroke anchors the hand without moving the existing steering position. */
export class OrbitStroke {
  private previous: number | null = null;

  reset(): void { this.previous = null; }

  move(x: number, y: number, deadZone = 24): number {
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.hypot(x, y) < deadZone) {
      this.reset();
      return 0;
    }
    const angle = Math.atan2(y, x);
    const delta = this.previous === null ? 0 : wrappedAngleDelta(this.previous, angle);
    this.previous = angle;
    // A sparse jump across the hub may have no sample inside the dead zone.
    return Math.abs(delta) > Math.PI / 2 + 1e-9 ? 0 : delta * 180 / Math.PI;
  }
}

/**
 * Experimental: a circle's tangent rotates by the same angle as its radius.
 * Works with relative pointer motion without assuming a fixed physical circle center.
 * Spatially averaged tangents and turn confirmation suppress straight-travel jitter.
 * Short initial travel anchors direction; a pause or sharp reversal starts a new stroke.
 * This is a gesture estimate, not raw touchpad contact tracking.
 */
export class RelativeCircleStroke {
  private heading: number | null = null;
  private dx = 0;
  private dy = 0;
  private travel = 0;
  private filteredX = 0;
  private filteredY = 0;
  private turnDirection = 0;
  private candidateDirection = 0;
  private candidateCount = 0;
  private lastTime: number | null = null;

  reset(): void {
    this.heading = null;
    this.dx = 0;
    this.dy = 0;
    this.travel = 0;
    this.filteredX = 0;
    this.filteredY = 0;
    this.turnDirection = 0;
    this.candidateDirection = 0;
    this.candidateCount = 0;
    this.lastTime = null;
  }

  move(dx: number, dy: number, time: number): number {
    if (![dx, dy, time].every(Number.isFinite)) return 0;
    const distance = Math.hypot(dx, dy);
    if (distance < .01) return 0;
    if (this.lastTime !== null && time - this.lastTime > 350) this.reset();
    this.lastTime = time;
    this.dx += dx;
    this.dy += dy;
    this.travel += distance;
    // Build a direction from a stretch of travel instead of individual pixel tangents.
    if (this.travel < (this.heading === null ? 18 : 6)) return 0;
    const magnitude = Math.hypot(this.dx, this.dy);
    if (magnitude < 3) { this.dx = this.dy = this.travel = 0; return 0; }
    const heading = Math.atan2(this.dy, this.dx);
    const travel = this.travel;
    this.dx = 0;
    this.dy = 0;
    this.travel = 0;
    if (this.heading === null || Math.abs(wrappedAngleDelta(Math.atan2(this.filteredY, this.filteredX), heading)) > Math.PI / 2) {
      this.heading = heading;
      this.filteredX = Math.cos(heading);
      this.filteredY = Math.sin(heading);
      this.turnDirection = this.candidateDirection = this.candidateCount = 0;
      return 0;
    }
    // Spatial low-pass: the same path has the same response at any event rate or speed.
    const blend = 1 - Math.exp(-travel / 6);
    this.filteredX += (Math.cos(heading) - this.filteredX) * blend;
    this.filteredY += (Math.sin(heading) - this.filteredY) * blend;
    const filtered = Math.atan2(this.filteredY, this.filteredX);
    const delta = wrappedAngleDelta(this.heading, filtered);
    const direction = Math.sign(delta);
    const threshold = direction === this.turnDirection ? 2 : 8;
    if (Math.abs(delta) * 180 / Math.PI < threshold) {
      this.candidateDirection = this.candidateCount = 0;
      return 0;
    }
    if (direction !== this.turnDirection) {
      this.candidateCount = this.candidateDirection === direction ? this.candidateCount + 1 : 1;
      this.candidateDirection = direction;
      if (this.candidateCount < 2) return 0;
    }
    this.turnDirection = direction;
    this.candidateDirection = this.candidateCount = 0;
    this.heading = filtered;
    return delta * 180 / Math.PI;
  }
}
