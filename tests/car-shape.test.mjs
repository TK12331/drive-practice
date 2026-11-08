/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { wheelArchBody } from '../src/wheel-arch-body.ts';
import { CARS } from '../src/data.ts';
import { cabinGeometry } from '../src/driver-view.ts';
import { contourSedanBody, pillarGeometry, roofHeightAt, slopeHood } from '../src/car-shape.ts';

test('bonnet is above the underlying body shell across its visible surface', () => {
  const car = CARS[0], cabin = cabinGeometry(car), length = car.length * .94;
  const original = wheelArchBody(car.width, length, .5, .94, car.wheelbase, .31);
  const geometry = new TessellateModifier(.3, 4).modify(original);
  contourSedanBody(geometry, length, .5, .94, cabin);
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const body = new THREE.Mesh(geometry, material);
  const hoodGeometry = new RoundedBoxGeometry(car.width * .9, cabin.hoodThickness, cabin.hoodLength, 4, .065);
  slopeHood(hoodGeometry, cabin.hoodLength);
  const hood = new THREE.Mesh(hoodGeometry, material);
  hood.position.set(0, cabin.hoodTop - cabin.hoodThickness / 2, cabin.hoodZ);
  hood.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  for (const x of [-.5, 0, .5]) for (const z of [1.2, 1.4, 1.6, 1.8, 2]) {
    ray.set(new THREE.Vector3(x, 3, z), new THREE.Vector3(0, -1, 0));
    const shellHit = ray.intersectObject(body)[0], hoodHit = ray.intersectObject(hood)[0];
    assert.ok(shellHit && hoodHit);
    assert.ok(hoodHit.point.y > shellHit.point.y + .01,
      `body shell covers bonnet at ${x},${z}: shell=${shellHit.point.y.toFixed(3)}, bonnet=${hoodHit.point.y.toFixed(3)}`);
  }
  original.dispose(); geometry.dispose(); hoodGeometry.dispose(); material.dispose();
});

test('sloped bonnet retains continuous normals across adjoining triangles', () => {
  for (const segments of [2, 4]) {
    const car = CARS[0], cabin = cabinGeometry(car);
    const geometry = new RoundedBoxGeometry(car.width * .9, cabin.hoodThickness, cabin.hoodLength, segments, .065);
    slopeHood(geometry, cabin.hoodLength);
    const positions = geometry.getAttribute('position'), normals = geometry.getAttribute('normal'), shared = new Map();
    let joined = 0;
    for (let i = 0; i < positions.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(positions, i);
      const key = p.toArray().map(v => Math.round(v * 1e6)).join(',');
      const n = new THREE.Vector3().fromBufferAttribute(normals, i);
      if (shared.has(key)) {
        joined++;
        assert.ok(n.dot(shared.get(key)) > .9999, 'shared surface must not have a triangular lighting seam');
      } else shared.set(key, n);
    }
    assert.ok(joined > 100);
    geometry.dispose();
  }
});

test('solid window pillars meet the shared roof profile and have outward-facing caps', () => {
  for (const car of CARS) {
    const cabin = cabinGeometry(car);
    for (const side of [-1, 1]) for (const z of [cabin.aPillarZ, cabin.bPillarZ, cabin.cPillarZ]) {
      const geometry = pillarGeometry(cabin, side, z);
      const topZ = z === cabin.aPillarZ ? cabin.roofFrontZ : z === cabin.cPillarZ ? cabin.roofRearZ : z;
      geometry.computeBoundingBox();
      assert.ok(Math.abs(geometry.boundingBox.min.y - cabin.greenhouseBottom) < 1e-6);
      assert.ok(Math.abs(geometry.boundingBox.max.y - roofHeightAt(cabin, topZ)) < 1e-6);
      assert.equal(geometry.index.count, 36);
      // Signed volume is positive only when the closed solid is wound outward.
      const positions = geometry.getAttribute('position');
      let volume = 0;
      for (let i = 0; i < geometry.index.count; i += 3) {
        const [a,b,c] = [0,1,2].map(j => geometry.index.getX(i + j));
        volume += positions.getX(a) * (positions.getY(b)*positions.getZ(c)-positions.getZ(b)*positions.getY(c))
          + positions.getY(a) * (positions.getZ(b)*positions.getX(c)-positions.getX(b)*positions.getZ(c))
          + positions.getZ(a) * (positions.getX(b)*positions.getY(c)-positions.getY(b)*positions.getX(c));
      }
      assert.ok(volume > 0, 'pillar must be visible from outside the solid');
      geometry.dispose();
    }
  }
});
