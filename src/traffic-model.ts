/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";
import type { CarConfig } from "./data";
import { cabinGeometry } from "./driver-view.ts";
import { wheelLayout } from "./vehicle-kinematics.ts";
import { carShadow } from "./daylight.ts";

/** One shared rolling mesh per wheel. Cylinder caps use radial UVs; the tread
 * samples the dark outer edge so the spokes never wrap around the tyre. */
export function rollingWheel(radius: number, width: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#101317";
  ctx.fillRect(0, 0, 128, 128);
  ctx.translate(64, 64);
  function disc(r: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }
  disc(56, "#1e2125"); disc(54, "#131518");
  disc(41, "#b4bec8"); disc(37, "#272a30");
  ctx.fillStyle = "#cdd3da";
  for (let i = 0; i < 10; i++) {
    ctx.rotate(Math.PI / 5);
    ctx.fillRect(-3, 8, 6, 31);
  }
  disc(13, "#838b94"); disc(8, "#32363d");
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const geometry = new THREE.CylinderGeometry(radius, radius, width, 24);
  const uv = geometry.getAttribute("uv"), normal = geometry.getAttribute("normal");
  for (let i = 0; i < uv.count; i++) if (Math.abs(normal.getY(i)) < .5) uv.setXY(i, .01, .01);
  const wheel = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map }));
  wheel.rotation.z = Math.PI / 2;
  return wheel;
}

// Neighbouring cars and the narrow reflected flank need the same silhouette,
// but not separate draw calls for each lamp, wheel, door and trim piece.
export function trafficModel(car: CarConfig, paint = 0xffffff) {
  const group = trafficBody(car, paint);
  group.add(carShadow(car.width, car.length));
  return group;
}

export function trafficBody(car: CarConfig, paint = 0xffffff) {
  const group = new THREE.Group();
  const cabin = cabinGeometry(car), wheel = wheelLayout(car);
  // Leave room for the tyres and lamp lenses within the configured envelope.
  const w = car.width / 2 - .004, l = car.length / 2 - .006;
  const body = surfaces(), details = surfaces();
  type Point = [number, number, number];
  function surfaces() {
    const points: number[] = [], colors: number[] = [];
    const tone = new THREE.Color();
    return {
      face(a: Point, b: Point, c: Point, d: Point, color: number) {
        tone.set(color);
        for (const p of c === d ? [a, b, c] : [a, b, c, a, c, d]) {
          points.push(...p);
          colors.push(tone.r, tone.g, tone.b);
        }
      },
      mesh(color: number) {
        const geom = new THREE.BufferGeometry();
        geom.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
        geom.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        geom.computeVertexNormals();
        return new THREE.Mesh(geom, new THREE.MeshLambertMaterial({ color, vertexColors: true, side: THREE.DoubleSide }));
      },
    };
  }
  const white = 0xffffff, dark = 0x141b25, glass = 0x263e54;
  const belt = cabin.greenhouseBottom;
  const base = cabin.greenhouseWidth / 2, top = base * .92;
  const roof = cabin.roofY;
  const front = cabin.aPillarZ, rear = cabin.cPillarZ;
  const rf = cabin.roofFrontZ, rr = cabin.roofRearZ;
  body.face([-top, roof, rr], [-top, roof, rf], [top, roof, rf], [top, roof, rr], white);
  details.face([-w, .34, -l+.1], [w, .34, -l+.1], [w, .34, l-.1], [-w, .34, l-.1], dark);
  details.face([-.39, .5, l+.002], [.39, .5, l+.002], [.39, .7, l+.002], [-.39, .7, l+.002], dark);
  for (const side of [-1, 1]) {
    const x = side * w, z = side * l;
    const end = side > 0 ? front : rear, edge = side > 0 ? rf : rr;
    details.face([-base, belt, end], [base, belt, end], [top, roof, edge], [-top, roof, edge], glass);
    details.face([side*base, belt, rear], [side*base, belt, front], [side*top, roof, rf], [side*top, roof, rr], glass);
    const pillar = cabin.bPillarZ;
    details.face([side*(base+.005), belt, pillar-.05], [side*(base+.005), belt, pillar+.05],
      [side*(top+.005), roof, pillar+.05], [side*(top+.005), roof, pillar-.05], dark);
    body.face([-w, belt, end], [w, belt, end], [w, .85, z-side*.1], [-w, .85, z-side*.1], white);
    body.face([-w, .85, z-side*.1], [w, .85, z-side*.1], [w-.09, .79, z], [.09-w, .79, z], white);
    body.face([-w+.09, .79, z], [w-.09, .79, z], [w-.09, .34, z], [.09-w, .34, z], 0xeaeaea);
    body.face([x, .34, -l+.1], [x, .85, -l+.1], [x, .85, l-.1], [x, .34, l-.1], 0xdfdfdf);
    body.face([x, .85, -l+.1], [x, belt, rear], [x, belt, front], [x, .85, l-.1], white);
    body.face([side*base, belt, rear], [side*base, belt, front], [x, belt, front], [x, belt, rear], white);
    for (const sign of [-1, 1]) {
      const corner = sign * (w - .09);
      body.face([sign*w, .34, z-side*.1], [sign*w, .85, z-side*.1], [corner, .79, z], [corner, .34, z], white);
      const lamp = z + side * .006;
      details.face([corner, .78, lamp], [corner, .69, lamp], [corner*.5, .69, lamp], [corner*.5, .78, lamp], side>0?0xf7fbff:0xff203a);
    }
    const bumper = z + side * .005;
    details.face([-.68, .38, bumper], [.68, .38, bumper], [.68, .47, bumper], [-.68, .47, bumper], dark);
    details.face([-.22, .53, bumper], [.22, .53, bumper], [.22, .65, bumper], [-.22, .65, bumper], 0xe9ebed);
    for (const axle of [wheel.frontZ, wheel.rearZ]) {
      const rim = (i: number, radius: number, inset = 0): Point => {
        const a = i * Math.PI / 8;
        return [x + side * (.004 - inset), wheel.radius + Math.cos(a) * radius, axle + Math.sin(a) * radius];
      };
      for (let i = 0; i < 16; i++) {
        const r = wheel.radius;
        details.face(rim(i, r), rim(i+1, r), rim(i+1, r, wheel.wheelWidth), rim(i, r, wheel.wheelWidth), 0x10141a);
        details.face(rim(i, r), rim(i+1, r), rim(i+1, r*.61), rim(i, r*.61), 0x151820);
        details.face(rim(i, r*.61), rim(i+1, r*.61), rim(i+1, r*.2), rim(i, r*.2), i%2 ? 0x596473 : 0xc2ccd3);
        const center = rim(i, 0);
        details.face(rim(i, r*.2), rim(i+1, r*.2), center, center, dark);
      }
    }
  }
  const shell = body.mesh(paint);
  shell.material.userData.vehiclePaint = true;
  group.add(shell, details.mesh(white));
  return group;
}
