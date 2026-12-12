/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { MAX_WHEEL_DEGREES, TOTAL_WHEEL_TURNS, OrbitStroke, RelativeCircleStroke, clampWheel, snappedOrbitDelta, wheelGauge, wheelToRoadAngle } from "./steering-math";
import { fill, getLang, m } from "./i18n";
import { SteeringAuthority } from "./steering-control";

export type SteeringMode = "orbit" | "gesture" | "classic";

export class SteeringWheelInput {
  angleDegrees = 0;
  mode: SteeringMode = "orbit";
  private active = false;
  private pending = false;
  private lastPointer: { x: number; y: number } | null = null;
  private escapeUntil = 0;
  private renderTicket = 0;
  private previousRender = "";
  private bounds: DOMRect | null = null;
  private orbit = new OrbitStroke();
  private circle = new RelativeCircleStroke();
  private authority = new SteeringAuthority();
  private panel = document.querySelector<HTMLElement>("#wheel-panel")!;
  private wheel = document.querySelector<HTMLButtonElement>("#steering-wheel")!;
  private rotor = document.querySelector<HTMLElement>("#wheel-rotor")!;
  private modeSelect = document.querySelector<HTMLSelectElement>("#steering-mode")!;
  private status = document.querySelector<HTMLElement>("#wheel-status")!;
  private hint = document.querySelector<HTMLElement>("#wheel-hint")!;
  private angleLabel = document.querySelector<HTMLElement>("#wheel-angle")!;
  private roadLabel = document.querySelector<HTMLElement>("#road-angle")!;
  private captureLabel = document.querySelector<HTMLElement>("#wheel-capture-label")!;
  private gaugeSweep = document.querySelector<SVGGElement>("#wheel-gauge-sweep")!;
  private firstRing = document.querySelector<SVGCircleElement>("#wheel-gauge-first")!;
  private secondRing = document.querySelector<SVGCircleElement>("#wheel-gauge-second")!;
  private cursor = document.querySelector<SVGGElement>("#wheel-orbit-cursor")!;
  private rangeLabel = document.querySelector<HTMLElement>("#wheel-range")!;
  private gauge = document.querySelector<SVGSVGElement>("#wheel-gauge")!;

  constructor(
    private isDriving: () => boolean,
    private getMaxRoadAngle: () => number,
    private getCurrentRoadAngle: () => number,
    private onLockEscape: () => void = () => {},
  ) {
    try {
      const saved = localStorage.getItem("drive-practice-steering");
      if (saved === "gesture" || saved === "classic") this.mode = saved;
    } catch { /* Storage unavailable. */ }
    this.modeSelect.value = this.mode;
    this.wheel.addEventListener("click", (event) => {
      if (event.detail > 0) this.lastPointer = { x: event.clientX, y: event.clientY };
      this.toggle();
      this.wheel.blur();
    });
    this.modeSelect.addEventListener("change", () => {
      this.stop();
      this.authority.reset();
      this.angleDegrees = clampWheel(-this.getCurrentRoadAngle() / this.getMaxRoadAngle() * MAX_WHEEL_DEGREES);
      this.mode = this.modeSelect.value as SteeringMode;
      try { localStorage.setItem("drive-practice-steering", this.mode); } catch { /* Session only. */ }
      this.setStatus();
      this.render();
      this.modeSelect.blur();
    });
    document.addEventListener("pointermove", (event) => {
      if (document.pointerLockElement === this.wheel) return;
      if (event.pointerType !== "mouse") return;
      const moved = !this.lastPointer || this.lastPointer.x !== event.clientX || this.lastPointer.y !== event.clientY;
      this.lastPointer = { x: event.clientX, y: event.clientY };
      if (moved && this.active && this.mode === "orbit" && this.isDriving()) this.moveOrbit(event.clientX, event.clientY);
    });
    document.addEventListener("mousemove", (event) => {
      if (!this.active || document.pointerLockElement !== this.wheel || !this.isDriving()) return;
      if ((!event.movementX && !event.movementY) || !this.authority.pointerMotion()) return;
      if (this.mode === "orbit") {
        // Matches the SVG cursor's rim radius (81 in a 240-unit viewBox).
        const radius = this.getBounds().width * 81 / 240;
        this.adjust(snappedOrbitDelta(this.angleDegrees, event.movementX, event.movementY, radius));
      } else if (this.mode === "gesture") {
        this.adjust(this.circle.move(event.movementX, event.movementY, event.timeStamp));
      }
    });
    // Operating menus or gear buttons releases the hand, but keeps its steering angle.
    document.addEventListener("pointerdown", (event) => {
      if (this.active && this.mode === "orbit" && document.pointerLockElement !== this.wheel && !this.wheel.contains(event.target as Node)) this.stop();
    }, true);
    document.addEventListener("pointerlockchange", () => {
      if (document.pointerLockElement === this.wheel) {
        if (!this.pending || this.mode === "classic" || !this.isDriving()) {
          document.exitPointerLock();
          return;
        }
        this.pending = false;
        this.active = true;
        this.circle.reset();
        this.setStatus();
        this.render();
      } else if (this.active || this.pending) {
        const escapedWhileDriving = this.active && this.isDriving() && document.hasFocus();
        this.escapeUntil = performance.now() + 250;
        this.stop();
        if (escapedWhileDriving) this.onLockEscape();
      }
    });
    document.addEventListener("pointerlockerror", () => this.lockFailed());
    window.addEventListener("resize", () => { this.bounds = null; this.orbit.reset(); });
    this.setStatus();
    this.render();
  }

