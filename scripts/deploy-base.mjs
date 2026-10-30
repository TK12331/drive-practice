// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 TK12331 — Drive Practice additions.
export function deploymentBase(env = process.env) {
  const override = env.BASE_PATH?.trim();
  if (override) {
    if (!override.startsWith('/') || !override.endsWith('/') || override.startsWith('//') || /[?#\\]/.test(override))
      throw new Error('BASE_PATH must be an absolute URL path with leading/trailing slashes, e.g. / or /drive-practice/.');
    return override;
  }
  if (env.DEPLOY_TARGET !== 'github-pages') return '/';
  const [owner, name, extra] = (env.GITHUB_REPOSITORY ?? '').split('/');
  if (!owner || !name || extra) throw new Error('GitHub Pages builds require GITHUB_REPOSITORY=owner/repo or an explicit BASE_PATH.');
  return name.toLowerCase() === `${owner.toLowerCase()}.github.io` ? '/' : `/${name}/`;
}
