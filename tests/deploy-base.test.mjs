// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 TK12331 — Drive Practice additions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deploymentBase } from '../scripts/deploy-base.mjs';

test('local and CI builds stay at root; Pages follows the destination repository', () => {
  assert.equal(deploymentBase({}), '/');
  assert.equal(deploymentBase({ GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: 'TK12331/drive-practice' }), '/');
  assert.equal(deploymentBase({ DEPLOY_TARGET: 'github-pages', GITHUB_REPOSITORY: 'TK12331/drive-practice' }), '/drive-practice/');
  assert.equal(deploymentBase({ DEPLOY_TARGET: 'github-pages', GITHUB_REPOSITORY: 'someone/custom-fork' }), '/custom-fork/');
  assert.equal(deploymentBase({ DEPLOY_TARGET: 'github-pages', GITHUB_REPOSITORY: 'Someone/someone.github.io' }), '/');
});
test('explicit paths support custom domains and malformed deployment configuration fails clearly', () => {
  assert.equal(deploymentBase({ DEPLOY_TARGET: 'github-pages', BASE_PATH: '/' }), '/');
  assert.equal(deploymentBase({ BASE_PATH: '/practice/' }), '/practice/');
  for (const BASE_PATH of ['relative/', '/missing-trailing', '//external/', '/a?b/', '/a\\b/'])
    assert.throws(() => deploymentBase({ BASE_PATH }));
  assert.throws(() => deploymentBase({ DEPLOY_TARGET: 'github-pages' }));
});
