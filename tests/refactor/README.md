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
node tests/refactor/visual.mjs ../baseline
node tests/refactor/effects.mjs ../baseline-effects.json
```

Build the candidate with `npm test` and repeat the comparison.

```sh
node tests/refactor/interactions.mjs
node tests/refactor/visual.mjs ../candidate ../baseline
node tests/refactor/effects.mjs ../candidate-effects.json ../baseline-effects.json
```

The visual comparison requires identical bundle and PNG hashes, computed layout,
visibility and browser version. Capture timings are recorded separately. The
effects comparison checks the order of requests and simulated state after
success, denial, partial failure and rollback. All browser requests in these
three checks are intercepted, and camera images, devices and services are synthetic.

## Limits of this evidence

These tests preserve some known behavior, including duplicate strategy listings
for different module URLs, retained event listeners and an unconditional dashboard
write during simulated setup. A passing comparison does not establish that these
behaviors are safe. Testing initial setup, restart with populated data and real
permission enforcement requires a disposable Home Assistant instance. Physical
Echo Show 5 and 8 streaming, touch, presentation and recovery still need separate
verification. Never use a live dashboard to test a potential overwrite.
