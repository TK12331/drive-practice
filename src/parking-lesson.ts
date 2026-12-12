/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { advanceVehicle, type VehiclePose } from "./vehicle-kinematics.ts";
import { CARS, createTrainingScene, type SceneId, type SpaceCondition } from "./data.ts";

export interface LessonPoint extends VehiclePose { steer: number; gear: 1 | -1 }
export interface LessonSegment { points: LessonPoint[]; duration: number }
export type ParallelVariant = "standard" | "claim";
export interface ParkingLesson { segments: LessonSegment[]; start: LessonPoint; variant?: ParallelVariant }

// Three.js +X is the vehicle's left; the plan view must not mirror that side.
export const LESSON_MAP_X_SCALE = -1;
/** Reference rate for both diagram and 3D playback. */
export const LESSON_PLAYBACK_SPEED = 2;
export type PlaybackMode = "route" | "step" | "repeat";
export interface LessonCursor {
  step: number;
  progress: number;
  playing: boolean;
  pauseFor: number;
  rate: number;
  mode: PlaybackMode;
}

export function lessonCursor(step = 0): LessonCursor {
  return { step, progress: 0, playing: false, pauseFor: 0, rate: 1, mode: "route" };
}

export function togglePlayback(cursor: LessonCursor, lesson: ParkingLesson) {
  if (!cursor.playing && cursor.progress >= 1) {
    if (cursor.mode === "route") cursor.step = (cursor.step + 1) % lesson.segments.length;
    cursor.progress = cursor.pauseFor = 0;
  }
  cursor.playing = !cursor.playing;
}

/** Hold the exact end pose so the driver can inspect it before changing lock or gear. */
export function advancePlayback(cursor: LessonCursor, lesson: ParkingLesson, dt: number) {
  if (!cursor.playing) return;
  if (cursor.progress >= 1) {
    cursor.pauseFor = Math.max(0, cursor.pauseFor - dt);
    if (cursor.pauseFor > 0) return;
    if (cursor.mode === "route" && cursor.step < lesson.segments.length - 1) cursor.step++;
    else if (cursor.mode !== "repeat") { cursor.playing = false; return; }
    cursor.progress = 0;
    return;
  }
  cursor.progress = Math.min(1, cursor.progress + dt * LESSON_PLAYBACK_SPEED * cursor.rate / lesson.segments[cursor.step].duration);
  if (cursor.progress < 1) return;
  if (cursor.mode === "step" || (cursor.mode === "route" && cursor.step === lesson.segments.length - 1)) {
    cursor.playing = false;
  } else cursor.pauseFor = .85;
}

/** Measurements for the right-side perpendicular example. */
export function reverseBayReferences(lesson: ParkingLesson, car: { width: number; length: number }, zone: { x: number; z: number; width: number; length: number }) {
  const turn = lesson.segments[0].points[lesson.segments[0].points.length - 1];
  const bayEntrance = zone.z - zone.length / 2;
  const farSide = zone.x + zone.width / 2;
  const carSide = turn.z + car.width / 2;
  const carRear = turn.x - car.length / 2;
  return { turn, bayEntrance, farSide, carSide, carRear,
    lateralGap: bayEntrance - carSide, passedDistance: carRear - farSide };
}

/** A reproducible example for the sedan in the normal reverse-bay scene. */
function rightBayLesson(wheelbase: number, zone: { x: number; z: number }): ParkingLesson {
  const steer = -33 * Math.PI / 180;
  const radius = wheelbase / Math.tan(-steer);
  const turnX = zone.x + wheelbase / 2 + radius;
  const turnZ = 0;
  const start: LessonPoint = { x: turnX - 3.6, z: turnZ, heading: Math.PI / 2, steer: 0, gear: 1 };
  let pose: VehiclePose = start;
  const segments: LessonSegment[] = [];
  for (const [distance, angle, duration] of [[3.6, 0, 5], [-Math.PI / 2 * radius, steer, 14], [-(zone.z - (turnZ + radius - wheelbase / 2)), 0, 5]] as const) {
    const points: LessonPoint[] = [{ ...pose, steer: angle, gear: distance > 0 ? 1 : -1 }];
    const count = Math.ceil(Math.abs(distance) / .05);
    for (let i = 0; i < count; i++) {
      pose = advanceVehicle(pose, distance / count, angle, wheelbase);
      points.push({ ...pose, steer: angle, gear: distance > 0 ? 1 : -1 });
    }
    segments.push({ points, duration });
  }
  return { start, segments };
}