  get isClassic(): boolean { return this.mode === "classic"; }
  get usesDirectionalSteering(): boolean { return this.authority.usesKeys; }

  setDirectionalInput(held: boolean): void {
    const previous = this.authority.usesKeys;
    this.authority.setHeld(held);
    if (!held && previous) { this.angleDegrees = 0; this.render(); }
    if (!previous && this.authority.usesKeys) { this.orbit.reset(); this.circle.reset(); }
  }

  finishDirectionalStep(roadAngle: number): void { this.authority.settle(roadAngle); }

  roadAngle(): number { return wheelToRoadAngle(this.angleDegrees, this.getMaxRoadAngle()); }

  refreshLocale(): void {
    this.previousRender = "";
    this.setStatus();
    this.render();
  }

  adjust(deltaDegrees: number): void {
    const next = clampWheel(this.angleDegrees + deltaDegrees);
    if (next === this.angleDegrees) return;
    this.angleDegrees = next;
    this.render();
  }

  syncClassic(roadAngle: number, force = false): void {
    if (!this.isClassic && !force) return;
    this.angleDegrees = clampWheel(-roadAngle / this.getMaxRoadAngle() * MAX_WHEEL_DEGREES);
    this.render();
  }

  reset(): void {
    this.stop();
    this.authority.reset();
    this.angleDegrees = 0;
    this.render();
  }

  center(): void {
    if (!this.isDriving() || this.isClassic) return;
    this.authority.reset();
    this.angleDegrees = 0;
    this.orbit.reset();
    this.circle.reset();
    this.render();
  }

  stop(): void {
    this.authority.setHeld(false);
    this.bounds = null;
    this.active = false;
    this.pending = false;
    this.orbit.reset();
    this.circle.reset();
    if (document.pointerLockElement === this.wheel) document.exitPointerLock();
    this.setStatus();
    this.render();
  }

  /** Consume only wheel shortcuts; existing driving and gear keys stay in main.ts. */
  handleKeyDown(event: KeyboardEvent): boolean {
    if (event.code === "Escape" && (this.active || this.pending || performance.now() < this.escapeUntil)) {
      this.stop();
      event.preventDefault();
      return true;
    }
    if (!this.isDriving() || this.isClassic) return false;
    if (event.code === "KeyX" || event.code === "KeyZ") {
      event.preventDefault();
      if (!event.repeat) event.code === "KeyX" ? this.toggle() : this.center();
      return true;
    }
    return false;
  }

  private moveOrbit(x: number, y: number): void {
    if (!this.authority.pointerMotion()) return;
    const rect = this.getBounds();
    this.adjust(this.orbit.move(x - rect.left - rect.width / 2, y - rect.top - rect.height / 2, rect.width * .13));
  }

  private getBounds(): DOMRect { return this.bounds ??= this.wheel.getBoundingClientRect(); }

  private toggle(): void {
    if (!this.isDriving() || this.isClassic) return;
    if (this.active || this.pending) { this.stop(); return; }
    this.orbit.reset();
    this.circle.reset();
    if (!this.wheel.requestPointerLock) {
      this.lockFailed(true);
      return;
    }
    this.pending = true;
    this.setStatus();
    this.render();
    try {
      const result = this.wheel.requestPointerLock();
      if (result) void result.catch((error: unknown) => {
        console.warn(`Steering capture unavailable: ${String(error)}`);
        this.lockFailed();
      });
    } catch (error) {
      console.warn(`Steering capture unavailable: ${String(error)}`);
      this.lockFailed();
    }
  }

