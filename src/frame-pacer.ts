/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
/** Select render callbacks while simulation continues to use its fixed time step. */
export class FramePacer {
  private deadline: number | null = null;
  private fps = 0;

  reset(): void { this.deadline = null; this.fps = 0; }

  shouldRender(time: number, fps: number): boolean {
    const interval = 1000 / fps;
    if (this.deadline === null || this.fps !== fps) {
      this.deadline = time;
      this.fps = fps;
    }
    const tolerance = .25;
    if (time + tolerance < this.deadline) return false;
    // Advance the deadline even when accepting a slightly early vsync callback.
    // Modulo against the old timestamp used to accept that same slot a second time.
    const slots = Math.floor((time - this.deadline + tolerance) / interval) + 1;
    this.deadline += Math.max(1, slots) * interval;
    return true;
  }
}