function mirrorLesson(lesson: ParkingLesson): ParkingLesson {
  const mirror = (p: LessonPoint): LessonPoint => ({ ...p, x: -p.x, heading: -p.heading, steer: -p.steer });
  return { start: mirror(lesson.start), segments: lesson.segments.map(segment => ({ ...segment, points: segment.points.map(mirror) })) };
}

/** A reproducible right-side example for the normal perpendicular scene. */
export function reverseBayLesson(wheelbase: number, zone: { x: number; z: number }): ParkingLesson {
  return rightBayLesson(wheelbase, zone);
}

/** Collision-checked reference maneuvers for each scene and space condition. */
export function sceneLesson(scene: SceneId, space: SpaceCondition = "normal", variant: ParallelVariant = "standard"): ParkingLesson {
  const car = CARS[0], level = createTrainingScene(scene, space), wheelbase = car.wheelbase;
  if ((scene === "training" || scene === "garage") && space !== "restricted") return reverseBayLesson(wheelbase, level.zone);
  const max = car.maxSteer * Math.PI / 180, radius = wheelbase / Math.tan(max);
  let start: LessonPoint, maneuvers: readonly (readonly [number, number, number])[];
  if (space === "restricted" && scene === "training") {
    // Work backwards from an aligned parked pose; reversing each arc produces a
    // continuous, reproducible route for the actual constrained geometry.
    let pose: VehiclePose = { x: level.zone.x, z: level.zone.z, heading: Math.PI };
    const outbound: readonly (readonly [number, number])[] = [[2.8, 0], [radius * Math.PI / 2, -max]];
    for (const [distance, steer] of outbound) pose = advanceVehicle(pose, distance, steer, wheelbase);
    // The short lead-in gives beginners a straight approach before the first turn.
    const approach = .5;
    const before = advanceVehicle(pose, -approach, 0, wheelbase);
    start = { ...before, steer: 0, gear: 1 };
    maneuvers = [[approach, 0, 3], ...outbound.slice().reverse().map(([distance, steer]) => [-distance, steer, Math.max(3, Math.abs(distance) * 2)] as const)];
  } else if (scene === "parallel") {
    const limited = space === "restricted";
    // The initial rear axle is approximately aligned with the front car's rear.
    // Separate examples use the actual bay and car footprints, not a fixed angle.
    const turn: VehiclePose = variant === "claim" && space === "normal"
      ? { x: -4.248665614159342, z: 1.9094622781654573, heading: Math.PI / 2 }
      : limited
      ? { x: 3.96541039, z: 1.73657698, heading: Math.PI / 2 }
      : { x: 5.45544409, z: 1.95, heading: Math.PI / 2 };
    const approach = 1;
    start = { ...advanceVehicle(turn, -approach, 0, wheelbase), steer: 0, gear: 1 };
    // Forward right/left arcs establish the entry angle, followed by straight
    // reverse and left-lock reverse. Sampled with 0.08 m body clearance.
    maneuvers = variant === "claim" && space === "normal"
      ? [[approach, 0, 4], [2.721874389797449, -max, 6], [6.6409253070596606, max, 11], [-1.3859290813095866, 0, 4], [-3.9190509172622114, max, 7]]
      : limited
      ? [[approach, 0, 4], [-3.29155846, -max, 6], [-1.32095348, max, 4], [.37764938, -max, 3], [-.47624773, max, 3], [.44494214, -max, 3], [-.65172584, max, 3]]
      : [[approach, 0, 4], [-3.67673939, -max, 6], [-2.63306106, max, 5], [.55861091, -max, 3], [-.46878737, max, 3]];
  } else {
    const angle = .44, r = wheelbase / Math.tan(angle), heading = Math.PI * 1.25, offset = -.3;
    const target = { x: level.zone.x + Math.sin(heading) * offset, z: level.zone.z + Math.cos(heading) * offset, heading };
    const turn = advanceVehicle(target, r * Math.PI * .75, -angle, wheelbase);
    const pose = advanceVehicle(turn, -2, 0, wheelbase);
    start = { ...pose, steer: 0, gear: 1 };
    maneuvers = [[2, 0, 4], [-r * Math.PI * .75, -angle, 16], [0, 0, 1]];
  }
  let pose: VehiclePose = start;
  const segments = maneuvers.map(([distance, steer, duration]) => {
    const gear: 1 | -1 = distance > 0 ? 1 : -1;
    const points: LessonPoint[] = [{ ...pose, steer, gear }];
    const n = Math.max(1, Math.ceil(Math.abs(distance) / .05));
    for (let i = 0; i < n; i++) { pose = advanceVehicle(pose, distance / n, steer, wheelbase); points.push({ ...pose, steer, gear }); }
    return { points, duration };
  });
  if (scene === "parallel" && space === "restricted") {
    // The final reverse aligns the car near its rear limit. Straighten and
    // move forward to balance the actual front/rear clearance before finishing.
    const distance = (level.zone.x - pose.x) / Math.sin(pose.heading);
    const points: LessonPoint[] = [{ ...pose, steer: 0, gear: 1 }];
    const count = Math.max(1, Math.ceil(distance / .05));
    for (let i = 0; i < count; i++) {
      pose = advanceVehicle(pose, distance / count, 0, wheelbase);
      points.push({ ...pose, steer: 0, gear: 1 });
    }
    segments.push({ points, duration: 3 });
  }
  return scene === "parallel" || scene === "training" ? { start, segments, variant: scene === "parallel" && space === "normal" ? variant : "standard" } : mirrorLesson({ start, segments });
}

