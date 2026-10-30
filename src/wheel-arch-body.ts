/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";

/** A continuous body side with open wheel arches, rather than a solid box covering the tires. */
export function wheelArchBody(width: number, length: number, bottom: number, top: number,
  wheelbase: number, wheelRadius: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const half = length / 2, archRadius = wheelRadius + .065;
  const angle = Math.asin(THREE.MathUtils.clamp((bottom - wheelRadius) / archRadius, -1, 1));
  const reach = Math.sqrt(Math.max(0, archRadius ** 2 - (bottom - wheelRadius) ** 2));
  shape.moveTo(-half, bottom);
  for (const center of [-wheelbase / 2, wheelbase / 2]) {
    shape.lineTo(center - reach, bottom);
    shape.absarc(center, wheelRadius, archRadius, Math.PI - angle, angle, true);
  }
  shape.lineTo(half, bottom);
  shape.lineTo(half, top - .07);
  shape.quadraticCurveTo(half, top, half - .09, top);
  shape.lineTo(-half + .09, top);
  shape.quadraticCurveTo(-half, top, -half, top - .07);
  shape.closePath();
  const depth = width - .04;
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, steps: 1, curveSegments: 16, bevelEnabled: true,
    bevelThickness: .02, bevelSize: .02, bevelSegments: 2,
  });
  // Profile X is longitudinal; extrusion Z becomes vehicle X after rotation.
  geometry.rotateY(Math.PI / 2);
  geometry.translate(-depth / 2, 0, 0);
  return geometry;
}
