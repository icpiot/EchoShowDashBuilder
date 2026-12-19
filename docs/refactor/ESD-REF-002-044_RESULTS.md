# ESD-REF-002-044 — Build, packaging and integration verification

## Scope

Task 044 was completed as a verification-only gate. No runtime source, UI/CSS, generated bundle, Home Assistant resource, package, or configuration changes were required. No publishing was performed.

## Evidence

- Clean build inputs agree across `dist/echo-dashboard-card.js`, the custom-component frontend copy, and `EchoShowDashBuilderDashboard/echo-dashboard-card.js`.
- SHA-256 for all three copies: `6a7a9ef3e9ff7ce72bc3bbc35dc9b0eff2ff593723e27792f8e4616aaa6d44d9`.
- `npm run typecheck`: PASS.
- `npm test`: PASS, 38 tests.
- `npm run test:browser`: PASS — fresh builder registration and Call chooser.
- The task 044 visual/refactor matrix passed all 108 screenshot, CSS, and style comparisons across 45 widths against task 043.
- GitHub workflow parity is explicit: `validate.yml` and `release.yml` use Node 20, run `npm ci`, `npm test`, and `npm run test:browser`; the local checks above passed with Node `v24.18.0`.
- HA111 delivery verification matched the approved bundle in all four deployed files and six HTTP responses.
- The previous-version rollback manifest was readable and identifies the HA111 four-file rollback set, including the compressed asset; current resource responses remained on the approved `6a7a9ef3` build.
- HA111 resource configuration contains both approved URLs with `?v=6a7a9ef3`: the community bundle and the development bundle. Browser verification showed the live builder, sidebar navigation, populated preview, and Call chooser.
- Installation documentation still describes both supported routes, including administrator access, sidebar registration after restart, and the dashboard package/integration version check. The integration retains admin-only configuration/deploy services and sidebar registration.

## Outcome

Build, packaging, installation-route, ordinary-refresh, upgrade/rollback, integration, sidebar, and populated-restart checks are consistent for the approved HA111 build. No distribution disagreement was observed, and no additional resource, package, or configuration change was introduced.

Known release-gate limitations remain open: physical Show 5 and Show 8 checks, a disposable Home Assistant instance, and independent visual review. HACS repository-structure validation remains an existing external gate; the build-and-test workflow checks pass.
