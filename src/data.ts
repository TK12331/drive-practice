/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import type { CarClassId } from "./i18n";

export type CarId = "sedan" | "suv";
export interface CarConfig {
  id: CarId; name: string; classKey: CarClassId; color: number;
  length: number; width: number; height: number; wheelbase: number;
  maxSpeed: number; maxReverse: number; acceleration: number; brake: number;
  /** Equivalent bicycle-model angle; individual front wheels use Ackermann geometry. */
  maxSteer: number;
}

// Representative training configurations, not calibrated to a branded production car.
export const CARS: CarConfig[] = [
  { id: "sedan", name: "Sedan", classKey: "sedan", color: 0x3374af,
    length: 4.65, width: 1.8, height: 1.45, wheelbase: 2.7,
    maxSpeed: 7, maxReverse: 3, acceleration: 3.4, brake: 7.7, maxSteer: 33 },
];

export type ObstacleKind = "car" | "wall" | "pillar" | "planter" | "barrier" | "curb";
export interface ObstacleConfig {
  x: number; z: number; width: number; length: number; height?: number;
  rotation?: number; kind: ObstacleKind; color?: number;
}
export interface ParkingZone { x: number; z: number; width: number; length: number; rotation: number }
export type SceneId = "training" | "parallel" | "angled" | "garage";
export type SpaceCondition = "normal" | "narrow" | "restricted";
export interface LevelConfig {
  id: SceneId;
  space: SpaceCondition;
  spawn: { x: number; z: number; heading: number };
  zone: ParkingZone;
  bays: ParkingZone[];
  obstacles: ObstacleConfig[];
  aisleWidth: number;
  worldSize: number;
  garage?: boolean;
  night?: boolean;
  rain?: boolean;
}

const COLORS = [0x637d9e, 0xf2f1ec, 0xb94730, 0x394355, 0xc7b7a2, 0x45635b];

/** Markings, occupied bays, curbs and training constraints share a single layout. */
export function createTrainingScene(id: SceneId, space: SpaceCondition = "normal"): LevelConfig {
  const roadside = id === "parallel";
  const angled = id === "angled";
  const width = roadside ? (space === "narrow" ? 2.25 : 2.5) : space === "narrow" ? 2.35 : 2.7;
  const length = roadside ? (space === "normal" ? 6.8 : space === "narrow" ? 6 : 5.55) : 5.5;
  const aisleWidth = space === "restricted" ? (roadside ? 5.4 : 4.8) : roadside ? 7 : 7.2;
  const rotation = roadside ? Math.PI / 2 : angled ? Math.PI / 4 : Math.PI;
  const depth = roadside ? width : angled ? (length + width) / Math.SQRT2 : length;
  const rowZ = aisleWidth / 2 + depth / 2;
  const pitch = roadside ? length : angled ? width * Math.SQRT2 + .08 : width + (id === "garage" ? .5 : 0);
  const bays: ParkingZone[] = [];
  const obstacles: ObstacleConfig[] = [];
  const zone: ParkingZone = { x: 0, z: rowZ, width, length, rotation };
  const count = roadside ? 2 : 4;
  for (const row of roadside ? [1] : [1, -1]) {
    for (let i = -count; i <= count; i++) {
      const bay = { x: i * pitch, z: row * rowZ, width, length,
        rotation: row === 1 ? rotation : rotation + Math.PI };
      bays.push(bay);
      if (row === 1 && i === 0) continue;
      // Leave a second empty bay in normal lots; constrained lots fill the opposite row.
      if (!roadside && row === -1 && i === 0 && space !== "restricted") continue;
      // The adjacent cars in the short roadside example park close to the
      // target boundaries, so the bumper-to-bumper gap is actually restricted.
      const towardTarget = roadside && space === "restricted" && Math.abs(i) === 1 ? Math.sign(i) * ((length - CARS[0].length) / 2 - .05) : 0;
      obstacles.push({ kind: "car", x: bay.x - towardTarget, z: bay.z, rotation: bay.rotation,
        width: 1.8, length: 4.65, height: 1.45, color: COLORS[(i + count + (row === 1 ? 0 : 3)) % COLORS.length] });
    }
  }
  const rowSpan = (2 * count + 1) * pitch + (angled ? length / Math.SQRT2 : 0);
  const curbZ = rowZ + depth / 2 + .22;
  for (const sign of [-1, 1]) {
    const z = sign === -1 && roadside ? -aisleWidth / 2 - .22 : sign * curbZ;
    obstacles.push({ kind: "curb", x: 0, z, width: roadside ? 44 : rowSpan + 1,
      length: .28, height: .16 });
  }
  if (id === "garage") {
    for (const row of [-1, 1]) for (const i of [-3, 0, 3]) {
      obstacles.push({ kind: "pillar", x: (i + .5) * pitch, z: row * (rowZ + length / 2 - .25),
        width: .42, length: .42, height: 3.4 });
    }
    obstacles.push({ kind: "wall", x: 0, z: curbZ + .6, width: rowSpan + 2, length: .25, height: 3.5 });
  }
  return { id, space, zone, bays, obstacles, aisleWidth, worldSize: 48, garage: id === "garage",
    spawn: roadside ? { x: length, z: aisleWidth / 2 - 1.6, heading: Math.PI / 2 }
      : { x: -7, z: aisleWidth / 2 - 1.65, heading: Math.PI / 2 } };
}

export const LEVELS = (["training", "parallel"] as const).map(id => createTrainingScene(id));
