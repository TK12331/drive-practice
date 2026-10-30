// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 TK12331 — Drive Practice additions.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
await mkdir(new URL('public/licenses/', root), { recursive: true });
for (const name of ['LICENSE', 'NOTICE']) {
  const contents = await readFile(new URL(name, root));
  const destination = new URL(`public/licenses/${name}`, root);
  let old;
  try { old = await readFile(destination); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (!old?.equals(contents)) await writeFile(destination, contents);
}
console.log(`Browser LICENSE/NOTICE synchronized from ${fileURLToPath(root)}.`);
