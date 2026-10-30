/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
export interface RenderOptions {
  pixelRatioCap: number;
  maxPixels: number;
  shadows: boolean;
  transmission: number;
  clearcoat: number;
}

export const RENDER_OPTIONS = {
  balanced: { pixelRatioCap: 1, maxPixels: 1_500_000, shadows: false, transmission: 0, clearcoat: 0 },
  high: { pixelRatioCap: 1.5, maxPixels: 3_000_000, shadows: true, transmission: 0, clearcoat: .82 },
} satisfies Record<string, RenderOptions>;

export function renderPixelRatio(deviceRatio: number, width: number, height: number, options: RenderOptions): number {
  const native = Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1;
  return Math.min(native, options.pixelRatioCap, Math.sqrt(options.maxPixels / Math.max(1, width * height)));
}
