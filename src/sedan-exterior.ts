/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CarConfig } from "./data";
import { cabinGeometry } from "./driver-view.ts";
import { wheelLayout } from "./vehicle-kinematics.ts";

type Point = [number, number, number];
type Surface = (u: number, v: number) => Point;
interface Finish {
  paint: THREE.Material;
  trim: THREE.Material;
  window: THREE.Material;
  silver: THREE.Material;
  light: THREE.Material;
  tail: THREE.Material;
  plate: THREE.Material;
}

/** Sample smoothly shaded panels from shared seams. Positive Z points to the bonnet. */
export function addSedanExterior(group: THREE.Group, car: CarConfig, finish: Finish, detailed: boolean, estate = false) {
  const { paint, trim, window, silver, light, tail, plate } = finish;
  const c = cabinGeometry(car), wheels = wheelLayout(car);
  // Parked estates share the sedan footprint. Only the rear cabin changes.
  if (estate) {
    c.cPillarZ = -car.length * .448;
    c.roofRearZ = -car.length * .373;
  }
  const panels = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const w = car.width / 2, l = car.length / 2;
  const { lerp, smoothstep } = THREE.MathUtils;
  function panel(material: THREE.Material, columns: number, rows: number, surface: Surface, flip = false, bonnet = false) {
    const points: number[] = [], indices: number[] = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
      points.push(...surface(i / columns, j / rows));
      if (!i || !j) continue;
      const d = j * (columns + 1) + i, b = d - columns - 1;
      if (flip) indices.push(b - 1, d, b, b - 1, d - 1, d);
      else indices.push(b - 1, b, d, b - 1, d, d - 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    if (bonnet) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = mesh.userData.cockpitVisible = true;
      group.add(mesh);
    } else {
      if (!panels.has(material)) panels.set(material, []);
      panels.get(material)!.push(geometry);
    }
  }

  const endZ = l - .17;
  const overhang = (z: number) => {
    const base = z > 0 ? c.aPillarZ : c.cPillarZ;
    return Math.max(0, (Math.abs(z) - Math.abs(base)) / (endZ - Math.abs(base)));
  };
  const edge = (z: number) => .91 - .025*z - .092*overhang(z) + .034*Math.sin(Math.PI*overhang(z));
  const half = (z: number) => w - .04 - .058 * overhang(z);
  const waist = (v: number) => .036 * Math.sin(Math.PI * v) - .042 * (1 - v) ** 3;
  const end = (s: number, u: number, v: number, lift = 0): Point => {
    const x = u * (half(s * endZ) + waist(v));
    const y = lerp(.32, edge(s * endZ), v) + .026 * v * (1 - u * u);
    const z = endZ + (.147 - .065 * (1 - v) ** 3 + .008 * Math.sin(v * 3.8)) * (1 - u ** 2);
    return [x, y, s * (z + lift)];
  };
  for (const s of [-1, 1]) {
    const front = s > 0;
    // The same end surface drives the paint, light lenses and inlaid trim.
    panel(paint, 24, 9, (u, v) => end(s, 2*u-1, v), !front);
    const band = (mat: THREE.Material, a: number, b: number, y: number, h: number, lift: number, sweep = 0) =>
      panel(mat, 16, 2, (u, v) => {
        const t = lerp(a, b, u);
        return end(s, t, y + v*h + sweep*t*t, lift);
      }, !front);
    band(trim, -.91, .91, .01, .14, .004, .085);
    band(silver, -.84, .84, .14, .016, .007, .085);
    if (front) {
      band(trim, -.54, .54, .19, estate ? .57 : .4, .004, .07);
      for (let i = 0; i < (estate ? 6 : 4); i++) band(silver, -.5, .5, .24 + .09*i, .012, .009, .07);
    } else {
      band(trim, -.975, .975, .62, .15, .004, .068);
      band(tail, -.96, .96, .715, .026, .008, .068);
      band(silver, -.065, .065, .54, .026, .006);
    }
    for (const sign of [-1, 1]) {
      const left = sign < 0 ? -.975 : .39, right = sign < 0 ? -.39 : .975;
      band(trim, left, right, .595, .19, .006, .105);
      band(front ? light : tail, left, right, .695, .042, .011, .105);
      band(front ? light : tail, left+.065, right-.065, .615, .022, .012, .105);
      if (!front) band(tail, sign < 0 ? -.87 : .68, sign < 0 ? -.68 : .87, .245, .045, .009);
    }
    band(trim, -.295, .295, .19, .275, .011);
    band(plate, -.263, .263, .22, .213, .015);

    // Arch cutouts follow the same axle centres as the rolling tyre meshes.
    const flank: Surface = (u, v) => {
      const z = lerp(-endZ, endZ, u);
      const distance = Math.abs(z) - car.wheelbase / 2;
      const opening = Math.sqrt(Math.max(0, (wheels.radius + .04) ** 2 - distance ** 2));
      const top = edge(z);
      const y = lerp(opening ? wheels.radius + opening : .32, top, v);
      const t = (y - .32) / (top - .32);
      const shoulder = .013 * smoothstep(t, .5, .85) * (1 - smoothstep(t, .85, 1));
      return [s * (half(z) + waist(t) + shoulder * Math.sin(Math.PI*u)), y, z];
    };
    panel(paint, detailed ? 112 : 64, 12, flank, front);
    for (const seam of [-.94, c.bPillarZ, .93]) {
      panel(trim, 1, 8, (u, v) => {
        const [x, y, z] = flank(.5 + (seam + .007*u) / (2*endZ), v);
        return [x+s*.004, y, z];
      }, front);
    }
    for (const handle of [-.81, .06]) {
      panel(silver, 5, 2, (u,v) => {
        const [x,y,z] = flank(.5 + (handle + .18*u)/(2*endZ), .76 + v*.05);
        return [s*Math.min(w, Math.abs(x)+.004+.008*Math.sin(Math.PI*u)),y,z];
      }, front);
    }
    const baseZ = front ? c.aPillarZ : c.cPillarZ;
    const roofZ = front ? c.roofFrontZ : c.roofRearZ;
    panel(paint, 22, 10, (u, v) => {
      const t = 2*u-1;
      const [x,y,z] = end(s,t,1);
      const width = half(baseZ);
      return [lerp(t*width,x,v),lerp(edge(baseZ)+.04*(1-t*t),y,v)+.034*Math.sin(v*Math.PI),lerp(baseZ,z,v)];
    }, front, front);

    const canopy: Surface = (u,v) => {
      const t = 2*u-1;
      const width = lerp(half(baseZ), .66, v);
      const bow = (1-t*t);
      return [width*t, lerp(edge(baseZ)+.04*bow, c.roofY-.053+.055*bow, v)+.052*Math.sin(Math.PI*v),
        lerp(baseZ,roofZ,v)+s*.044*bow*Math.sin(Math.PI*v)];
    };
    for (const [a,b,material] of [[0,.073,paint],[.073,.927,window],[.927,1,paint]] as const) {
      panel(material, material === window ? 18 : 3, 10, (u,v) => canopy(lerp(a,b,u),v), !front);
    }
    const sideGlass: Surface = (u,v) => {
      const z = lerp(lerp(c.cPillarZ,c.roofRearZ,v),lerp(c.aPillarZ,c.roofFrontZ,v),u);
      const bottom = lerp(c.cPillarZ,c.aPillarZ,u);
      return [s*lerp(half(bottom),.66,v),lerp(edge(bottom),c.roofY-.053+.035*Math.sin(Math.PI*u),v)+.052*Math.sin(Math.PI*v),z];
    };
    if (estate) {
      panel(trim, 4, 7, (u,v) => {
        const [x,y,z] = sideGlass(.29 + u*.027, v);
        return [x+s*.006,y,z];
      }, front);
    }
    for (const [a,b,material] of [[0,.12,paint],[.12,.51,window],[.51,.56,trim],[.56,.955,window],[.955,1,paint]] as const) {
      panel(material, 8, 9, (u,v) => sideGlass(lerp(a,b,u),v), front);
    }
    panel(silver, 20, 1, (u,v) => {
      const [x,y,z] = sideGlass(u,v*.033);
      return [x+s*.004,y,z];
    }, front);
  }
  panel(paint, 18, 16, (u,v) => {
    const t = 2*u-1;
    return [.66*t, c.roofY-.053+.055*(1-t*t)+.035*Math.sin(Math.PI*v),lerp(c.roofRearZ,c.roofFrontZ,v)];
  }, true);
  // Share one draw per finish; keep the bonnet separate for the cockpit.
  for (const [material, parts] of panels) {
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = material === paint;
    group.add(mesh);
  }
}
