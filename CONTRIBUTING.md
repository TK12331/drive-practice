<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Drive Practice documentation by TK12331. -->
# Contributing to Drive Practice

The current focus is dependable low-speed parking practice. New exercises should teach a clear observation or control skill. English and Chinese issues and pull requests are welcome.

## Getting started

Read [AGENTS.md](AGENTS.md) and the [implementation guide](docs/development.md), currently in Chinese. Discuss changes to physics, controls, calibration or exercise categories in an issue first. Small fixes can go directly to a PR.

Use Node.js 24 LTS (minimum 22.12):

```sh
npm ci
npm run dev -- --port 5173 --strictPort
npm test
```

`npm run test:unit` and `npm run check` provide faster feedback. Before submitting, run `npm test`, which also builds the app and verifies repository documentation, notices and the dependency-license inventory.

## Implementation contracts

- Separate simulation, rendering and input. Reuse the geometry/input modules; do not add a second motion model to guide lines or rendering.
- Preserve rear-axle motion, shared wheel placement, consistent units and full-size collision footprints. Cover changes to those contracts with meaningful regression tests.
- Generate markings, neighbors and parking checks from shared scene data. Difficulty comes from spatial constraints, not hidden handling changes.
- Q/E shortcuts use hard cuts. Preserve browser modifier shortcuts and clear held inputs on focus loss, settings and reset.
- Add user-visible text to both catalogs in `src/i18n.ts`. Keep the two READMEs aligned when public behavior changes; detailed implementation belongs in the existing development guide.
- Dispose scene-owned resources and instance buffers. Check repeated scene changes when adding graphics resources.
- Explain the value of new dependencies or large refactors before expanding scope.

For input, mirrors or camera changes, try the actual app as well as relevant automated checks. Record the browser/input device and reproduction steps; attach a screenshot or short clip when useful. Automated tests do not establish comfort or real-world transfer.

## Pull requests

Describe the concrete problem, resulting behavior and validation. Keep changes focused and state known limitations. Add meaningful regression tests for behavior that can be checked; do not add tests that merely repeat cosmetic implementation.

Update the READMEs/development guide when applicable. Add user-visible changes under **Unreleased** in [CHANGELOG.md](CHANGELOG.md). Unimplemented ideas belong in issues or the existing roadmap section, not in lists of shipped features.

## Attribution and assets

Contributions are submitted under this repository's [Apache-2.0 license](LICENSE), unless explicitly agreed otherwise. Preserve upstream notices. Upstream-derived files must retain prominent modification notices; new original files should identify their license and authorship. JSON metadata uses `x-modification-notice` where comments are unavailable.

Record the source/license of new assets and dependencies, retain required notices, and update the lockfile and [license inventory](third_party/npm-license-inventory.json) together. Do not bundle unlicensed tutorial images.

Root `NOTICE` and `LICENSE` are the canonical distribution notices. `npm run sync:notices` updates browser copies; repository checks reject drift. Git history alone does not replace modification notices.

## Maintainer release path

1. Align READMEs, the development guide and changelog with the actual implementation.
2. Run `npm test`; review changed files, screenshots, license inventory and notices.
3. Verify the build under its intended Pages base path, as described in the development guide.
4. Publish to the intended repository while retaining upstream history.
5. Tag/release only after verifying the target commit. Package version `0.1.0` does not mean a release is published.
6. Enable Pages, deploy and verify the actual URL before adding a demo link.

Use `origin` for this project and `upstream` for PARK / SHIFT. Confirm actual remote URLs before pushing. Do not add claims of publication or deployment without evidence.
