/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { configureOverview } from '../src/overview-camera.ts';

test('overview stays centered, unreflected, and car-up across headings and viewport shapes', () => {
  const camera = new THREE.OrthographicCamera(-7, 7, 7, -7, .1, 100);
  for (const heading of [0, Math.PI / 2, Math.PI, -.7]) {
    for (const aspect of [1, 1.4, .9]) {
      const pose = { x: 6, z: -4, heading };
      configureOverview(camera, pose, aspect);
      const center = new THREE.Vector3(pose.x, 0, pose.z).project(camera);
      const front = new THREE.Vector3(pose.x + Math.sin(heading) * 2, 0, pose.z + Math.cos(heading) * 2).project(camera);
      const left = new THREE.Vector3(pose.x + Math.cos(heading), 0, pose.z - Math.sin(heading)).project(camera);
      assert.ok(Math.abs(center.x) < 1e-8 && Math.abs(center.y) < 1e-8);
      assert.ok(Math.abs(front.x) < 1e-8 && front.y > 0, 'car front points up');
      assert.ok(left.x < 0 && Math.abs(left.y) < 1e-8, 'driver left stays screen left');
      assert.ok(Math.abs(front.y - 2 / 7) < 1e-8, 'true world scale is preserved');
      assert.ok(Math.abs((-left.x) / front.y - 1 / (2 * aspect)) < 1e-8, 'viewport aspect must not stretch the car');
    }
  }
});
