/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_WHEEL_DEGREES, TOTAL_WHEEL_TURNS, OrbitStroke, RelativeCircleStroke, clampWheel, snappedOrbitDelta, wheelGauge, wheelToRoadAngle } from '../src/steering-math.ts';

function near(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${expected}, received ${actual}`);
}

function orbitArc(startDegrees, endDegrees, radius = 90, steps = 100) {
  const stroke = new OrbitStroke();
  let wheel = 0;
  for (let i = 0; i <= steps; i++) {
    const theta = (startDegrees + (endDegrees - startDegrees) * i / steps) * Math.PI / 180;
    wheel = clampWheel(wheel + stroke.move(radius * Math.cos(theta), radius * Math.sin(theta)));
  }
  return wheel;
}

test('half a clockwise circle gives half a wheel turn, independent of radius and sampling count', () => {
  near(orbitArc(0, 180, 45, 20), 180);
  near(orbitArc(0, 180, 140, 200), 180);
});

test('crossing atan2 boundaries supports multiple turns in either direction', () => {
  near(orbitArc(170, 620), 450);
  near(orbitArc(-170, -620), -450);
});

test('mechanical stops clip excess rotation and reverse immediately without hidden backlog', () => {
  let wheel = orbitArc(0, 1080, 80, 360);
  assert.equal(wheel, MAX_WHEEL_DEGREES);
  wheel = clampWheel(wheel - 20);
  assert.equal(wheel, MAX_WHEEL_DEGREES - 20);
  near(orbitArc(0, -1080, 80, 360), -MAX_WHEEL_DEGREES);
});

test('crossing the center dead zone reanchors rather than jumping by 180 degrees', () => {
  const stroke = new OrbitStroke();
  near(stroke.move(80, 0), 0);
  near(stroke.move(0, 80), 90);
  near(stroke.move(1, 1), 0);
  near(stroke.move(-80, 0), 0);
  near(stroke.move(0, -80), 90);
});

test('a skipped hub sample reanchors visible-pointer steering without a half turn', () => {
  const orbit = new OrbitStroke();
  orbit.move(65, 0);
  near(orbit.move(-65, 0), 0);
  near(orbit.move(0, -65), 90);
});

test('regrasping establishes a new hand angle without snapping the wheel', () => {
  const stroke = new OrbitStroke();
  let wheel = 137;
  stroke.move(80, 0);
  stroke.reset();
  wheel += stroke.move(-80, 0);
  near(wheel, 137);
  wheel += stroke.move(0, -80);
  near(wheel, 227);
});

test('wheel and road steering have consistent direction, ratio and limits for each existing car', () => {
  for (const max of [29, 32, 35]) {
    const radians = max * Math.PI / 180;
    near(wheelToRoadAngle(504, radians), -radians);
    near(wheelToRoadAngle(-504, radians), radians);
    near(wheelToRoadAngle(252, radians), -radians / 2);
    near(wheelToRoadAngle(1000, radians), -radians);
    near(wheelToRoadAngle(0, radians), 0);
  }
});

test('2.8 turns means total lock-to-lock travel, not 2.8 turns on each side', () => {
  assert.equal(TOTAL_WHEEL_TURNS, 2.8);
  assert.equal(MAX_WHEEL_DEGREES, 504);
  assert.equal((clampWheel(2000) - clampWheel(-2000)) / 360, 2.8);
});

test('gauge distinguishes the first full turn, the additional 0.4 turn and the turn direction', () => {
  assert.deepEqual(wheelGauge(0), { first: 0, second: 0, direction: 0 });
  assert.deepEqual(wheelGauge(180), { first: 180, second: 0, direction: 1 });
  assert.deepEqual(wheelGauge(-360), { first: 360, second: 0, direction: -1 });
  assert.deepEqual(wheelGauge(450), { first: 360, second: 90, direction: 1 });
  assert.deepEqual(wheelGauge(-504), { first: 360, second: 144, direction: -1 });
  assert.deepEqual(wheelGauge(900), { first: 360, second: 144, direction: 1 });
});

test('snapped input anchors to the current marker without altering the retained wheel position', () => {
  for (const angle of [-504, -450, -90, 0, 120, 450, 504]) near(snappedOrbitDelta(angle, 0, 0, 76), 0);
});

test('snapped input follows clockwise and anticlockwise rim arcs at any retained angle', () => {
  for (const start of [-450, -170, 0, 180, 450]) {
    for (const delta of [-25, 25]) {
      const radius = 76;
      const a = (start - 90) * Math.PI / 180;
      const b = (start + delta - 90) * Math.PI / 180;
      near(snappedOrbitDelta(start, radius * (Math.cos(b) - Math.cos(a)), radius * (Math.sin(b) - Math.sin(a)), radius), delta);
    }
  }
});

test('captured input accumulates complete circles from relative motion without a screen edge', () => {
  const radius = 76;
  let angle = 0;
  for (let i = 0; i < 144; i++) {
    const a = (angle - 90) * Math.PI / 180;
    const b = (angle + 3 - 90) * Math.PI / 180;
    angle = clampWheel(angle + snappedOrbitDelta(angle, radius * (Math.cos(b) - Math.cos(a)), radius * (Math.sin(b) - Math.sin(a)), radius));
  }
  near(angle, 432);
});

test('captured input discards travel beyond the stop and starts reversing immediately', () => {
  const radius = 76;
  let angle = MAX_WHEEL_DEGREES;
  for (const turn of [10, -10]) {
    const a = (angle - 90) * Math.PI / 180;
    const b = (angle + turn - 90) * Math.PI / 180;
    angle = clampWheel(angle + snappedOrbitDelta(angle, radius * (Math.cos(b) - Math.cos(a)), radius * (Math.sin(b) - Math.sin(a)), radius));
  }
  near(angle, MAX_WHEEL_DEGREES - 10);
});

test('radial movement, crossing the hub and invalid captured input do not jump the steering', () => {
  near(snappedOrbitDelta(0, 0, -20, 76), 0);
  near(snappedOrbitDelta(0, 0, 76, 76), 0);
  near(snappedOrbitDelta(0, 0, 200, 76), 0);
  near(snappedOrbitDelta(0, NaN, 0, 76), 0);
});

function relativeCircle(radius, clockwise, sampleMs, segments = 120) {
  const stroke = new RelativeCircleStroke();
  const sign = clockwise ? 1 : -1;
  let total = 0;
  for (let i = 0; i <= segments; i++) {
    const theta = sign * i * Math.PI * 2 / segments;
    const next = sign * (i + 1) * Math.PI * 2 / segments;
    total += stroke.move(radius * (Math.cos(next) - Math.cos(theta)), radius * (Math.sin(next) - Math.sin(theta)), i * sampleMs);
  }
  return total;
}

test('filtered relative circles retain direction and near-full turns independently of movement speed', () => {
  // Spatial startup and filtering intentionally withhold the first small arc.
  near(relativeCircle(90, true, 8), 360, 12);
  near(relativeCircle(140, true, 90), 360, 12);
  near(relativeCircle(90, false, 16), -360, 12);
  near(relativeCircle(90, true, 8), relativeCircle(90, true, 90));
});

test('straight movement and sharp hand reversals do not turn the experimental wheel', () => {
  const stroke = new RelativeCircleStroke();
  for (let i = 0; i < 10; i++) near(stroke.move(10, 0, i * 10), 0);
  near(stroke.move(-10, 0, 110), 0);
  near(stroke.move(-10, 0, 120), 0);
});

test('a pause starts a fresh relative stroke without changing the held steering angle', () => {
  const stroke = new RelativeCircleStroke();
  for (let i = 0; i < 8; i++) near(stroke.move(10, 0, i * 8), 0);
  let turned = 0;
  for (let i = 1; i <= 12; i++) turned += stroke.move(10 * Math.cos(i * .1), 10 * Math.sin(i * .1), 64 + i * 8);
  assert.ok(turned > 45);
  near(stroke.move(-10, 0, 1000), 0);
  for (let i = 1; i < 8; i++) near(stroke.move(-10, 0, 1000 + i * 8), 0);
});

test('relative subpixel noise and invalid samples do not produce a steering jump', () => {
  const stroke = new RelativeCircleStroke();
  near(stroke.move(.3, .2, 0), 0);
  near(stroke.move(-.3, -.2, 10), 0);
  near(stroke.move(NaN, 0, 20), 0);
  near(stroke.move(0, Infinity, 30), 0);
  near(stroke.move(10, 0, 40), 0);
});
