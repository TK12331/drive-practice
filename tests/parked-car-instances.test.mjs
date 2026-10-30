/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { instanceParkedCars } from '../src/parked-car-instances.ts';
import { disposeSceneResources } from '../src/scene-resources.ts';

test('static cars keep shared geometry, per-car placement/color and release instance buffers', () => {
  const template = new THREE.Group(), pivot = new THREE.Group();
  pivot.position.set(.4, .3, 1);
  const geometry = new THREE.BoxGeometry(), material = new THREE.MeshStandardMaterial();
  material.userData.vehiclePaint = true;
  pivot.add(new THREE.Mesh(geometry, material)); template.add(pivot);
  const cars = [
    { kind: 'car', x: 3, z: 5, rotation: 0, width: 2, length: 4, height: 1.5, color: 0xff0000 },
    { kind: 'car', x: -2, z: 4, rotation: Math.PI / 2, width: 2, length: 4, height: 1.5, color: 0x0000ff },
  ];
  const group = instanceParkedCars(template, cars, { width: 2, length: 4, height: 1.5 });
  const batch = group.children[0];
  assert.equal(group.children.length, 1, 'one draw for this part regardless of car count');
  assert.equal(batch.geometry, geometry);
  assert.equal(batch.count, 2);
  const matrix = new THREE.Matrix4(), center = new THREE.Vector3(), color = new THREE.Color();
  batch.getMatrixAt(1, matrix); center.setFromMatrixPosition(matrix);
  assert.ok(center.distanceTo(new THREE.Vector3(-1, .3, 3.6)) < 1e-6);
  batch.getColorAt(1, color); assert.equal(color.getHex(), 0x0000ff);
  let freed = 0; batch.addEventListener('dispose', () => freed++);
  const scene = new THREE.Scene(); scene.add(group);
  disposeSceneResources(scene); disposeSceneResources(scene);
  assert.equal(freed, 1);
});
