/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARS, LEVELS, createTrainingScene } from '../src/data.ts';
import { footprintsOverlap, rectangleCorners } from '../src/spatial.ts';

test('restricted parallel space has a genuinely short gap between neighboring bumpers', () => {
  const level = createTrainingScene('parallel', 'restricted'), car = CARS[0];
  const parked = level.obstacles.filter(o => o.kind === 'car' && o.z === level.zone.z);
  const front = parked.filter(o => o.x > level.zone.x).sort((a, b) => a.x - b.x)[0];
  const rear = parked.filter(o => o.x < level.zone.x).sort((a, b) => b.x - a.x)[0];
  const gap = (front.x - front.length / 2) - (rear.x + rear.length / 2);
  assert.ok(gap >= car.length + .12, 'the car fits with clearance');
  assert.ok(gap <= car.length * 1.25, `gap should not exceed 1.25 car lengths (got ${gap / car.length})`);
});

test('every scene/space combination has an empty target, clear spawn and non-overlapping bays', () => {
  for (const base of LEVELS) for (const space of ['normal', 'narrow', 'restricted']) {
    const level = createTrainingScene(base.id, space);
    const tag = `${base.id}/${space}`;
    assert.equal(level.bays.filter(b => b.x === level.zone.x && b.z === level.zone.z).length, 1);
    for (const obstacle of level.obstacles) {
      assert.ok(!footprintsOverlap(level.zone, obstacle), `${tag}: target intersects ${obstacle.kind}`);
      for (const car of CARS) assert.ok(!footprintsOverlap({ ...level.spawn, rotation: level.spawn.heading, width: car.width, length: car.length }, obstacle), `${tag}/${car.id}: blocked spawn`);
    }
    for (let a = 0; a < level.bays.length; a++) for (let b = a + 1; b < level.bays.length; b++)
      assert.ok(!footprintsOverlap(level.bays[a], level.bays[b]), `${tag}: overlapping bay outlines`);
    for (const obstacle of level.obstacles.filter(o => o.kind === 'car')) {
      const bay = level.bays.reduce((best, b) => Math.hypot(b.x - obstacle.x, b.z - obstacle.z) < Math.hypot(best.x - obstacle.x, best.z - obstacle.z) ? b : best);
      assert.ok(bay, `${tag}: parked car must belong to an actual marked bay`);
      for (const corner of rectangleCorners(obstacle.x, obstacle.z, obstacle.rotation, obstacle.width, obstacle.length)) {
        const dx = corner.x - bay.x, dz = corner.z - bay.z, c = Math.cos(bay.rotation), s = Math.sin(bay.rotation);
        assert.ok(Math.abs(dx * c - dz * s) <= bay.width / 2 + 1e-8);
        assert.ok(Math.abs(dx * s + dz * c) <= bay.length / 2 + 1e-8);
      }
    }
  }
});

test('space conditions tighten measurable geometry rather than changing vehicle control', () => {
  for (const base of LEVELS) {
    const normal = createTrainingScene(base.id), narrow = createTrainingScene(base.id, 'narrow'), tight = createTrainingScene(base.id, 'restricted');
    assert.ok(narrow.zone.width < normal.zone.width || narrow.zone.length < normal.zone.length);
    assert.ok(tight.aisleWidth < normal.aisleWidth);
    if (base.id === 'parallel') assert.ok(tight.zone.length < normal.zone.length);
    else assert.ok(tight.obstacles.filter(o => o.kind === 'car').length > normal.obstacles.filter(o => o.kind === 'car').length);
  }
  assert.deepEqual(CARS.map(car => car.id), ['sedan']);
  assert.deepEqual(LEVELS.map(level => level.id), ['training', 'parallel']);
});
