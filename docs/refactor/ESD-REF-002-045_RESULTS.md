# ESD-REF-002-045 — End-to-end validation

## Scope

Task 045 was run against the unchanged task-044 candidate. No source, UI/CSS, bundle, resource, package, or configuration change was needed. HA111 was the only live deployment target; no publishing was performed.

## Regression evidence

- `npm run typecheck`: PASS.
- `npm test`: PASS, 38 tests.
- `npm run test:browser`: PASS — fresh builder registration and Call chooser.
- Guard suite: PASS (all expected mutation guards rejected).
- Backend integration suite: PASS, 6 tests.
- The complete task-044 browser matrix remains the candidate evidence: 108 screenshots, computed styles, layout, visibility, and 45-width sweep all exactly matched the approved baseline; CSS, draft/save, fields, gestures, grid, holder, items, styles, and strict holder-action checks all passed.
- The candidate hash is unchanged at `6a7a9ef3e9ff7ce72bc3bbc35dc9b0eff2ff593723e27792f8e4616aaa6d44d9`.

## HA111 and rollback evidence

- Local `dist`, custom-component, and dashboard-repository bundles all have the candidate hash above.
- HA111 returned HTTP 200 and the same candidate hash for both versioned resources and both unversioned resource routes.
- The live browser showed the Echo Show Dash Builder sidebar entry, workspace navigation, populated 24-camera menu, preview controls, and deployment entry. The resource page showed both approved resource URLs with `?v=6a7a9ef3`.
- The prior rollback manifest remains available for HA111 and covers the integration bundle, development bundle, community bundle, compressed community bundle, and six prior HTTP checks. No rollback bytes were changed during this task.

## Open evidence

The isolated disposable Home Assistant instance and physical Show 5/Show 8 touch, streaming, presentation, and readback checks were not available in this environment. Long-running real-device behavior, streamed assignment, and physical readback therefore remain open rather than being inferred from synthetic browser or live-dashboard evidence. Independent Auditor review also remains open.

## Outcome

All available end-to-end, regression, visual, integration, packaging, live-resource, and rollback checks are consistent with the approved candidate. No drift from the previously identified anomaly was observed.
