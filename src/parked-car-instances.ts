/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";
import type { ObstacleConfig } from "./data";

/** Static rows share geometry/materials and one draw per model part, rather than per car. */
export function instanceParkedCars(template: THREE.Group, cars: ObstacleConfig[], size: { width: number; length: number; height: number }): THREE.Group {
  const group = new THREE.Group(); group.name = "parked-car-instances";
  if (!cars.length) return group;
  template.updateMatrixWorld(true);
  const placement = new THREE.Object3D(), matrix = new THREE.Matrix4(), color = new THREE.Color();
  template.traverse(part => {
    if (!(part instanceof THREE.Mesh)) return;
    const instances = new THREE.InstancedMesh(part.geometry, part.material, cars.length);
    instances.castShadow = part.castShadow; instances.receiveShadow = part.receiveShadow;
    const painted = !Array.isArray(part.material) && part.material.userData.vehiclePaint;
    cars.forEach((car, index) => {
      placement.position.set(car.x, 0, car.z); placement.rotation.set(0, car.rotation ?? 0, 0);
      placement.scale.set(car.width / size.width, (car.height ?? size.height) / size.height, car.length / size.length);
      placement.updateMatrix(); matrix.multiplyMatrices(placement.matrix, part.matrixWorld);
      instances.setMatrixAt(index, matrix);
      if (painted) instances.setColorAt(index, color.set(car.color ?? 0x667275));
    });
    instances.computeBoundingSphere(); group.add(instances);
  });
  return group;
}
