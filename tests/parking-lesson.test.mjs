/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CARS, createTrainingScene } from '../src/data.ts';
import { footprintsOverlap, rectangleCorners } from '../src/spatial.ts';
import { LESSON_MAP_X_SCALE, advancePlayback, drillCue, lessonCursor, togglePlayback, nextLessonStep, reverseBayLesson, reverseBayReferences, sampleLesson, sceneLesson } from '../src/parking-lesson.ts';
import { configureSideMirror } from '../src/side-mirrors.ts';
import { cabinGeometry } from '../src/driver-view.ts';

test('a paused diagram transfers its exact pose, holds at the change of direction and resumes', () => {
  const lesson = sceneLesson('training');
  const cursor = { ...lessonCursor(), rate: .5, progress: .5 };
  advancePlayback(cursor, lesson, 1);
  assert.equal(cursor.progress, .5);
  togglePlayback(cursor, lesson);
  advancePlayback(cursor, lesson, lesson.segments[0].duration / 2);
  assert.equal(cursor.progress, 1);
  advancePlayback(cursor, lesson, .3);
  assert.equal(cursor.step, 0);
  advancePlayback(cursor, lesson, .6);
  assert.equal(cursor.step, 1);
  assert.equal(cursor.progress, 0);
});

test('repeat and one-step playback stay on the selected correction', () => {
  const lesson = sceneLesson('parallel', 'restricted');
  const cursor = { ...lessonCursor(4), playing: true, mode: 'repeat' };
  advancePlayback(cursor, lesson, 100);
  advancePlayback(cursor, lesson, 1);
  assert.equal(cursor.step, 4);
  assert.equal(cursor.progress, 0);
  cursor.mode = 'step';
  advancePlayback(cursor, lesson, 100);
  assert.equal(cursor.playing, false);
  togglePlayback(cursor, lesson);
  assert.equal(cursor.progress, 0);
  assert.equal(cursor.step, 4);
});

test('every drill requires moving to its endpoint and stopping with the correct heading', () => {
  for (const args of [['training'], ['training','restricted'], ['parallel'], ['parallel','restricted'], ['parallel','normal','claim']]) {
    for (const segment of sceneLesson(...args).segments) {
      const start = segment.points[0], end = segment.points.at(-1);
      assert.equal(drillCue(segment, start, 0), 'drive');
      assert.equal(drillCue(segment, start, -start.gear), 'direction');
      assert.equal(drillCue(segment, end, start.gear), 'stop');
      assert.equal(drillCue(segment, {...end, heading:end.heading+.3}, 0), 'angle');
      assert.equal(drillCue(segment, end, 0), 'complete');
    }
  }
});
import { advanceVehicle, wheelLayout } from '../src/vehicle-kinematics.ts';
import { wheelArchBody } from '../src/wheel-arch-body.ts';
import { contourSedanBody } from '../src/car-shape.ts';

test('every illustrated approach starts parallel to its aisle', () => {
  for (const scene of ['training', 'parallel']) for (const space of ['normal', 'restricted']) {
    const lesson = sceneLesson(scene, space);
    const expected = Math.PI / 2;
    const first = lesson.segments[0];
    for (const p of first.points) {
      assert.ok(Math.abs(Math.atan2(Math.sin(p.heading - expected), Math.cos(p.heading - expected))) < 1e-8,
        `${scene}/${space}: approach must be aligned with the aisle`);
    }
  }
});

test('parallel example shows the left rear wheel cross the bay line during countersteering', () => {
  const car = CARS[0], wheels = wheelLayout(car);
  for (const space of ['normal', 'restricted']) {
    const lesson = sceneLesson('parallel', space), level = createTrainingScene('parallel', space);
    const line = level.zone.z - level.zone.width / 2;
    const leftRear = p => p.z - Math.sin(p.heading) * wheels.track / 2 - Math.cos(p.heading) * car.wheelbase / 2;
    const countersteer = lesson.segments[2];
    assert.ok(leftRear(countersteer.points[0]) < line, `${space}: left rear wheel starts outside`);
    assert.ok(leftRear(countersteer.points.at(-1)) > line, `${space}: left rear wheel enters the bay`);
  }
  const limited = sceneLesson('parallel', 'restricted').segments[2];
  const end = limited.points.at(-1);
  assert.ok(Math.abs(end.heading - Math.PI / 2) < 30 * Math.PI / 180, 'the restricted example continues reversing toward alignment');
});

