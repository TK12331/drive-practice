/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CARS } from '../src/data.ts';
import { cabinGeometry, driverEyeLocal, driverViewPose } from '../src/driver-view.ts';

test('both driver positions fit the shared cabin and see the physical bonnet in the lower field of view', () => {
  for (const car of CARS) {
    const cabin = cabinGeometry(car);
    const projected = [];
    for (const side of ['left', 'right']) {
      const eye = driverEyeLocal(car, side);
      assert.ok(Math.abs(eye.x) < cabin.greenhouseWidth / 2);
      assert.ok(eye.z < cabin.greenhouseZ + cabin.greenhouseLength / 2);
      assert.ok(eye.y > cabin.hoodTop + .15 && eye.y < cabin.roofY);
      const view = driverViewPose(car, side, { x: 0, z: 0, heading: 0 });
      const camera = new THREE.PerspectiveCamera(68, 16 / 9, .1, 100);
      camera.position.set(view.eye.x, view.eye.y, view.eye.z);
      camera.lookAt(view.target.x, view.target.y, view.target.z);
      camera.updateMatrixWorld(true);
      const bonnet = new THREE.Vector3(0, cabin.hoodTop, cabin.hoodZ).project(camera);
      assert.ok(bonnet.y < 0 && bonnet.y > -.85 && Math.abs(bonnet.x) < 1, `${car.id}/${side}: bonnet should remain visible above lower HUD`);
      assert.equal(Math.sign(bonnet.x), side === 'left' ? 1 : -1, 'bonnet parallax must reflect actual seat position');
      projected.push(bonnet);
    }
    assert.ok(Math.abs(projected[0].x + projected[1].x) < 1e-8);
    assert.ok(Math.abs(projected[0].y - projected[1].y) < 1e-8);
  }
});

test('driver eye and forward sight line remain rigidly attached as the car turns', () => {
  for (const car of CARS) {
    for (const side of ['left', 'right']) {
      const local = driverEyeLocal(car, side);
      for (const heading of [0, Math.PI / 2, Math.PI, -.7]) {
        const view = driverViewPose(car, side, { x: 7, z: -3, heading });
        const expected = new THREE.Vector3(local.x, local.y, local.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), heading).add(new THREE.Vector3(7, 0, -3));
        assert.ok(expected.distanceTo(new THREE.Vector3(view.eye.x, view.eye.y, view.eye.z)) < 1e-8);
        assert.ok(Math.abs(view.target.x - view.eye.x - Math.sin(heading) * 10) < 1e-8);
        assert.ok(Math.abs(view.target.z - view.eye.z - Math.cos(heading) * 10) < 1e-8);
      }
    }
  }
});
