/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CARS } from '../src/data.ts';
import { trafficBody } from '../src/traffic-model.ts';
import { wheelLayout } from '../src/vehicle-kinematics.ts';

test('inset car keeps the training footprint and all four tire contact points', () => {
  const car = CARS[0], model = trafficBody(car), layout = wheelLayout(car);
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.x - car.width) < .001);
  assert.ok(Math.abs(size.z - car.length) < .001);
  for (const z of [layout.frontZ, layout.rearZ]) {
    for (const side of [-1, 1]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(side * layout.track / 2, -1, z), new THREE.Vector3(0, 1, 0));
      const nearest = ray.intersectObject(model)[0];
      assert.ok(nearest && Math.abs(nearest.point.y) < .001);
    }
  }
});