test('plan view preserves the driver-relative sides and shows the right-side bay above a leftward car', () => {
  const map = ({ x, z }) => ({ x: LESSON_MAP_X_SCALE * x, y: -z });
  for (const scene of ['training', 'parallel']) for (const space of ['normal', 'restricted']) {
    const lesson = sceneLesson(scene, space), bay = createTrainingScene(scene, space).zone;
    const pose = lesson.segments[0].points.at(-1);
    const center = map(pose), front = map({ x: pose.x + Math.sin(pose.heading), z: pose.z + Math.cos(pose.heading) });
    const left = map({ x: pose.x + Math.cos(pose.heading), z: pose.z - Math.sin(pose.heading) });
    const target = map(bay);
    assert.ok(front.x < center.x, `${space}: car points left on the page`);
    assert.ok(target.y < center.y, `${space}: bay is above the car`);
    assert.ok(left.y > center.y, `${space}: driver's left side is below the left-facing car`);
  }
});

test('parallel practice starts near the front car and countersteers after the rear enters the bay', () => {
  for (const space of ['normal', 'restricted']) {
    const level = createTrainingScene('parallel', space), lesson = sceneLesson('parallel', space);
    const start = lesson.start;
    const bayOnRight = (level.zone.x - start.x) * Math.cos(start.heading) - (level.zone.z - start.z) * Math.sin(start.heading);
    assert.ok(bayOnRight < 0, `${space}: bay should be on the right`);
    const reverse = lesson.segments.filter(s => s.points[0].gear < 0);
    assert.ok(reverse.length >= 2, `${space}: expected turn and countersteer`);
    assert.ok(reverse[0].points[0].steer < 0, `${space}: right lock`);
    assert.ok(reverse[1].points[0].steer > 0, `${space}: left lock`);
    const turn = lesson.segments[0].points.at(-1), firstReverse = reverse[0].points.at(-1);
    const frontCar = level.obstacles.filter(o => o.kind === 'car' && o.x > 0).sort((a, b) => a.x - b.x)[0];
    const frontCarRear = frontCar.x - frontCar.length / 2;
    assert.ok(Math.abs(turn.x - CARS[0].wheelbase / 2 - frontCarRear) < .4, `${space}: rear axle near the front car's rear`);
    const mirrorX = turn.x + CARS[0].length * .18;
    const frontCarPillarX = frontCar.x + cabinGeometry(CARS[0]).bPillarZ;
    assert.ok(Math.abs(mirrorX - frontCarPillarX) < .3, `${space}: mirror near front car B-pillar`);
    const rearZ = firstReverse.z - Math.cos(firstReverse.heading) * CARS[0].length / 2;
    assert.ok(rearZ > level.zone.z - level.zone.width / 2, `${space}: rear has entered the bay`);
    assert.equal(nextLessonStep(lesson, 1, firstReverse, -.5, false), 1, 'stop before countersteering');
    assert.equal(nextLessonStep(lesson, 1, firstReverse, 0, false), 2);
  }
});

test('parallel demonstration stays out of the neighboring occupied parking bays', () => {
  for (const space of ['normal', 'restricted']) {
    const car = CARS[0], level = createTrainingScene('parallel', space), lesson = sceneLesson('parallel', space);
    const neighbors = level.bays.filter(bay => bay.x !== level.zone.x || bay.z !== level.zone.z);
    for (const [step, segment] of lesson.segments.entries()) for (const pose of segment.points) {
      for (const bay of neighbors) {
        assert.equal(footprintsOverlap({ ...pose, rotation: pose.heading, width: car.width + .1, length: car.length + .1 }, bay), false,
          `${space}: step ${step + 1} leaves less than 0.05 m around neighboring bay at x=${bay.x}`);
      }
    }
  }
});

