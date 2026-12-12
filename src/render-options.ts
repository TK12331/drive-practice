/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
export interface RenderOptions {
  pixelRatioCap: number;
  maxPixels: number;
  shadowSize: number;
  transmission: number;
  clearcoat: number;
}

export const RENDER_OPTIONS = {
  // "balanced" is the existing saved value for Smooth.
  balanced: { pixelRatioCap: 1, maxPixels: 1_500_000, shadowSize: 0, transmission: 0, clearcoat: 0 },
  medium: { pixelRatioCap: 1.25, maxPixels: 2_100_000, shadowSize: 1536, transmission: 0, clearcoat: .48 },
  high: { pixelRatioCap: 2, maxPixels: 5_000_000, shadowSize: 4096, transmission: 0, clearcoat: .92 },
} satisfies Record<string, RenderOptions>;

export function qualityKey(value: string | null): keyof typeof RENDER_OPTIONS {
  return value === "medium" || value === "high" ? value : "balanced";
}

export type Quality = keyof typeof RENDER_OPTIONS;
export interface QualitySuggestion {
  target: Quality;
  upgrade: boolean;
  fps: number;
}

/** Accumulate driving time across short parking manoeuvres. A stable 60 Hz
 * stream warrants a suggestion to try the next preset, not a GPU rating. */
export class QualityAdvisor {
  private warmup = 1200;
  private elapsed = 0;
  private frames = 0;
  private slowFrames = 0;
  private streak = 0;
  private sum = 0;
  fps?: number;
  suggestion?: QualitySuggestion;
  private dismissed = new Set<string>();

  private quality: Quality;
  constructor(quality: Quality) { this.quality = quality; }

  reset(quality = this.quality) {
    this.quality = quality;
    this.warmup = 1200;
    this.elapsed = this.frames = this.slowFrames = this.streak = this.sum = 0;
    this.suggestion = undefined;
    this.fps = undefined;
  }

  dismiss() {
    if (this.suggestion) this.dismissed.add(this.quality + "/" + this.suggestion.target);
    this.suggestion = undefined;
  }

  change(quality: Quality) {
    // Don't immediately recommend the more expensive preset the user left.
    if (RENDER_OPTIONS[quality].shadowSize < RENDER_OPTIONS[this.quality].shadowSize) {
      this.dismissed.add(quality === "balanced" ? "balanced/medium" : "medium/high");
    }
    this.reset(quality);
  }

  sample(ms: number, reduced: boolean) {
    if (!(ms > 0 && ms < 1000)) return;
    if (this.warmup > 0) { this.warmup -= ms; return; }
    this.frames++;
    this.elapsed += ms;
    if (ms > 25.2) this.slowFrames++;
    if (this.elapsed < 999) return;
    const fps = this.frames * 1000 / this.elapsed;
    const stutter = this.slowFrames / this.frames;
    this.fps = Math.round(fps);
    this.elapsed = this.frames = this.slowFrames = 0;
    const slow = fps < 50 || stutter > .15;
    const stable = fps >= 57.5 && stutter <= .03 && !reduced;
    const direction = slow ? -1 : stable ? 1 : 0;
    if (this.suggestion?.upgrade && !stable) this.suggestion = undefined;
    if (direction !== Math.sign(this.streak)) this.streak = this.sum = 0;
    if (!direction) return;
    this.streak += direction;
    this.sum += fps;
    if (this.streak >= 3 && this.suggestion && !this.suggestion.upgrade) this.suggestion = undefined;
    let target: Quality | undefined;
    if (this.streak <= -3 && this.quality !== "balanced") {
      target = this.quality === "high" && this.sum / -this.streak >= 38 ? "medium" : "balanced";
    } else if (this.streak >= 10 && this.quality !== "high") {
      target = this.quality === "balanced" ? "medium" : "high";
    }
    if (target && !this.dismissed.has(this.quality + "/" + target)) {
      this.suggestion = { target, upgrade: direction > 0, fps: Math.round(this.sum / Math.abs(this.streak)) };
    }
  }
}

const pixelBudgets = [600_000, 740_000, 920_000, 1_180_000, RENDER_OPTIONS.balanced.maxPixels];

export class SmoothResolution {
  private index = 2;
  private elapsed = 0;
  private frames = 0;
  private fastFrames = 0;
  private headroom = 0;

  get pixels() { return pixelBudgets[this.index]; }
  get reduced() { return this.index < 2; }

  resetSamples() {
    this.elapsed = this.frames = this.fastFrames = this.headroom = 0;
  }

  sample(ms: number): boolean {
    if (!(ms > 0 && ms < 150)) {
      this.resetSamples();
      return false;
    }
    this.elapsed += ms;
    this.frames++;
    if (ms < 14) this.fastFrames++;
    if (this.elapsed < 900) return false;

    const fps = this.frames * 1000 / this.elapsed;
    // A steady 60 Hz display cannot benefit from a smaller framebuffer.
    const threshold = this.fastFrames > this.frames * .1 ? 68 : 57;
    this.elapsed = this.frames = this.fastFrames = 0;
    this.headroom = fps >= 88 ? this.headroom + 1 : 0;
    const previous = this.index;
    if (fps < threshold && this.index > 0) this.index--;
    if (this.headroom >= 3 && this.index < pixelBudgets.length - 1) {
      this.index++;
      this.headroom = 0;
    }
    return previous !== this.index;
  }
}

export function renderPixelRatio(deviceRatio: number, width: number, height: number, options: RenderOptions, budget = options.maxPixels): number {
  const native = Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1;
  return Math.min(native, options.pixelRatioCap, Math.sqrt(Math.min(budget, options.maxPixels) / Math.max(1, width * height)));
}
