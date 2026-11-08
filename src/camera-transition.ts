/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";
import { DRIVER_FORWARD_DROP } from "./driver-view.ts";

export const COCKPIT_FOV = 60;

/** Keep a comparable horizontal observation range on desktop window shapes,
 * without stretching portrait or ultrawide windows into extreme lenses. */
export function cockpitVerticalFov(aspect: number): number {
  const referenceAspect = 16 / 9;
  const vertical = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(COCKPIT_FOV / 2)) * referenceAspect / aspect);
  return THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(vertical), 50, 70);
}

export interface CameraRig {
  position: THREE.Vector3;
  rotation: THREE.Quaternion;
  fov: number;
  exterior: boolean;
  mode: number;
}
const up = new THREE.Vector3(0, 1, 0);
const clone = (rig: CameraRig): CameraRig => ({ ...rig, position: rig.position.clone(), rotation: rig.rotation.clone() });
const lookRotation = (position: THREE.Vector3, target: THREE.Vector3) =>
  new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(position, target, up));

/** Endpoints in the same car-local reference frame, including the actual driver eye. */
export function cameraRig(mode: number, eye: { x: number; y: number; z: number }, portrait = false, aspect = portrait ? 9 / 16 : 16 / 9): CameraRig {
  const position = new THREE.Vector3(), target = new THREE.Vector3();
  const exterior = mode === 0 || mode === 4 || mode === 5;
  if (mode === 0) { position.set(0, 4.35, -7.8); target.set(0, .75, 2); }
  else if (mode === 4) { position.set(7.8, 4.35, 0); target.set(-2, .75, 0); }
  else if (mode === 5) { position.set(-7.8, 4.35, 0); target.set(2, .75, 0); }
  else if (mode === 1) { position.set(0, 15.5, .01); target.set(0, 0, .6); }
  else {
    position.set(eye.x, eye.y, eye.z);
    const yaw = mode === 6 ? Math.PI / 2 : mode === 7 ? -Math.PI / 2 : 0;
    target.copy(position).add(new THREE.Vector3(Math.sin(yaw) * 10, mode === 3 ? -DRIVER_FORWARD_DROP : 0, Math.cos(yaw) * 10));
  }
  return { mode, exterior, position, rotation: lookRotation(position, target), fov: [3, 6, 7].includes(mode) ? cockpitVerticalFov(aspect) : 46 };
}

/** Q/E keep the remembered primary view; the driver's side look stays at the driver's eye. */
export function sideCameraMode(current: number, primary: number, side: "left" | "right"): number {
  const target = primary === 3 ? (side === "left" ? 6 : 7) : (side === "left" ? 4 : 5);
  return current === target ? primary : target;
}

/** A single bounded transition for position, orientation and FOV; retarget from the displayed pose. */
export class CameraTransition {
  private current = cameraRig(0, { x: 0, y: 1.2, z: 0 });
  private from = clone(this.current);
  private to = clone(this.current);
  private elapsed = 0;
  private duration = 0;
  private orbit = false;
  private fromAngle = 0;
  private toAngle = 0;
  private control1 = new THREE.Vector3();
  private control2 = new THREE.Vector3();
  private lifted = false;

  reset(rig: CameraRig): void {
    this.current = clone(rig); this.from = clone(rig); this.to = clone(rig);
    this.elapsed = this.duration = 0;
  }

  moveTo(rig: CameraRig, roofHeight: number): void {
    if (rig.mode === this.to.mode && rig.position.distanceToSquared(this.to.position) < 1e-12
      && Math.abs(rig.rotation.dot(this.to.rotation)) > 1 - 1e-12 && rig.fov === this.to.fov) return;
    this.from = clone(this.current); this.to = clone(rig); this.elapsed = 0;
    this.orbit = this.from.exterior && rig.exterior;
    this.duration = this.from.mode === 1 || rig.mode === 1 ? .8 : .65;
    this.lifted = false;
    if (this.orbit) {
      // Rear is angle zero: left <-> right passes the rear, never the front or through the car.
      this.fromAngle = Math.atan2(-this.from.position.x, -this.from.position.z);
      this.toAngle = Math.atan2(-rig.position.x, -rig.position.z);
      const turn = Math.abs(this.toAngle - this.fromAngle);
      this.duration = .55 + .4 * Math.min(1, turn / Math.PI);
    } else if (([3, 6, 7].includes(this.from.mode) || [3, 6, 7].includes(rig.mode)) && this.from.position.distanceToSquared(rig.position) > 1e-12) {
      // Lift clear of the cabin before moving out sideways; reverse the same shape on entry.
      this.lifted = true;
      this.control1.copy(this.from.position);
      this.control2.copy(rig.position);
      if ([3, 6, 7].includes(this.from.mode)) {
        this.control1.y = Math.max(this.from.position.y, roofHeight + .7);
        this.control2.y = Math.max(rig.position.y, roofHeight + 1.2);
      } else {
        this.control1.y = Math.max(this.from.position.y, roofHeight + 1.2);
        this.control2.y = Math.max(rig.position.y, roofHeight + .7);
      }
    }
  }

  step(dt: number): CameraRig {
    this.elapsed += Number.isFinite(dt) ? Math.max(0, dt) : 0;
    const t = this.duration ? Math.min(1, this.elapsed / this.duration) : 1;
    if (t >= 1) { this.current = clone(this.to); return clone(this.current); }
    const u = t * t * (3 - 2 * t), v = 1 - u;
    const position = new THREE.Vector3();
    let rotation: THREE.Quaternion;
    if (this.orbit) {
      const angle = THREE.MathUtils.lerp(this.fromAngle, this.toAngle, u);
      position.set(-Math.sin(angle) * 7.8, 4.35, -Math.cos(angle) * 7.8);
      const target = new THREE.Vector3(Math.sin(angle) * 2, .75, Math.cos(angle) * 2);
      rotation = lookRotation(position, target);
    } else {
      if (this.lifted) position.copy(this.from.position).multiplyScalar(v ** 3)
        .addScaledVector(this.control1, 3 * v * v * u).addScaledVector(this.control2, 3 * v * u * u)
        .addScaledVector(this.to.position, u ** 3);
      else position.lerpVectors(this.from.position, this.to.position, u);
      // Interpolate heading/elevation with world-up locked; quaternion slerp can roll the horizon.
      const forward = new THREE.Vector3(0, 0, -1);
      const a = forward.clone().applyQuaternion(this.from.rotation);
      const b = forward.clone().applyQuaternion(this.to.rotation);
      const yawA = Math.atan2(a.x, a.z), yawB = Math.atan2(b.x, b.z);
      const yawDelta = Math.atan2(Math.sin(yawB - yawA), Math.cos(yawB - yawA));
      const yaw = yawA + yawDelta * u;
      const pitch = THREE.MathUtils.lerp(Math.atan2(a.y, Math.hypot(a.x, a.z)), Math.atan2(b.y, Math.hypot(b.x, b.z)), u);
      const direction = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      rotation = lookRotation(new THREE.Vector3(), direction);
    }
    this.current = { mode: this.to.mode, exterior: this.orbit, position, rotation,
      fov: THREE.MathUtils.lerp(this.from.fov, this.to.fov, u) };
    return clone(this.current);
  }
}