  private lockFailed(unsupported = false): void {
    if (!this.pending && !unsupported) return;
    this.stop();
    if (this.mode === "orbit" && this.isDriving()) {
      this.active = true;
      if (this.lastPointer) this.moveOrbit(this.lastPointer.x, this.lastPointer.y);
      this.setStatus();
      this.render();
      const copy = m().wheel;
      this.status.textContent = document.hasFocus() ? copy.statusOrbitFallback : copy.statusNeedFocus;
    } else {
      this.status.textContent = m().wheel.statusLockFail;
    }
  }

  private driveHint = "";

  setDriveHint(hint: string): void {
    this.driveHint = hint;
    this.setStatus();
  }

  private setStatus(): void {
    const copy = m().wheel;
    this.status.textContent = this.pending ? copy.statusPending : this.isClassic ? copy.statusClassic :
      this.active ? (this.mode === "orbit" ? (document.pointerLockElement === this.wheel ? copy.statusOrbitLocked : copy.statusOrbitPlain) : copy.statusGesture) : this.mode === "orbit" ? copy.statusIdleOrbit : copy.statusIdleGesture;
    this.hint.textContent = [this.isClassic ? copy.hintClassic : this.mode === "orbit" ? copy.hintOrbit : copy.hintGesture, this.driveHint].filter(Boolean).join("\n");
  }

  private render(): void {
    if (this.renderTicket) return;
    this.renderTicket = requestAnimationFrame(() => {
      this.renderTicket = 0;
      this.flushRender();
    });
  }

  private flushRender(): void {
    const key = `${getLang()}:${this.angleDegrees}:${this.mode}:${this.active}:${this.pending}:${document.pointerLockElement === this.wheel}:${this.getMaxRoadAngle()}`;
    if (key === this.previousRender) return;
    this.previousRender = key;
    const copy = m().wheel;
    const angle = this.angleDegrees;
    const gauge = wheelGauge(angle);
    const side = Math.abs(angle) < .5 ? copy.centered : `${angle > 0 ? copy.right : copy.left} ${Math.abs(angle / 360).toFixed(2)} ${copy.turns}`;
    const action = this.active ? copy.release : copy.capture;
    this.rotor.style.transform = `rotate(${angle}deg)`;
    this.rangeLabel.textContent = fill(copy.rangeTotal, { n: TOTAL_WHEEL_TURNS });
    this.firstRing.setAttribute("stroke-dasharray", `${gauge.first} 360`);
    this.firstRing.style.visibility = gauge.first === 0 ? "hidden" : "visible";
    this.secondRing.setAttribute("stroke-dasharray", `${gauge.second} 360`);
    this.secondRing.style.visibility = gauge.second === 0 ? "hidden" : "visible";
    this.gaugeSweep.setAttribute("transform", gauge.direction < 0 ? "translate(240 0) scale(-1 1)" : "");
    this.cursor.setAttribute("transform", `rotate(${angle} 120 120)`);
    this.gauge.setAttribute("aria-label", fill(copy.ariaGauge, { side, limit: Math.abs(angle) >= MAX_WHEEL_DEGREES - .1 ? copy.atLimit : "" }));
    this.angleLabel.textContent = side;
    this.roadLabel.textContent = `${Math.abs(angle) < .5 ? "" : angle > 0 ? `${copy.right} ` : `${copy.left} `}${Math.abs(this.roadAngle() * 180 / Math.PI).toFixed(1)}°`;
    this.captureLabel.textContent = this.isClassic ? "A / D" : this.pending ? copy.capturing : action;
    this.wheel.disabled = this.isClassic;
    this.wheel.setAttribute("aria-pressed", String(this.active));
    this.wheel.setAttribute("aria-label", fill(copy.ariaWheel, { side, action }));
    this.panel.classList.toggle("captured", this.active);
    this.panel.classList.toggle("snapped", this.active && this.mode === "orbit" && document.pointerLockElement === this.wheel);
    this.panel.classList.toggle("at-limit", Math.abs(angle) >= MAX_WHEEL_DEGREES - .1);
    this.panel.dataset.mode = this.mode;
    this.panel.dataset.direction = gauge.direction < 0 ? "left" : gauge.direction > 0 ? "right" : "center";
  }
}
