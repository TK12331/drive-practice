/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rearObstacleDistance as distance, rearAlertLevel } from '../src/parking-sensors.ts';
import { CARS, LEVELS } from '../src/data.ts';

test('rear alert starts at 1.5 m and holds small threshold fluctuations without flickering', () => {
  assert.equal(rearAlertLevel(1.51, 'hidden'), 'hidden');
  assert.equal(rearAlertLevel(1.5, 'hidden'), 'clear');
  assert.equal(rearAlertLevel(1.54, 'clear'), 'clear');
  assert.equal(rearAlertLevel(1.59, 'clear'), 'hidden');
  assert.equal(rearAlertLevel(.79, 'clear'), 'warning');
  assert.equal(rearAlertLevel(.82, 'warning'), 'warning');
  assert.equal(rearAlertLevel(.86, 'warning'), 'clear');
  assert.equal(rearAlertLevel(.39, 'warning'), 'danger');
  assert.equal(rearAlertLevel(.43, 'danger'), 'danger');
  assert.equal(rearAlertLevel(.46, 'danger'), 'warning');
  assert.equal(rearAlertLevel(Infinity, 'danger'), 'hidden');
});

test('a long wall several metres beside the car does not report STOP', () => {
  const actual = distance({ x: 0, z: 0, heading: 0 }, { width: 1.74, length: 4 },
    [{ x: 4, z: 0, width: .3, length: 30, rotation: 0 }], 40);
  assert.ok(actual > 2, `wall clearance must exceed 2 m, received ${actual} m (STOP)`);
});

test('rear bumper reads actual clearance and ignores a wall ahead', () => {
  const pose = { x: 0, z: 0, heading: 0 }, car = { width: 1.74, length: 4 };
  assert.equal(distance(pose, car, [{ x: 0, z: 3, width: 20, length: .2 }], 40), Infinity);
  assert.ok(Math.abs(distance(pose, car, [{ x: 0, z: -3, width: 20, length: .2 }], 40) - .9) < 1e-8);
  assert.equal(distance(pose, car, [], 40), Infinity);
});

test('rotating car and wall together preserves distance, including world bounds', () => {
  const car = { width: 1.74, length: 4 };
  const actual = distance({ x: 0, z: 0, heading: Math.PI / 2 }, car,
    [{ x: -3, z: 0, width: 20, length: .2, rotation: Math.PI / 2 }], 40);
  assert.ok(Math.abs(actual - .9) < 1e-8);
  assert.ok(Math.abs(distance({ x: 0, z: -17.5, heading: 0 }, car, [], 40) - .5) < 1e-8);
});

test('every existing level spawn is free of false STOP alerts for all three cars', () => {
  for (const level of LEVELS) {
    for (const car of CARS) {
      assert.ok(distance(level.spawn, car, level.obstacles, level.worldSize) > .85, `${level.id}/${car.id}`);
    }
  }
});
