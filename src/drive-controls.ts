/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
export interface DriveInput {
  forward: boolean;
  reverse: boolean;
  handbrake: boolean;
}

export type DriveMode = "direct" | "pedals";
export const RELEASE_BRAKE_FACTOR = .65;

interface DriveCar {
  acceleration: number;
  brake: number;
  maxSpeed: number;
  maxReverse: number;
}

/** Opposite input brakes to zero before engaging the requested direction. */
export function stepDrive(speed: number, gear: 1 | -1, input: DriveInput, car: DriveCar, rain: boolean, dt: number, mode: DriveMode = "direct") {
  if (mode === "pedals") {
    const autoBrake = !input.forward && !input.reverse && speed !== 0;
    const braking = input.reverse || input.handbrake || autoBrake;
    if (input.forward && !braking) {
      const max = gear === 1 ? car.maxSpeed : car.maxReverse;
      speed += gear * car.acceleration * (1 - Math.min(1, Math.abs(speed) / max) * .62) * (rain ? .86 : 1) * dt;
      speed = gear === 1 ? Math.min(speed, max) : Math.max(speed, -max);
    }
    if (braking) speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - car.brake * (input.handbrake ? 1.35 : autoBrake ? RELEASE_BRAKE_FACTOR : 1) * dt);
    return { speed, gear, braking };
  }
  const direction = Number(input.forward) - Number(input.reverse);
  const autoBrake = !input.forward && !input.reverse && speed !== 0;
  const braking = input.handbrake || (input.forward && input.reverse) || direction * speed < 0 || autoBrake;
  if (braking) {
    const strength = car.brake * (input.handbrake ? 1.35 : autoBrake ? RELEASE_BRAKE_FACTOR : 1) * dt;
    speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - strength);
  } else if (direction !== 0) {
    gear = direction as 1 | -1;
    const max = gear === 1 ? car.maxSpeed : car.maxReverse;
    const normalized = Math.min(1, Math.abs(speed) / max);
    speed += gear * car.acceleration * (1 - normalized * .62) * (rain ? .86 : 1) * dt;
    speed = gear * Math.min(Math.abs(speed), max);
  }
  return { speed, gear, braking };
}
