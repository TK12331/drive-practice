/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { CARS, LEVELS, createTrainingScene, type CarId, type SceneId, type SpaceCondition } from "./data.ts";
import { footprintsOverlap, rectangleCorners } from "./spatial.ts";

export const CHECKPOINT_KEY = "drive-practice-checkpoint";
interface Pose { x: number; z: number; heading: number; steer: number; gear: 1 | -1 }
export interface PracticeCheckpoint {
  version: 1;
  car: CarId;
  scene: SceneId;
  space: SpaceCondition;
  pose: Pose;
}

export function createCheckpoint(context: { car: CarId; scene: SceneId; space: SpaceCondition }, pose: Pose): PracticeCheckpoint {
  return { version: 1, ...context, pose: { x: pose.x, z: pose.z, heading: pose.heading, steer: pose.steer, gear: pose.gear } };
}

/** Restoring a practice position always starts stationary with no held inputs. */
export function checkpointState(checkpoint: PracticeCheckpoint) {
  return { ...checkpoint.pose, speed: 0, hold: 0, parked: false };
}

/** A saved pose can become occupied when the scene layout changes. */
export function checkpointIsClear(checkpoint: PracticeCheckpoint): boolean {
  const car = CARS.find(item => item.id === checkpoint.car);
  if (!car) return false;
  const level = createTrainingScene(checkpoint.scene, checkpoint.space);
  const pose = checkpoint.pose, half = level.worldSize / 2 - .65;
  if (rectangleCorners(pose.x, pose.z, pose.heading, car.width, car.length)
    .some(corner => Math.abs(corner.x) > half || Math.abs(corner.z) > half)) return false;
  return !level.obstacles.some(obstacle => footprintsOverlap({ ...pose, rotation: pose.heading, width: car.width, length: car.length }, obstacle));
}

export function parseCheckpoint(raw: string | null): PracticeCheckpoint | null {
  try {
    const value = JSON.parse(raw || "null");
    if (!value || value.version !== 1) return null;
    const car = CARS.find(car => car.id === value.car);
    const level = LEVELS.find(level => level.id === value.scene);
    if (!car || !level || !["normal", "restricted"].includes(value.space)) return null;
    const pose = value.pose;
    if (!pose || ![pose.x, pose.z, pose.heading, pose.steer].every(Number.isFinite)
      || ![1, -1].includes(pose.gear) || Math.abs(pose.x) > level.worldSize / 2
      || Math.abs(pose.z) > level.worldSize / 2 || Math.abs(pose.heading) > 1e6
      || Math.abs(pose.steer) > car.maxSteer * Math.PI / 180 + 1e-8) return null;
    return createCheckpoint({ car: car.id, scene: level.id, space: value.space }, pose);
  } catch { return null; }
}
