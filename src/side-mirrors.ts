/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";

export type MirrorSide = "left" | "right";
export const MIRROR_HORIZONTAL_FOV = 56;
export const MIRROR_YAW = 11;
export const MIRROR_NORMAL_TILT = 13;
export const MIRROR_PARKING_TILT = 17;
export const MIRROR_VERSION = 3;
// Match the panel height extension: retain its old pixels and add space below.
export const MIRROR_HEIGHT_EXTENSION = 1.1;

export function mirrorTiltPreference(value: unknown, version: unknown): number {
  if (version === MIRROR_VERSION) return value === MIRROR_PARKING_TILT ? MIRROR_PARKING_TILT : MIRROR_NORMAL_TILT;
  if (version === 2) return value === 26 || value === 30 ? MIRROR_PARKING_TILT : MIRROR_NORMAL_TILT;
  return value === 20 || value === 24 || value === 30 ? MIRROR_PARKING_TILT : MIRROR_NORMAL_TILT;
}

/** Local +X is the driver's left in this project's +Z-forward vehicle model. */
export function configureSideMirror(camera: THREE.PerspectiveCamera, side: MirrorSide,
  pose: { x: number; z: number; heading: number }, car: { width: number; length: number; height: number },
  aspect: number, downwardDegrees = MIRROR_NORMAL_TILT): void {
  const sign = side === "left" ? 1 : -1;
  const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
  const sideOffset = sign * (car.width / 2 + .14);
  const forwardOffset = car.length * .18;
  camera.position.set(pose.x + c * sideOffset + s * forwardOffset,
    Math.max(1, car.height * .77), pose.z - s * sideOffset + c * forwardOffset);
  // Fixed normal-width framing. Resizing the panel must not reveal extra parking landmarks.
  const outward = sign * Math.sin(MIRROR_YAW * Math.PI / 180);
  const backward = -Math.cos(MIRROR_YAW * Math.PI / 180);
  const tilt = Math.tan(downwardDegrees * Math.PI / 180);
  camera.lookAt(camera.position.x + c * outward + s * backward,
    camera.position.y - tilt, camera.position.z - s * outward + c * backward);
  const originalAspect = aspect * MIRROR_HEIGHT_EXTENSION;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(MIRROR_HORIZONTAL_FOV / 2)) / originalAspect));
  // Off-axis projection extends only the lower edge, without tilting or stretching.
  camera.setViewOffset(1000, 1000 / originalAspect, 0, 0, 1000, 1000 / aspect);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

/** Render normally, then reflect the texture. A negative camera projection would invert face culling. */
export class MirrorView {
  readonly camera = new THREE.PerspectiveCamera(46, 1.75, .08, 90);
  readonly target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true });
  readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: this.target.texture }));
  private scene = new THREE.Scene();
  private screenCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor() {
    this.quad.scale.x = -1;
    this.quad.material.depthTest = false;
    this.quad.material.depthWrite = false;
    this.scene.add(this.quad);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, x: number, y: number, width: number, height: number): void {
    const ratio = Math.min(renderer.getPixelRatio(), 1.5);
    const w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio));
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    renderer.setScissorTest(false);
    renderer.setRenderTarget(this.target);
    renderer.render(scene, this.camera);
    renderer.setRenderTarget(null);
    renderer.setViewport(x, y, width, height);
    renderer.setScissor(x, y, width, height);
    renderer.setScissorTest(true);
    renderer.render(this.scene, this.screenCamera);
  }

  dispose(): void {
    this.target.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
