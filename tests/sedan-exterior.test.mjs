/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CARS } from '../src/data.ts';
import { addSedanExterior } from '../src/sedan-exterior.ts';
import { wheelLayout } from '../src/vehicle-kinematics.ts';

test('exterior variants stay inside the training envelope and leave the tyre arches open', () => {
  const car = CARS[0], wheels = wheelLayout(car);
  const finish = Object.fromEntries(['paint','trim','window','silver','light','tail','plate']
    .map(name => [name, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })]));
  for (const estate of [false,true]) for (const high of [false,true]) {
    const body = new THREE.Group();
    addSedanExterior(body, car, finish, high, estate);
    const box = new THREE.Box3().setFromObject(body);
    for (const p of [box.min, box.max]) {
      assert.ok(Math.abs(p.x) <= car.width/2 + .001, 'body width: '+p.x);
      assert.ok(Math.abs(p.z) <= car.length/2 + .001);
      assert.ok(p.y <= car.height && p.y > 0);
    }
    assert.ok(box.max.z > car.length/2 - .04 && box.min.z < -car.length/2 + .04);
    for (const side of [-1,1]) for (const z of [wheels.frontZ, wheels.rearZ]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(side*2, wheels.radius, z), new THREE.Vector3(-side,0,0));
      assert.equal(ray.intersectObject(body).length, 0);
    }
    const visible = body.children.filter(part => part.userData.cockpitVisible);
    const hood = new THREE.Raycaster(new THREE.Vector3(0, 2, 1.7), new THREE.Vector3(0,-1,0));
    assert.ok(hood.intersectObjects(visible).length > 0);
    assert.ok(visible.every(mesh => mesh.geometry.boundingBox.min.z > 0));
  }
});
