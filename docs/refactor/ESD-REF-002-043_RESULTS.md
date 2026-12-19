# ESD-REF-002-043 · Orchestration and maintainability audit

Task 043 is an audit gate. No runtime, UI, CSS, bundle, resource, or dashboard
configuration changes were authorized or required.

## Findings

- src/editor.ts is 483 lines after tasks 040–042. The largest extracted
  responsibilities are bounded in live-preview.ts (210 lines),
  preview-controls.ts (143 lines), and workspace.ts (189 lines).
- Workspace composition, live preview mounting, preview form controls, camera
  actions, menu actions, header controls, deployment, and card-holder behavior
  are separate review boundaries. The editor retains the single ordered render
  replacement and lifecycle callbacks.
- No dynamic imports are present in src. The runtime entry remains src/index.ts;
  editor/page modules are imported only by the editor path.
- Callback timing and static state remain in the editor host: navigation state,
  open-card/picker state, selected menu state, preview generation, resize
  observation, and render callbacks are passed through explicit controller
  boundaries.
- The remaining broad editor context is deliberate: it preserves incumbent
  interpolation order and callback capture across workspace, preview, and
  deployment operations. Any further narrowing should be a separately approved
  follow-up, not an unreviewed change in this gate.

## Verification

- Typecheck passed.
- 38 Node regression tests passed.
- Full refactor visual/CSS comparison passed: 108 screenshots across 45 widths,
  with matching styles, layout, and visibility.
- Production bundle SHA-256 remained
  6a7a9ef3e9ff7ce72bc3bbc35dc9b0eff2ff593723e27792f8e4616aaa6d44d9.
- HA111-only delivery verification passed for four files and six HTTP responses.
- External Chrome showed the live builder, Menus & Content, preview controls, and
  the task 042 dev/community bundle URLs. Browser screenshot validation passed.

The HACS repository-structure validation remains the known CI failure. Physical
Show 5/8 checks, disposable HA validation, and independent review remain open.
