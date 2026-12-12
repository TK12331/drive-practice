/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FramePacer } from '../src/frame-pacer.ts';

test('smooth driving can present every 120 Hz frame after leaving a 30 FPS menu', () => {
  const pacer = new FramePacer();
  pacer.shouldRender(0, 30);
  for (let i = 1; i <= 240; i++) assert.equal(pacer.shouldRender(i * 1000 / 120, 144), true);
});

for (const hz of [60, 75, 120, 144]) {
  test(`60 FPS cap keeps a stable average on a ${hz} Hz callback stream`, () => {
    const pacer = new FramePacer();
    const rendered = [];
    for (let i = 0; i < hz * 12; i++) {
      const time = i * 1000 / hz;
      if (pacer.shouldRender(time, 60) && time >= 2000) rendered.push(time);
    }
    assert.ok(Math.abs(rendered.length / 10 - 60) <= .2, `received ${rendered.length / 10} FPS`);
    const gaps = rendered.slice(1).map((t, i) => t - rendered[i]);
    assert.ok(Math.max(...gaps) <= 1000 / 60 + 1000 / hz + .01);
  });
}

test('a stalled callback stream renders immediately without replaying missed frames', () => {
  const pacer = new FramePacer();
  assert.equal(pacer.shouldRender(0, 60), true);
  assert.equal(pacer.shouldRender(1000, 60), true);
  assert.equal(pacer.shouldRender(1001, 60), false);
  pacer.reset();
  assert.equal(pacer.shouldRender(1001, 60), true);
});
