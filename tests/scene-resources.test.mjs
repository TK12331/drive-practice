/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { disposeSceneResources } from '../src/scene-resources.ts';

test('reset frees shared geometry, materials, textures and shadow targets once', () => {
  const scene = new THREE.Scene();
  const geometry = new THREE.BoxGeometry();
  const texture = new THREE.Texture();
  const material = new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture });
  scene.background = texture;
  scene.environment = texture;
  scene.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, [material, material]));
  const light = new THREE.DirectionalLight();
  light.shadow.map = new THREE.WebGLRenderTarget(16, 16);
  scene.add(light);
  const counts = { geometry: 0, texture: 0, material: 0, shadow: 0 };
  geometry.addEventListener('dispose', () => counts.geometry++);
  material.addEventListener('dispose', () => counts.material++);
  texture.addEventListener('dispose', () => counts.texture++);
  light.shadow.map.addEventListener('dispose', () => counts.shadow++);
  disposeSceneResources(scene);
  disposeSceneResources(scene);
  assert.deepEqual(counts, { geometry: 1, texture: 1, material: 1, shadow: 1 });
  assert.equal(scene.children.length, 0);
  assert.equal(scene.background, null);
  assert.equal(scene.environment, null);
});

test('repeated scene rebuilds leave no outstanding owned geometry, line material or texture', () => {
  const scene = new THREE.Scene();
  let outstanding = 0;
  for (let i = 0; i < 20; i++) {
    disposeSceneResources(scene);
    assert.equal(outstanding, 0);
    const geometry = new THREE.BufferGeometry();
    const material = new THREE.LineBasicMaterial();
    for (const resource of [geometry, material]) {
      outstanding++;
      resource.addEventListener('dispose', () => outstanding--);
    }
    scene.add(new THREE.Line(geometry, material));
  }
  disposeSceneResources(scene);
  assert.equal(outstanding, 0);
});