export function sampleLesson(segment: LessonSegment, progress: number): LessonPoint {
  const position = Math.max(0, Math.min(1, progress)) * (segment.points.length - 1);
  const index = Math.floor(position), fraction = position - index;
  const a = segment.points[index], b = segment.points[Math.min(index + 1, segment.points.length - 1)];
  return { x: a.x + (b.x - a.x) * fraction, z: a.z + (b.z - a.z) * fraction,
    heading: a.heading + (b.heading - a.heading) * fraction, steer: a.steer, gear: a.gear };
}

export function lessonDistance(segment: LessonSegment, pose: VehiclePose): number {
  return Math.min(...segment.points.map(point => Math.hypot(point.x - pose.x, point.z - pose.z)));
}

/** A short correction can start inside the bay. Require actual travel to its own target. */
export function drillCue(segment: LessonSegment, pose: VehiclePose, speed: number) {
  const start = segment.points[0], end = segment.points.at(-1)!;
  const travel = Math.hypot(start.x - end.x, start.z - end.z);
  const remaining = Math.hypot(pose.x - end.x, pose.z - end.z);
  const angle = Math.abs(Math.atan2(Math.sin(pose.heading - end.heading), Math.cos(pose.heading - end.heading)));
  if (remaining <= Math.min(.28, travel * .28)) {
    if (angle > .12) return "angle";
    return Math.abs(speed) < .05 ? "complete" : "stop";
  }
  if (speed * start.gear < -.08) return "direction";
  if (remaining < Math.min(.85, travel * .55) && Math.abs(speed) > .05) return "slow";
  return "drive";
}

/** Advance only when position and heading match the demonstrated maneuver. */
export function nextLessonStep(lesson: ParkingLesson, step: number, pose: VehiclePose, speed: number, parked: boolean): number {
  const last = lesson.segments[lesson.segments.length - 1];
  const finish = last.points[last.points.length - 1];
  const forwardCorrection = last.points[0].gear > 0 && lesson.segments.length > 1 && lesson.segments[lesson.segments.length - 2].points[0].gear < 0;
  const finalTravel = Math.hypot(finish.x - last.points[0].x, finish.z - last.points[0].z);
  const finishTolerance = Math.min(.12, Math.max(.04, finalTravel * .2));
  const futureGearChange = lesson.segments.slice(step + 1).some((segment, i) => segment.points[0].gear !== lesson.segments[step + i].points[0].gear);
  if (parked && !futureGearChange && (!forwardCorrection || (step === lesson.segments.length - 1 && Math.hypot(pose.x - finish.x, pose.z - finish.z) < finishTolerance))) return lesson.segments.length;
  if (step >= lesson.segments.length - 1) return step;
  const points = lesson.segments[step].points, target = points[points.length - 1];
  const distance = Math.hypot(pose.x - target.x, pose.z - target.z);
  const angle = Math.abs(Math.atan2(Math.sin(pose.heading - target.heading), Math.cos(pose.heading - target.heading)));
  const gearChange = points[0].gear !== lesson.segments[step + 1].points[0].gear;
  const steeringReversal = points[0].steer * lesson.segments[step + 1].points[0].steer < -1e-8;
  const segmentLength = points.slice(1).reduce((sum, point, i) => sum + Math.hypot(point.x - points[i].x, point.z - points[i].z), 0);
  const tolerance = gearChange ? Math.min(.25, Math.max(.06, segmentLength * .3)) : .25;
  return distance < tolerance && angle < .12 && (!(gearChange || steeringReversal) || Math.abs(speed) < .35) ? step + 1 : step;
}
