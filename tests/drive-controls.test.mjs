/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepDrive } from '../src/drive-controls.ts';

const car = { acceleration: 3, brake: 6, maxSpeed: 12, maxReverse: 4 };
const input = (forward = false, reverse = false, handbrake = false) => ({ forward, reverse, handbrake });
const step = (speed, gear, controls, mode = 'direct') => stepDrive(speed, gear, controls, car, false, 1 / 60, mode);

for (const direction of [1, -1]) {
  test(`opposite input stops ${direction > 0 ? 'forward' : 'reverse'} travel before changing gear`, () => {
    const controls = input(direction < 0, direction > 0);
    let state = { speed: direction * 2, gear: direction };
    for (let i = 0; i < 120; i++) {
      const next = step(state.speed, state.gear, controls);
      if (state.speed * direction > 0) {
        assert.ok(next.speed * direction >= 0, 'braking must not cross zero');
        assert.equal(next.gear, direction, 'gear stays engaged until stopped');
        assert.equal(next.braking, true);
      }
      state = next;
    }
    assert.equal(state.gear, -direction);
    assert.ok(state.speed * direction < 0);
    assert.equal(state.braking, false, 'accelerating in reverse must not light brake lamps');
  });
}

test('space overrides acceleration and holds the car stopped in both modes', () => {
  for (const mode of ['direct', 'pedals']) {
    for (const direction of [1, -1]) {
      let state = { speed: direction * 2, gear: direction };
      for (let i = 0; i < 120; i++) state = step(state.speed, state.gear, input(true, false, true), mode);
      assert.equal(Math.abs(state.speed), 0);
      assert.equal(state.gear, direction);
      assert.equal(state.braking, true);
    }
  }
});

test('simultaneous forward and reverse brakes without selecting a direction', () => {
  const stopped = step(0, -1, input(true, true));
  assert.equal(Math.abs(stopped.speed), 0);
  assert.equal(stopped.gear, -1);
  assert.ok(step(2, 1, input(true, true)).speed < 2);
});

test('releasing controls brakes without changing gear and respects speed limits', () => {
  assert.ok(step(-2, -1, input()).speed > -2);
  assert.equal(step(-2, -1, input()).gear, -1);
  for (const direction of [1, -1]) {
    let state = { speed: 0, gear: direction };
    for (let i = 0; i < 2000; i++) state = step(state.speed, state.gear, input(direction > 0, direction < 0));
    assert.equal(state.speed, direction === 1 ? car.maxSpeed : -car.maxReverse);
  }
});

test('releasing keys auto-brakes forward and reverse, with Space stronger than automatic braking', () => {
  for (const mode of ['direct', 'pedals']) {
    for (const direction of [1, -1]) {
      const auto = step(direction * 4, direction, input(), mode);
      const emergency = step(direction * 4, direction, input(false, false, true), mode);
      assert.ok(Math.abs(auto.speed) < 3.95, 'release must brake substantially faster than old rolling drag');
      assert.ok(Math.abs(emergency.speed) < Math.abs(auto.speed));
      assert.equal(auto.braking, true);
      let state = auto;
      for (let i = 0; i < 65; i++) state = step(state.speed, state.gear, input(), mode);
      assert.equal(Math.abs(state.speed), 0, '4 m/s stops within 1.1 seconds for the test car');
      assert.equal(state.gear, direction);
      assert.equal(step(0, direction, input(), mode).braking, false, 'brake lamps turn off once stopped');
    }
  }
});

test('separate pedals accelerate in selected gear and brake without automatic reversal', () => {
  assert.ok(step(0, -1, input(true), 'pedals').speed < 0);
  let state = { speed: 2, gear: 1 };
  for (let i = 0; i < 120; i++) state = step(state.speed, state.gear, input(false, true), 'pedals');
  assert.equal(Math.abs(state.speed), 0);
  assert.equal(state.gear, 1);
});
