# Dashboard regression checks

Run from the repository root with the project's existing development dependencies.
`npm test` builds the production bundle before importing it. It includes the
registration, TypeScript declaration, generated dashboard and layout checks in
`tests/phase0.test.mjs`. The expected declarations and generated examples in
`contracts.json` are review inputs. Inspect any differences before changing them.

```sh
npm run typecheck
npm test
npm run test:browser
node tests/refactor/check-guards.mjs
python -B tests/refactor/test_backend.py -v
```

The smoke test uses Chrome or Chromium. Set `CHROME_PATH` if needed. The guard
test mutates disposable copies of the source. The Python suite uses the standard
library and substitutes the Home Assistant APIs in memory.

## Comparing a type-only change

The optional browser checks require an existing Playwright installation and
Chromium. Set `PLAYWRIGHT_MODULE` to the absolute path of a compatible Playwright
package if it is outside Node's module search path. Use the same computer, fonts,
browser version and scaling for both runs. Keep evidence outside the repository.
Each output directory or file must be new and its parent must already exist.

With the baseline source built, run the following commands. For this extraction
the baseline with all test scripts is `ec3a4ba`.

```sh
node tests/refactor/interactions.mjs
node tests/refactor/elements.mjs
node tests/refactor/visual.mjs ../baseline
node tests/refactor/effects.mjs ../baseline-effects.json
```

Build the candidate with `npm test` and repeat the comparison.

```sh
node tests/refactor/interactions.mjs
node tests/refactor/elements.mjs
node tests/refactor/visual.mjs ../candidate ../baseline
node tests/refactor/effects.mjs ../candidate-effects.json ../baseline-effects.json
```

## Comparing different builds

The default visual check requires identical bundle hashes. To compare builds
whose code has moved, run both captures with `--unversioned`. This loads the
same unversioned URL style as the integration, checks the visible `cache local`
label and records each actual bundle hash in its own `visual.json`. Verify both
hashes against their respective builds. The versioned browser tests still check
the visible build identifier separately.

```sh
node tests/refactor/visual.mjs --unversioned ../before
# Build the candidate before running the comparison.
node tests/refactor/visual.mjs --unversioned ../after ../before
```

Both modes require identical PNG hashes, computed layout, visibility and
browser version. Capture timings are recorded separately. The
effects comparison checks the order of requests and simulated state after
success, denial, partial failure and rollback. All browser requests in these
four checks are intercepted, and camera images, devices and services are synthetic.

`elements.mjs` exercises the registered runtime elements in separate browser
pages. It checks light and temperature controls, native and custom card adapters,
camera recovery, menu sizing and visibility, voice call tracking and header
actions. Its simulated camera clock, image completions and intercom events let
the checks cover timing and cleanup without calling real devices.

## Limits of this evidence

These tests preserve some known behavior, including duplicate strategy listings
for different module URLs, retained event listeners and an unconditional dashboard
write during simulated setup. A passing comparison does not establish that these
behaviors are safe. Testing initial setup, restart with populated data and real
permission enforcement requires a disposable Home Assistant instance. Physical
Echo Show 5 and 8 streaming, touch, presentation and recovery still need separate
verification. Never use a live dashboard to test a potential overwrite.
