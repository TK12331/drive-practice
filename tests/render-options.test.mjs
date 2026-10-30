/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RENDER_OPTIONS, renderPixelRatio } from '../src/render-options.ts';

test('render resolution stays within budget on standard, Retina and 4K screens', () => {
  for (const options of [RENDER_OPTIONS.balanced, RENDER_OPTIONS.high]) {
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
