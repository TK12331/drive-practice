/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARS } from '../src/data.ts';
import { advanceVehicle, wheelLayout, wheelSteerAngle, wheelTravelScale } from '../src/vehicle-kinematics.ts';

test('a fixed rear axle does not slip sideways during a low-speed turn', () => {
  const car = { wheelbase: 2.45 };
  const state = { x: 0, z: 0, heading: 0, speed: 1, steer: 35 * Math.PI / 180 };
  const before = { x: state.x, z: state.z - car.wheelbase / 2 };
  const dt = 1e-5;
  Object.assign(state, advanceVehicle(state, state.speed * dt, state.steer, car.wheelbase));
  const rearX = state.x - Math.sin(state.heading) * car.wheelbase / 2;
  const lateralVelocity = (rearX - before.x) / dt;
  assert.ok(Math.abs(lateralVelocity) < .001, `rear axle slides sideways at ${lateralVelocity.toFixed(3)} m/s while driving at 1 m/s`);
});

test('all actual tire contact centers roll along their wheel directions without lateral slip', () => {
  for (const car of CARS) {
    const layout = wheelLayout(car);
    assert.equal(layout.frontZ - layout.rearZ, car.wheelbase);
    assert.ok(layout.track / 2 + layout.wheelWidth / 2 <= car.width / 2 + 1e-10);
    for (const steer of [0, -.25, .25, car.maxSteer * Math.PI / 180, -car.maxSteer * Math.PI / 180]) {
      for (const travelSign of [1, -1]) {
        const dt = 1e-6;
        const next = advanceVehicle({ x: 0, z: 0, heading: 0 }, dt * travelSign, steer, car.wheelbase);
        for (const x of [-layout.track / 2, layout.track / 2]) {
          for (const z of [layout.rearZ, layout.frontZ]) {
            const front = z > 0;
            const angle = front ? wheelSteerAngle(steer, car.wheelbase, x) : 0;
            const vx = (next.x + Math.cos(next.heading) * x + Math.sin(next.heading) * z - x) / dt;
            const vz = (next.z - Math.sin(next.heading) * x + Math.cos(next.heading) * z - z) / dt;
            assert.ok(Math.abs(vx * Math.cos(angle) - vz * Math.sin(angle)) < 1e-5, `${car.id}: wheel slips sideways`);
            assert.ok(Math.abs(Math.hypot(vx, vz) - wheelTravelScale(steer, car.wheelbase, x, front)) < 1e-5);
          }
        }
      }
    }
  }
});

test('same steering and equal forward/reverse distance retrace every sampled point', () => {
  for (const car of CARS) {
    for (const steer of [0, 1e-10, -.35, .35, car.maxSteer * Math.PI / 180]) {
      let pose = { x: 4, z: -8, heading: .7 };
      const path = [pose];
      for (let i = 0; i < 100; i++) { pose = advanceVehicle(pose, .03, steer, car.wheelbase); path.push(pose); }
      for (let i = 99; i >= 0; i--) {
        pose = advanceVehicle(pose, -.03, steer, car.wheelbase);
        assert.ok(Math.hypot(pose.x - path[i].x, pose.z - path[i].z) < 1e-10);
        assert.ok(Math.abs(pose.heading - path[i].heading) < 1e-10);
      }
    }
  }
});

test('rear axle turning radius matches wheelbase / tan(steer), independent of step size', () => {
  for (const car of CARS) {
    const steer = car.maxSteer * Math.PI / 180;
    const radius = car.wheelbase / Math.tan(steer);
    let pose = { x: 0, z: 0, heading: 0 };
    for (let i = 0; i < 200; i++) {
      pose = advanceVehicle(pose, .025, steer, car.wheelbase);
      const rearX = pose.x - Math.sin(pose.heading) * car.wheelbase / 2;
      const rearZ = pose.z - Math.cos(pose.heading) * car.wheelbase / 2;
      assert.ok(Math.abs(Math.hypot(rearX - radius, rearZ + car.wheelbase / 2) - radius) < 1e-10);
    }
    const whole = advanceVehicle({ x: 0, z: 0, heading: 0 }, 5, steer, car.wheelbase);
    assert.ok(Math.hypot(pose.x - whole.x, pose.z - whole.z) < 1e-10);
    const angles = [wheelSteerAngle(steer, car.wheelbase, wheelLayout(car).track / 2), wheelSteerAngle(steer, car.wheelbase, -wheelLayout(car).track / 2)];
    assert.ok(angles[0] > steer && steer > angles[1], 'inner wheel turns more than outer wheel');
  }
});

test('reversing with opposite steering follows a continuous rear-axle trajectory', () => {
  const car = CARS[0], max = car.maxSteer * Math.PI / 180;
  let pose = { x: 4.55, z: 1.63, heading: Math.PI / 2 };
  let x = pose.x - Math.sin(pose.heading) * car.wheelbase / 2;
  let z = pose.z - Math.cos(pose.heading) * car.wheelbase / 2;
  let heading = pose.heading;
  for (const [distance, steer] of [[-3.333, -max], [-2.234, max]]) {
    pose = advanceVehicle(pose, distance, steer, car.wheelbase);
    const count = 10000, step = distance / count;
    for (let i = 0; i < count; i++) {
      x += step * Math.sin(heading);
      z += step * Math.cos(heading);
      heading += step * Math.tan(steer) / car.wheelbase;
    }
    const actualX = pose.x - Math.sin(pose.heading) * car.wheelbase / 2;
    const actualZ = pose.z - Math.cos(pose.heading) * car.wheelbase / 2;
    assert.ok(Math.hypot(actualX - x, actualZ - z) < .001, 'rear axle follows the integrated rolling constraint');
    assert.ok(Math.abs(pose.heading - heading) < 1e-9);
  }
});
