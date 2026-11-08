/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCheckpoint, checkpointState, checkpointIsClear, parseCheckpoint } from '../src/practice-checkpoint.ts';

const context = { car: 'sedan', scene: 'parallel', space: 'restricted' };
const pose = { x: 3, z: -2, heading: .75, steer: -.25, gear: -1, speed: -2, hold: 1, parked: true };

test('a checkpoint survives serialization, owns its pose and restores a stopped practice state', () => {
  const source = { ...pose };
  const saved = createCheckpoint(context, source);
  source.x = 20;
  assert.equal(saved.pose.x, pose.x);
  assert.equal('speed' in saved.pose, false);
  assert.deepEqual(parseCheckpoint(JSON.stringify(saved)), saved);
  assert.deepEqual(checkpointState(saved), { x: 3, z: -2, heading: .75, steer: -.25, gear: -1, speed: 0, hold: 0, parked: false });
  const restored = checkpointState(saved);
  restored.x = 0;
  assert.equal(saved.pose.x, 3);
});

test('a saved position occupied after a layout change is not restored inside a car', () => {
  const occupied = createCheckpoint(context, { ...pose, x: .75, z: 3.95, heading: Math.PI / 2 });
  assert.equal(checkpointIsClear(occupied), false);
  const clear = createCheckpoint(context, { ...pose, x: 0, z: 0, heading: Math.PI / 2 });
  assert.equal(checkpointIsClear(clear), true);
});

test('malformed or incompatible saved checkpoints cannot restore invalid vehicle state', () => {
  const valid = createCheckpoint(context, pose);
  for (const patch of [
    { version: 2 }, { car: 'missing' }, { scene: 'missing' }, { space: 'night' },
    { pose: { ...pose, x: 100 } }, { pose: { ...pose, gear: 0 } },
    { pose: { ...pose, z: '2' } }, { pose: { ...pose, steer: 2 } },
    { pose: { ...pose, heading: null } },
  ]) assert.equal(parseCheckpoint(JSON.stringify({ ...valid, ...patch })), null);
  for (const raw of [null, '', '{', '{}', 'null', '[]']) assert.equal(parseCheckpoint(raw), null);
});
