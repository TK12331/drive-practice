/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SteeringAuthority, directionalSteerAngle, stickSteering } from '../src/steering-control.ts';

test('stick input uses continuous travel outside its dead zone', () => {
  for (const x of [NaN, 0, .18, -.17]) assert.equal(stickSteering(x), 0);
  assert.ok(Math.abs(stickSteering(.59) + .5) < 1e-9);
  assert.ok(stickSteering(-.24) > 0 && stickSteering(-.24) < .1);
  assert.equal(stickSteering(1), -1);
  assert.equal(stickSteering(-1), 1);
});

test('directional controls take over a held mouse wheel and return exactly to center on release', () => {
  const authority = new SteeringAuthority();
  let angle = -.4;
  authority.setHeld(true);
  assert.equal(authority.pointerMotion(), false, 'held directional input has priority over pointer noise');
  for (let i = 0; i < 40; i++) angle = directionalSteerAngle(angle, 1, .6, 1 / 60);
  assert.equal(angle, .6);
  authority.setHeld(false);
  assert.equal(authority.usesKeys, true, 'release is consumed by the next physics step');
  angle = directionalSteerAngle(angle, 0, .6, 1 / 60);
  authority.settle(angle);
  assert.equal(angle, 0);
  assert.equal(authority.usesKeys, false);
});

test('fresh pointer movement can take over after a directional key is released', () => {
  const authority = new SteeringAuthority();
  authority.setHeld(true);
  authority.setHeld(false);
  assert.equal(authority.pointerMotion(), true);
  assert.equal(authority.usesKeys, false);
});

test('pressing a direction uses the original 1.8 rad/s rate; release still centers in one step', () => {
  const first = directionalSteerAngle(0, 1, .6, 1 / 60);
  assert.ok(first > 0 && first < .6);
  let angle = first;
  assert.ok(Math.abs(first - .03) < 1e-10);
  for (let i = 0; i < 6; i++) angle = directionalSteerAngle(angle, 1, .6, 1 / 60);
  assert.ok(angle < .25, 'a short tap must not reach full lock');
  for (let i = 0; i < 14; i++) angle = directionalSteerAngle(angle, 1, .6, 1 / 60);
  assert.equal(angle, .6);
  for (let i = 0; i < 41; i++) angle = directionalSteerAngle(angle, -1, .6, 1 / 60);
  assert.equal(angle, -.6);
  assert.equal(directionalSteerAngle(angle, 0, .6, 1 / 60), 0);
});

test('rapid opposite input starts from center without unwinding the previous lock', () => {
  const dt = 1 / 60;
  for (const previous of [-.6, -.3, -.03, .03, .3, .6]) {
    const direction = -Math.sign(previous);
    const switched = directionalSteerAngle(previous, direction, .6, dt);
    assert.equal(switched, directionalSteerAngle(0, direction, .6, dt), 'opposite input must start a fresh turn from center');
    assert.ok(switched * direction > 0 && Math.abs(switched) < .6, 'respond on the new side without jumping to full lock');
    assert.ok(Math.abs(directionalSteerAngle(switched, direction, .6, dt) - switched * 2) < 1e-10, 'holding the new direction continues progressively');
  }
});
