/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";

/** An unreflected, car-up plan view. Car and surroundings keep their real relative scale. */
export function configureOverview(camera: THREE.OrthographicCamera,
  pose: { x: number; z: number; heading: number }, aspect: number): void {
  const halfHeight = 7;
  camera.left = -halfHeight * aspect;
  camera.right = halfHeight * aspect;
  camera.top = halfHeight;
  camera.bottom = -halfHeight;
  camera.position.set(pose.x, 45, pose.z);
  camera.up.set(Math.sin(pose.heading), 0, Math.cos(pose.heading));
  camera.lookAt(pose.x, 0, pose.z);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}
