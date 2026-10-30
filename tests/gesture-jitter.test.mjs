/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RelativeCircleStroke } from '../src/steering-math.ts';

test('straight travel with alternating transverse pointer noise does not twitch the wheel', () => {
  for (const heading of [0, Math.PI / 2, -.7]) {
    const stroke = new RelativeCircleStroke();
    let wheel = 0, peak = 0, largestStep = 0;
    for (let i = 0; i < 100; i++) {
      const noise = i % 2 === 0 ? 1 : -1;
      const dx = 4 * Math.cos(heading) - noise * Math.sin(heading);
      const dy = 4 * Math.sin(heading) + noise * Math.cos(heading);
      const change = stroke.move(dx, dy, i * 8);
      wheel += change;
      peak = Math.max(peak, Math.abs(wheel));
      largestStep = Math.max(largestStep, Math.abs(change));
    }
    assert.ok(peak < 3 && largestStep < 3, `straight stroke twitches: peak=${peak.toFixed(1)}°, single step=${largestStep.toFixed(1)}°`);
  }
});

test('grouped and irregular transverse noise stays quiet on a straight path', () => {
  for (const pattern of [[1, 1, -1, -1], [0, 1, -1, 1, -1, -1, 0, 1]]) {
    const stroke = new RelativeCircleStroke();
    let wheel = 0, peak = 0;
    for (let i = 0; i < 200; i++) {
      wheel += stroke.move(4, pattern[i % pattern.length], i * 8);
      peak = Math.max(peak, Math.abs(wheel));
    }
    assert.ok(peak < 5, `straight stroke accumulates ${peak.toFixed(1)}°`);
  }
});

test('sustained turns remain monotonic, support deliberate reversal, and have no output after stopping', () => {
  const stroke = new RelativeCircleStroke();
  let first = 0, second = 0, reversed = 0;
  for (let i = 0; i < 240; i++) {
    const theta = i * Math.PI / 60;
    const delta = stroke.move(-6 * Math.sin(theta), 6 * Math.cos(theta), i * 8);
    assert.ok(delta >= -1e-8, 'clockwise input must not produce a left twitch');
    if (i < 120) first += delta; else second += delta;
  }
  assert.ok(first > 340 && first < 361);
  assert.ok(second > 355 && second < 365);
  for (let i = 0; i < 120; i++) {
    const theta = -i * Math.PI / 60;
    const delta = stroke.move(6 * Math.sin(theta), -6 * Math.cos(theta), 1920 + i * 8);
    assert.ok(delta <= 1e-8, 'counterclockwise input must not produce a right twitch');
    reversed += delta;
  }
  assert.ok(reversed < -330);
  assert.equal(stroke.move(0, 0, 5000), 0);
  assert.equal(stroke.move(0, 0, 6000), 0);
});
