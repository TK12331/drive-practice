/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VehiclePresentation, PHYSICS_STEP } from '../src/vehicle-presentation.ts';

test('steady driving does not alternate stationary frames and doubled movement with uneven render intervals', () => {
  const presentation = new VehiclePresentation();
  const state = { x: 0, z: 0, heading: 0, speed: 1 };
  presentation.capture(state);
  let accumulator = 0;
  let previous = 0;
  for (let i = 0; i < 180; i++) {
    const delta = [16.5, 17, 16.3, 16.9][i % 4] / 1000;
    accumulator += delta;
    while (accumulator >= PHYSICS_STEP) {
      presentation.capture(state);
      state.x += PHYSICS_STEP;
      accumulator -= PHYSICS_STEP;
    }
    const shown = presentation.sample(state, accumulator / PHYSICS_STEP).x;
    if (i > 10) assert.ok(Math.abs((shown - previous) - delta) < .001, `1 m/s car jumps ${(shown - previous).toFixed(4)} m during a ${delta.toFixed(4)} s frame`);
    previous = shown;
  }
});

test('visual interpolation is independent from physics and interpolates heading continuously', () => {
  const presentation = new VehiclePresentation();
  presentation.capture({ x: 0, z: 2, heading: Math.PI - .03, speed: 1 });
  const current = { x: 1, z: 3, heading: Math.PI + .03, speed: 2 };
  const sample = presentation.sample(current, .5);
  assert.ok(Math.abs(sample.heading - Math.PI) < 1e-10);
  assert.equal(sample.x, .5);
  assert.equal(sample.speed, 1.5);
  assert.equal(current.x, 1, 'drawing must not overwrite the simulation state');
  presentation.capture(current);
  assert.deepEqual(presentation.sample(current, .2), current, 'resume / reset must not blend stale poses');
});
