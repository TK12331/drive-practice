/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QualityAdvisor, qualityKey, RENDER_OPTIONS, renderPixelRatio, SmoothResolution } from '../src/render-options.ts';

function drive(advisor, fps, seconds, reduced = false) {
  for (let frame = 0; frame < seconds * fps; frame++) advisor.sample(1000 / fps, reduced);
}

test('quality advice allows a 60 Hz display, but never treats reduced resolution as headroom', () => {
  const advisor = new QualityAdvisor('balanced');
  drive(advisor, 60, 20, true);
  drive(advisor, 60, 8);
  assert.equal(advisor.suggestion, undefined);
  drive(advisor, 60, 4);
  assert.deepEqual(advisor.suggestion, { upgrade:true, target:'medium', fps:60 });
  advisor.change('medium');
  drive(advisor, 60, 12);
  assert.equal(advisor.suggestion.target, 'high');
  advisor.change('high');
  drive(advisor, 60, 20);
  assert.equal(advisor.suggestion, undefined);
});

test('only sustained drops trigger a downgrade and a downgrade prevents a bounce back', () => {
  const advisor = new QualityAdvisor('high');
  drive(advisor, 60, 3);
  advisor.sample(700);
  drive(advisor, 60, 3);
  assert.equal(advisor.suggestion, undefined);
  drive(advisor, 42, 5);
  assert.equal(advisor.suggestion.target, 'medium');
  advisor.change('medium');
  drive(advisor, 60, 16);
  assert.equal(advisor.suggestion, undefined);
  drive(advisor, 30, 4);
  assert.equal(advisor.suggestion.target, 'balanced');
  advisor.change('balanced');
  drive(advisor, 25, 8);
  drive(advisor, 90, 16);
  assert.equal(advisor.suggestion, undefined);
});

test('severe slowdown skips a tier, dismissed suggestions stay dismissed after resize', () => {
  const advisor = new QualityAdvisor('high');
  drive(advisor, 23, 6);
  assert.equal(advisor.suggestion.target, 'balanced');
  advisor.dismiss();
  advisor.reset();
  drive(advisor, 23, 12);
  assert.equal(advisor.suggestion, undefined);
});

test('smooth resolution tolerates isolated stalls, scales down under load and recovers slowly', () => {
  const budget = new SmoothResolution();
  const sample = (fps, seconds) => {
    for (let i = 0; i < fps * seconds; i++) budget.sample(1000 / fps);
  };
  const start = budget.pixels;
  sample(60, 3);
  budget.sample(2000);
  assert.equal(budget.pixels, start);
  sample(45, 2);
  assert.ok(budget.pixels < start);
  sample(40, 12);
  const floor = budget.pixels;
  assert.ok(floor >= 600000);
  sample(120, 1);
  assert.equal(budget.pixels, floor);
  sample(120, 15);
  assert.equal(budget.pixels, RENDER_OPTIONS.balanced.maxPixels);
});

test('old Smooth preferences and unknown values never opt integrated GPUs into shadows', () => {
  for (const value of [null, 'balanced', 'unknown', 'constructor']) {
    assert.equal(RENDER_OPTIONS[qualityKey(value)].shadowSize, 0);
  }
  assert.ok(RENDER_OPTIONS[qualityKey('high')].shadowSize > RENDER_OPTIONS[qualityKey('medium')].shadowSize);
});

test('render resolution stays within budget on standard, Retina and 4K screens', () => {
  for (const options of Object.values(RENDER_OPTIONS)) {
    for (const [width, height] of [[1280, 720], [1920, 1080], [3840, 2160]]) {
      for (const native of [1, 1.25, 2, 3]) {
        const ratio = renderPixelRatio(native, width, height, options);
        assert.ok(ratio <= native);
        assert.ok(ratio <= options.pixelRatioCap);
        assert.ok(width * height * ratio * ratio <= options.maxPixels + 1e-6);
      }
    }
  }
});
