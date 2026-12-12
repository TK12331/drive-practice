/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { configureSideMirror, MirrorView, MIRROR_HORIZONTAL_FOV, MIRROR_HEIGHT_EXTENSION } from '../src/side-mirrors.ts';
import { wheelLayout } from '../src/vehicle-kinematics.ts';
import { CARS } from '../src/data.ts';

const car = { width: 1.8, length: 4.5, height: 1.5 };
test('a stationary mirror reuses its image but still composites it; pose, resize and scene changes refresh it', () => {
  const view = new MirrorView(), scene = new THREE.Scene();
  let renders = 0, composites = 0;
  const renderer = {
    getPixelRatio: () => 1, setScissorTest() {}, setScissor() {}, setViewport() {}, setRenderTarget() {},
    render(s) { if (s === scene) renders++; else composites++; },
  };
  const draw = (key, width = 240) => view.render(renderer, scene, 0, 0, width, 130, key);
  draw('a'); draw('a');
  assert.equal(renders, 1);
  assert.equal(composites, 2);
  draw('b'); draw('b', 250);
  view.invalidate();
  draw('b', 250);
  assert.equal(renders, 4);
  view.dispose();
});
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

test('rear wheel reference fits both fixed-angle mirrors', () => {
  for (const vehicle of CARS) for (const side of ['left', 'right']) {
    const camera = new THREE.PerspectiveCamera(), layout = wheelLayout(vehicle);
    const sign = side === 'left' ? 1 : -1;
    configureSideMirror(camera, side, { x: 0, z: 0, heading: 0 }, vehicle, 1.75);
    const hub = new THREE.Vector3(sign * vehicle.width / 2, layout.radius, layout.rearZ).project(camera);
    assert.ok(Math.abs(hub.x) < .9 && Math.abs(hub.y) < .9);
  }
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

test('10% lower extension preserves the original framing', () => {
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
