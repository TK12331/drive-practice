/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { configureSideMirror, MirrorView, MIRROR_HORIZONTAL_FOV, MIRROR_NORMAL_TILT, MIRROR_PARKING_TILT, MIRROR_HEIGHT_EXTENSION, mirrorTiltPreference } from '../src/side-mirrors.ts';
import { wheelLayout } from '../src/vehicle-kinematics.ts';
import { CARS } from '../src/data.ts';

const car = { width: 1.8, length: 4.5, height: 1.5 };
test('left and right mirrors cover their own rear quarter with the car at the inner edge', () => {
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? 1 : -1;
    const view = new MirrorView();
    const camera = view.camera;
    configureSideMirror(camera, side, { x: 0, z: 0, heading: 0 }, car, 1.75);
    assert.equal(Math.sign(camera.position.x), sign);
    const flank = new THREE.Vector3(sign * car.width / 2, .7, -1.6).project(camera);
    const outside = new THREE.Vector3(sign * 3, .1, -5).project(camera);
    assert.ok(flank.x * view.quad.scale.x * sign > 0, `${side}: car flank must appear at the inner screen edge`);
    assert.ok(outside.x * view.quad.scale.x * sign < 0, `${side}: outer rear quarter must appear at outer edge`);
    assert.ok(Math.abs(outside.x) < 1 && Math.abs(outside.y) < 1);
    assert.equal(view.quad.scale.x, -1, 'reflect the rendered image exactly once');
    assert.ok(camera.projectionMatrix.elements[0] > 0, 'scene camera must preserve normal face culling');
    configureSideMirror(camera, side, { x: 0, z: 0, heading: 0 }, car, 1.75);
    assert.equal(view.quad.scale.x, -1, 'successive frames must not alternate reflection');
    view.dispose();
  }
});

test('rear wheel reference fits both mirrors, and parking tilt includes its contact area', () => {
  for (const vehicle of CARS) {
    const layout = wheelLayout(vehicle);
    for (const side of ['left', 'right']) {
      const sign = side === 'left' ? 1 : -1;
      for (const tilt of [MIRROR_NORMAL_TILT, MIRROR_PARKING_TILT]) {
        const camera = new THREE.PerspectiveCamera();
        configureSideMirror(camera, side, { x: 0, z: 0, heading: 0 }, vehicle, 1.75, tilt);
        const hub = new THREE.Vector3(sign * vehicle.width / 2, layout.radius, layout.rearZ).project(camera);
        assert.ok(Math.abs(hub.x) < .9 && Math.abs(hub.y) < .9, `${vehicle.id}/${side}: rear wheel must be framed`);
        if (tilt === MIRROR_PARKING_TILT) {
          const contact = new THREE.Vector3(sign * vehicle.width / 2, .03, layout.rearZ).project(camera);
          assert.ok(Math.abs(contact.x) < .95 && Math.abs(contact.y) < .95, `${vehicle.id}/${side}: contact area must be visible`);
        }
      }
    }
  }
});

test('older mirror settings preserve preset choice with wider rearward framing', () => {
  assert.equal(mirrorTiltPreference(8, undefined), MIRROR_NORMAL_TILT);
  assert.equal(mirrorTiltPreference(20, undefined), MIRROR_PARKING_TILT);
  assert.equal(mirrorTiltPreference(24, undefined), MIRROR_PARKING_TILT);
  assert.equal(mirrorTiltPreference(20, 2), MIRROR_NORMAL_TILT);
  assert.equal(mirrorTiltPreference(26, 2), MIRROR_PARKING_TILT);
  assert.equal(mirrorTiltPreference(13, 3), MIRROR_NORMAL_TILT);
  assert.equal(mirrorTiltPreference(17, 3), MIRROR_PARKING_TILT);
});

test('wider mirror preserves the rearward horizon and a fixed horizontal field across panel sizes', () => {
  for (const originalAspect of [1.3, 1.75, 2.2]) {
    const aspect = originalAspect / MIRROR_HEIGHT_EXTENSION;
    const camera = new THREE.PerspectiveCamera();
    configureSideMirror(camera, 'left', { x: 0, z: 0, heading: 0 }, car, aspect);
    const horizontal = THREE.MathUtils.radToDeg(2 * Math.atan(1 / camera.projectionMatrix.elements[0]));
    assert.ok(Math.abs(horizontal - MIRROR_HORIZONTAL_FOV) < 1e-8);
    const rearHorizon = new THREE.Vector3(2, camera.position.y, -10).project(camera);
    assert.ok(Math.abs(rearHorizon.x) < 1 && Math.abs(rearHorizon.y) < 1, 'normal framing must retain the rearward eye-height view');
  }
});

test('10% lower extension preserves framing, and parking tilt frames the complete rear tire', () => {
  const originalAspect = 1.75;
  for (const vehicle of CARS) for (const side of ['left', 'right']) {
    const camera = new THREE.PerspectiveCamera();
    configureSideMirror(camera, side, { x: 0, z: 0, heading: 0 }, vehicle, originalAspect / MIRROR_HEIGHT_EXTENSION);
    const original = camera.clone();
    original.clearViewOffset();
    original.aspect = originalAspect;
    original.updateProjectionMatrix();
    const sign = side === 'left' ? 1 : -1;
    const landmark = new THREE.Vector3(sign * 2, 1, -5);
    const before = landmark.clone().project(original);
    const after = landmark.clone().project(camera);
    assert.ok(Math.abs(before.x - after.x) < 1e-8, 'horizontal position unchanged');
    assert.ok(Math.abs((1 - before.y) - (1 - after.y) * MIRROR_HEIGHT_EXTENSION) < 1e-8, 'distance from top unchanged in pixels');
    // The user reduced the extension from 35% to 10%; full-wheel viewing uses the parking preset.
    configureSideMirror(camera, side, { x: 0, z: 0, heading: 0 }, vehicle, originalAspect / MIRROR_HEIGHT_EXTENSION, MIRROR_PARKING_TILT);
    const layout = wheelLayout(vehicle);
    for (let i = 0; i < 32; i++) {
      const angle = i * Math.PI / 16;
      const tire = new THREE.Vector3(sign * vehicle.width / 2,
        layout.radius * (1 + Math.sin(angle)), layout.rearZ + layout.radius * Math.cos(angle)).project(camera);
      assert.ok(Math.abs(tire.x) < .98 && Math.abs(tire.y) < .95, `${vehicle.id}/${side}: full tire outline fits`);
    }
  }
});

test('a numbered landmark projects identically when car and landmark rotate and translate together', () => {
  for (const side of ['left', 'right']) {
    const camera = new THREE.PerspectiveCamera(46, 1.75, .08, 90);
    const sign = side === 'left' ? 1 : -1;
    const local = new THREE.Vector3(sign * 3, .1, -5);
    configureSideMirror(camera, side, { x: 0, z: 0, heading: 0 }, car, 1.75);
    const before = local.clone().project(camera);
    for (const heading of [Math.PI / 2, Math.PI, -.7]) {
      const point = local.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), heading).add(new THREE.Vector3(8, 0, -3));
      configureSideMirror(camera, side, { x: 8, z: -3, heading }, car, 1.75);
      assert.ok(before.distanceTo(point.project(camera)) < 1e-8);
    }
  }
});