test('the rear car front is in the left mirror at the countersteering point', () => {
  for (const space of ['normal', 'restricted']) {
    const car = CARS[0], level = createTrainingScene('parallel', space), lesson = sceneLesson('parallel', space);
    const end = lesson.segments[1].points.at(-1);
    const rear = level.obstacles.filter(o => o.kind === 'car' && o.x < 0).sort((a, b) => b.x - a.x)[0];
    for (const tilt of [13]) {
      const camera = new THREE.PerspectiveCamera();
      configureSideMirror(camera, 'left', end, car, 1.75 / 1.1);
      for (const z of [rear.z - rear.width / 2, rear.z + rear.width / 2]) for (const y of [.45, 1]) {
        const point = new THREE.Vector3(rear.x + rear.length / 2, y, z).project(camera);
        assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && point.z > 0 && point.z < 1, `${space}: rear car front in mirror`);
      }
    }
  }
});

test('the restricted left mirror can see the upper outline of the rear car past the actual car body', () => {
  const car = CARS[0], level = createTrainingScene('parallel', 'restricted');
  const pose = sceneLesson('parallel', 'restricted').segments[1].points.at(-1);
  const rear = level.obstacles.filter(o => o.kind === 'car' && o.x < 0).sort((a, b) => b.x - a.x)[0];
  const camera = new THREE.PerspectiveCamera();
  configureSideMirror(camera, 'left', pose, car, 1.75 / 1.1);
  const group = new THREE.Group(), material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const length = car.length * .94;
  const original = wheelArchBody(car.width, length, .5, .94, car.wheelbase, wheelLayout(car).radius);
  const geometry = new TessellateModifier(.3, 4).modify(original);
  contourSedanBody(geometry, length, .5, .94, cabinGeometry(car));
  group.add(new THREE.Mesh(geometry, material));
  const trunk = new THREE.Mesh(new RoundedBoxGeometry(car.width * .88, .15, car.length * .18, 4, .055), material);
  trunk.position.set(0, .88, -car.length * .5 + car.length * .18 * .56);
  group.add(trunk);
  group.position.set(pose.x, 0, pose.z); group.rotation.y = pose.heading; group.updateMatrixWorld(true);
  for (const z of [rear.z - .85, rear.z + .85]) {
    const target = new THREE.Vector3(rear.x + rear.length / 2, .9, z);
    const projected = target.clone().project(camera);
    assert.ok(Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1 && projected.z < 1);
    const ray = new THREE.Raycaster(camera.position, target.clone().sub(camera.position).normalize(), 0, camera.position.distanceTo(target) - .01);
    assert.equal(ray.intersectObject(group, true).length, 0, 'rear-car outline is not obscured by the modeled body');
  }
  geometry.dispose(); original.dispose(); trunk.geometry.dispose(); material.dispose();
});

test('every scene demonstration follows the actual car geometry without collisions and ends in its bay', () => {
  const car = CARS[0];
  for (const id of ['training', 'parallel']) for (const space of ['normal', 'restricted']) {
    const level = createTrainingScene(id, space), lesson = sceneLesson(id, space);
    assert.ok(lesson.segments[1].points[0].steer < 0, `${id}/${space}: initial turn is toward the right-side bay`);
    for (const [index, segment] of lesson.segments.entries()) {
      if (index) {
        const previous = lesson.segments[index - 1].points.at(-1), first = segment.points[0];
        assert.ok(Math.hypot(previous.x - first.x, previous.z - first.z) < 1e-8, `${id}: segment continuity`);
        assert.ok(Math.abs(previous.heading - first.heading) < 1e-8, `${id}: heading continuity`);
      }
      for (const pose of segment.points) for (const obstacle of level.obstacles) {
        assert.equal(footprintsOverlap({ ...pose, rotation: pose.heading, width: car.width, length: car.length }, obstacle), false, `${id}/${space}: ${obstacle.kind}`);
      }
    }
    const pose = lesson.segments.at(-1).points.at(-1), zone = level.zone;
    for (const corner of rectangleCorners(pose.x, pose.z, pose.heading, car.width, car.length)) {
      const x = corner.x - zone.x, z = corner.z - zone.z;
      assert.ok(Math.abs(x * Math.cos(zone.rotation) - z * Math.sin(zone.rotation)) <= zone.width / 2 - .06, `${id}: width`);
      assert.ok(Math.abs(x * Math.sin(zone.rotation) + z * Math.cos(zone.rotation)) <= zone.length / 2 - .06, `${id}: length`);
    }
    assert.equal(nextLessonStep(lesson, lesson.segments.length - 1, pose, 0, true), lesson.segments.length);
  }
});

