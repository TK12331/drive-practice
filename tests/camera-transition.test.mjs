/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CameraTransition, cameraRig } from '../src/camera-transition.ts';
import { CARS } from '../src/data.ts';
import { driverEyeLocal } from '../src/driver-view.ts';

const modes = [0, 1, 3, 4, 5];
const closeRig = (a, b) => {
  assert.ok(a.position.distanceTo(b.position) < 1e-8, 'continuous position');
  assert.ok(Math.abs(a.rotation.dot(b.rotation)) > 1 - 1e-8, 'continuous rotation');
  assert.ok(Math.abs(a.fov - b.fov) < 1e-8, 'continuous field of view');
};

test('all ordered view pairs start at the displayed pose and finish within one second', () => {
  for (const car of CARS) for (const side of ['left', 'right']) for (const from of modes) for (const to of modes) {
    const eye = driverEyeLocal(car, side), start = cameraRig(from, eye), end = cameraRig(to, eye);
    const animation = new CameraTransition();
    animation.reset(start); animation.moveTo(end, car.height);
    closeRig(animation.step(0), start);
    for (let i = 0; i < 60; i++) {
      const sample = animation.step(1 / 60);
      assert.ok(Number.isFinite(sample.position.length()));
      assert.ok(Math.abs(sample.rotation.length() - 1) < 1e-8);
      assert.ok(sample.fov >= 46 - 1e-8 && sample.fov <= 68 + 1e-8);
      assert.ok(Math.abs(new THREE.Vector3(1, 0, 0).applyQuaternion(sample.rotation).y) < 1e-8, 'horizon must not roll');
    }
    closeRig(animation.step(0), end);
  }
});

test('both directions of Q/E cross the rear at a constant radius', () => {
  for (const [from, to] of [[4, 5], [5, 4]]) {
    const animation = new CameraTransition(), eye = { x: .34, y: 1.2, z: -.1 };
    animation.reset(cameraRig(from, eye)); animation.moveTo(cameraRig(to, eye), 1.45);
    const midpoint = animation.step(.475);
    assert.ok(Math.abs(midpoint.position.x) < 1e-8);
    assert.ok(Math.abs(midpoint.position.z + 7.8) < 1e-8, 'passes rear, not front');
    animation.reset(cameraRig(from, eye)); animation.moveTo(cameraRig(to, eye), 1.45);
    for (let i = 0; i < 60; i++) {
      const p = animation.step(1 / 60).position;
      assert.ok(Math.abs(Math.hypot(p.x, p.z) - 7.8) < 1e-8);
      assert.ok(p.z <= 1e-8, 'stay in the rear half of the orbit');
    }
  }
});

test('top/driver to either side have matching timing without an intermediate rear reset', () => {
  const eye = { x: .34, y: 1.2, z: -.1 };
  for (const source of [1, 3]) {
    const rigs = [4, 5].map(target => {
      const animation = new CameraTransition(); animation.reset(cameraRig(source, eye));
      animation.moveTo(cameraRig(target, eye), 1.45); return animation;
    });
    for (const animation of rigs) {
      closeRig(animation.step(0), cameraRig(source, eye));
      const halfway = animation.step(source === 1 ? .4 : .325);
      assert.ok(halfway.position.distanceTo(cameraRig(0, eye).position) > 1, 'no detour through rear');
    }
    for (let i = 0; i < 30; i++) rigs.forEach(a => a.step(1 / 60));
    closeRig(rigs[0].step(0), cameraRig(4, eye)); closeRig(rigs[1].step(0), cameraRig(5, eye));
  }
});

test('rapid mid-animation retargeting preserves pose and still finishes promptly', () => {
  const animation = new CameraTransition(), eye = { x: .34, y: 1.2, z: -.1 };
  animation.reset(cameraRig(3, eye));
  for (const mode of [5, 4, 1, 3, 0, 5]) {
    const before = animation.step(.18);
    animation.moveTo(cameraRig(mode, eye), 1.45);
    closeRig(animation.step(0), before);
  }
  closeRig(animation.step(1), cameraRig(5, eye));
});
