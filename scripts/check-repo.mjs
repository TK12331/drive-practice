// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 TK12331 — Drive Practice additions.
import { readFile, readdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = p => readFile(path.join(root, p), 'utf8');
const problems = [];
const required = ['README.md', 'README.zh-CN.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'AGENTS.md', 'LICENSE', 'NOTICE',
  'docs/development.md', '.github/workflows/ci.yml', '.github/workflows/pages.yml',
  'public/licenses/THIRD_PARTY_NOTICES.txt', 'public/licenses/Three.js-LICENSE.txt', 'public/assets/fonts/Manrope-OFL.txt'];
for (const p of required) try { await access(path.join(root, p)); } catch { problems.push(`Missing required file: ${p}`); }

for (const p of ['LICENSE', 'NOTICE']) {
  if ((await read(p)) !== (await read(`public/licenses/${p}`))) problems.push(`Browser ${p} drifted; run npm run sync:notices.`);
}
const notice = await read('NOTICE');
if (!notice.includes('Andrew Manuilov') || !notice.includes('andreashxc/park-shift-game') || !notice.includes('TK12331'))
  problems.push('NOTICE must retain upstream attribution and identify the derivative maintainer.');

const pkg = JSON.parse(await read('package.json')), lock = JSON.parse(await read('package-lock.json'));
if (pkg.license !== 'Apache-2.0') problems.push('Review the project license before changing package metadata.');
if (pkg.name !== lock.name || pkg.version !== lock.version || pkg.name !== lock.packages[''].name || pkg.version !== lock.packages[''].version)
  problems.push('Package and lockfile root metadata disagree.');
for (const [name, value] of [['package.json', pkg], ['package-lock.json', lock]])
  if (!value['x-modification-notice']) problems.push(`${name} needs its upstream-modification notice.`);
const inventory = JSON.parse(await read('third_party/npm-license-inventory.json'));
const recorded = new Set(inventory.map(p => `${p.name}@${p.version}`));
const installed = new Set(Object.entries(lock.packages).filter(([p, v]) => p && v.version)
  .map(([p, v]) => `${p.split('node_modules/').at(-1)}@${v.version}`));
for (const entry of installed) if (!recorded.has(entry)) problems.push(`License inventory missing ${entry}.`);
for (const entry of recorded) if (!installed.has(entry)) problems.push(`License inventory has stale ${entry}.`);

const markdown = (await readdir(root)).filter(p => p.endsWith('.md'));
markdown.push(...(await readdir(path.join(root, 'docs'))).filter(p => p.endsWith('.md')).map(p => `docs/${p}`));
markdown.push('.github/pull_request_template.md');
const slug = text => text.toLowerCase().replace(/<[^>]*>/g, '').replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, '').replace(/ /g, '-');
for (const doc of markdown) {
  const contents = await read(doc);
  for (const match of contents.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
    const href = match[1].trim().split(/\s+"/)[0].replace(/^<|>$/g, '');
    if (/^(https?:|mailto:|data:)/i.test(href)) continue;
    const [relative, fragment] = href.split('#');
    const target = relative ? path.resolve(root, path.dirname(doc), decodeURIComponent(relative)) : path.join(root, doc);
    try {
      await access(target);
      if (fragment && target.endsWith('.md')) {
        const headings = [...(await readFile(target, 'utf8')).matchAll(/^#{1,6}\s+(.+)$/gm)].map(m => slug(m[1].trim()));
        if (!headings.includes(decodeURIComponent(fragment))) problems.push(`${doc}: missing heading ${href}`);
      }
    } catch (error) {
      if (error.code === 'ENOENT') problems.push(`${doc}: missing local link ${href}`); else throw error;
    }
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
else console.log(`Repository checks passed: ${markdown.length} Markdown files, synchronized notices, ${recorded.size} dependency licenses.`);