test('example uses the real vehicle and scene geometry without collisions and ends inside the bay', () => {
  const car = CARS[0], level = createTrainingScene('training', 'normal');
  const lesson = reverseBayLesson(car.wheelbase, level.zone);
  for (const [index, segment] of lesson.segments.entries()) {
    assert.deepEqual(sampleLesson(segment, 0), segment.points[0]);
    assert.deepEqual(sampleLesson(segment, 1), segment.points.at(-1));
    if (index) {
      const previous = lesson.segments[index - 1].points.at(-1), first = segment.points[0];
      assert.ok(Math.hypot(previous.x - first.x, previous.z - first.z) < 1e-8);
      assert.ok(Math.abs(previous.heading - first.heading) < 1e-8);
    }
    for (const pose of segment.points) for (const obstacle of level.obstacles) {
      const footprint = { ...pose, rotation: pose.heading, width: car.width, length: car.length };
      assert.equal(footprintsOverlap(footprint, obstacle), false, `example intersects ${obstacle.kind}`);
    }
  }
  const end = lesson.segments.at(-1).points.at(-1), zone = level.zone;
  for (const corner of rectangleCorners(end.x, end.z, end.heading, car.width, car.length)) {
    const dx = corner.x - zone.x, dz = corner.z - zone.z;
    assert.ok(Math.abs(dx * Math.cos(zone.rotation) - dz * Math.sin(zone.rotation)) <= zone.width / 2 - .06);
    assert.ok(Math.abs(dx * Math.sin(zone.rotation) + dz * Math.cos(zone.rotation)) <= zone.length / 2 - .06);
  }
});

test('guide advances only at a matching position and heading and reports parking', () => {
  const lesson = reverseBayLesson(CARS[0].wheelbase, createTrainingScene('training').zone);
  const first = lesson.segments[0].points.at(-1), second = lesson.segments[1].points.at(-1);
  assert.equal(nextLessonStep(lesson, 0, first, 1, false), 0, 'stop at the turn-in point');
  assert.equal(nextLessonStep(lesson, 0, { ...first, z: first.z + 2 }, 0, false), 0, 'not at the point');
  assert.equal(nextLessonStep(lesson, 0, { ...first, heading: first.heading + .5 }, 0, false), 0, 'wrong orientation');
  assert.equal(nextLessonStep(lesson, 0, first, 0, false), 1);
  assert.equal(nextLessonStep(lesson, 1, second, -.3, false), 2);
  assert.equal(nextLessonStep(lesson, 2, second, 0, false), 2);
  assert.equal(nextLessonStep(lesson, 2, second, 0, true), 3);
});

test('restricted parallel practice requires stopping close to each short correction before changing gear', () => {
  const lesson = sceneLesson('parallel', 'restricted');
  const beforeForward = lesson.segments[2].points.at(-1);
  assert.equal(lesson.segments[3].points[0].gear, 1);
  assert.equal(nextLessonStep(lesson, 2, beforeForward, -.5, false), 2);
  assert.equal(nextLessonStep(lesson, 2, { ...beforeForward, x: beforeForward.x + .4 }, 0, false), 2);
  assert.equal(nextLessonStep(lesson, 2, beforeForward, 0, false), 3);
  assert.equal(nextLessonStep(lesson, 2, beforeForward, 0, true), 3, 'a parked signal must not skip the forward correction');
  assert.equal(nextLessonStep(lesson, 3, beforeForward, 0, true), 3, 'correction remains active until its target');
  const shortForward = lesson.segments[3], almostStart = sampleLesson(shortForward, .3);
  assert.equal(nextLessonStep(lesson, 3, almostStart, 0, false), 3, 'do not skip most of a short forward maneuver');
});

test('illustrated reference distances match the stop position and scene geometry', () => {
  const car = CARS[0], level = createTrainingScene('training');
  const ref = reverseBayReferences(reverseBayLesson(car.wheelbase, level.zone), car, level.zone);
  assert.ok(Math.abs(ref.lateralGap - 2.7) < .01);
  assert.ok(Math.abs(ref.lateralGap / car.width - 1.5) < .01);
  assert.ok(Math.abs(ref.passedDistance - 1.83) < .01);
  assert.ok(Math.abs(ref.passedDistance / car.length - .4) < .02);
});

test('restricted parallel finishes with a straight forward move to balance both end gaps', () => {
  const level = createTrainingScene('parallel', 'restricted'), lesson = sceneLesson('parallel', 'restricted');
  const last = lesson.segments.at(-1), start = last.points[0], end = last.points.at(-1);
  assert.equal(start.gear, 1);
  assert.ok(last.points.every(p => p.steer === 0));
  assert.ok(end.x - start.x > .3 && end.x - start.x < .5);
  assert.ok(Math.abs(end.x - level.zone.x) < .01);
  const step = lesson.segments.length - 1;
  assert.equal(nextLessonStep(lesson, step - 1, start, 0, true), step, 'parking detection must not skip the last forward adjustment');
  assert.equal(nextLessonStep(lesson, step, sampleLesson(last, .5), 0, true), step, 'finish near the centered target, not halfway through');
  assert.equal(nextLessonStep(lesson, step, end, 0, true), lesson.segments.length);
});

test('forward-entry parallel example uses continuous vehicle arcs and clears all obstacles', () => {
  const car = CARS[0], level = createTrainingScene('parallel', 'normal');
  const lesson = sceneLesson('parallel', 'normal', 'claim');
  assert.equal(lesson.variant, 'claim');
  assert.deepEqual(lesson.segments.map(s => s.points[0].gear), [1, 1, 1, -1, -1]);
  assert.deepEqual(lesson.segments.map(s => Math.sign(s.points[0].steer)), [0, -1, 1, 0, 1]);
  const rear = level.obstacles.filter(o => o.kind === 'car' && o.x < 0).sort((a,b) => b.x-a.x)[0];
  const turn = lesson.segments[0].points.at(-1);
  assert.ok(Math.abs(turn.x + cabinGeometry(car).eyeZ - (rear.x + rear.length/2)) < .1);
  for (const [i, segment] of lesson.segments.entries()) {
    if (i) {
      const prior = lesson.segments[i-1].points.at(-1), first = segment.points[0];
      assert.ok(Math.hypot(first.x-prior.x, first.z-prior.z, first.heading-prior.heading) < 1e-8);
    }
    for (const [j, pose] of segment.points.entries()) {
      for (const obstacle of level.obstacles) assert.equal(footprintsOverlap({ ...pose, rotation: pose.heading,
        width: car.width+.16, length: car.length+.16 }, obstacle), false, `step ${i+1}: ${obstacle.kind}`);
      if (j && pose.steer) {
        const prior=segment.points[j-1], distance=(pose.heading-prior.heading)*car.wheelbase/Math.tan(pose.steer);
        const expected=advanceVehicle(prior,distance,pose.steer,car.wheelbase);
        assert.ok(Math.hypot(expected.x-pose.x,expected.z-pose.z)<1e-8);
      }
    }
  }
  const finish=lesson.segments.at(-1).points.at(-1), zone=level.zone;
  for (const corner of rectangleCorners(finish.x,finish.z,finish.heading,car.width,car.length)) {
    assert.ok(Math.abs(corner.x-zone.x)<zone.length/2-.06);
    assert.ok(Math.abs(corner.z-zone.z)<zone.width/2-.06);
  }
  assert.ok(Math.hypot(finish.x-zone.x,finish.z-zone.z)<1e-6);
  const reverseStart=lesson.segments[2].points.at(-1);
  assert.equal(nextLessonStep(lesson,2,reverseStart,1,false),2);
  assert.equal(nextLessonStep(lesson,2,reverseStart,0,false),3);
});

test('forward-entry selection cannot replace restricted-space or perpendicular routes', () => {
  assert.deepEqual(sceneLesson('parallel','restricted','claim'),sceneLesson('parallel','restricted'));
  assert.deepEqual(sceneLesson('training','normal','claim'),sceneLesson('training','normal'));
});
