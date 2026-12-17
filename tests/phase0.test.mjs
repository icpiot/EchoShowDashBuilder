import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { contracts, cases } from "./refactor/contracts.mjs";

const registered = new Map();
globalThis.HTMLElement = class {};
globalThis.window = { customStrategies: [] };
globalThis.customElements = {
  get: name => registered.get(name),
  define(name, cls) {
    assert.equal(registered.has(name), false, name);
    registered.set(name, cls);
  },
};
const lib = await import("../dist/echo-dashboard-card.js");
const golden = JSON.parse(readFileSync(new URL("./refactor/contracts.json", import.meta.url), "utf8"));

test("REG entry exports and guarded registration order", async () => {
  assert.deepEqual(Object.keys(lib), [
    "cameraWallLayout", "cardFingerprint", "generateEchoDashboard", "getFeedDimensions",
    "kioskModeSetting", "listAvailableCameras", "localDashboardPath", "reconcileCardLibrary",
    "registerEchoDashboardStrategy", "suggestedCardName",
  ]);
  assert.deepEqual([...registered.keys()], [
    "ll-strategy-dashboard-echo-show", "ll-strategy-dashboard-echo-show-editor",
    "echo-menu", "echo-camera-tile", "echo-light-controls", "echo-temperature-readings",
    "echo-card-layout", "echo-menu-canvas", "echo-menu-message", "echo-menu-content", "echo-show-editor",
  ]);
  assert.equal(window.customStrategies.length, 1);
  await import("../dist/echo-dashboard-card.js");
  assert.equal(window.customStrategies.length, 1);
  const winner = registered.get("echo-show-editor");
  await import("../dist/echo-dashboard-card.js?second-resource");
  assert.equal(registered.get("echo-show-editor"), winner);
  // Record the current duplicate-listing behavior for distinct URLs.
  assert.equal(window.customStrategies.length, 2);
  const recovery = registered.get("ll-strategy-dashboard-echo-show-editor");
  const view = await recovery.generate({ echo_managed: true, echo_target: "demo" }, { states: {} });
  assert.equal(view.views[0].cards[0].type, "custom:echo-show-editor");
});

test("CFG exported dashboard and placement types retain their declarations", () => {
  assert.deepEqual(contracts(), golden.types);
});

test("GEN serialized master, legacy, full, empty, partial and navigation payloads", () => {
  const observed = JSON.parse(JSON.stringify(cases(lib)));
  assert.deepEqual(observed, golden.payloads);
  observed.full.views[0].path = "deliberate-delta";
  assert.throws(() => assert.deepEqual(observed, golden.payloads), assert.AssertionError);
});

test("CARD identical holder cards consume identities once and retain missing entries", () => {
  let n = 0;
  const id = () => String(++n);
  const holder = [0, 1].map(position => ({ config: { type: "markdown", title: "Same" },
    view_path: "cards", position }));
  const first = lib.reconcileCardLibrary([], holder, "holder", id);
  const next = lib.reconcileCardLibrary(first, holder.slice(1), "holder", id);
  assert.deepEqual(next.map(entry => [entry.id, entry.missing]), [["1", false], ["2", true]]);
  assert.deepEqual(lib.reconcileCardLibrary(next, holder, "holder", id), first);
});

test("GRID pinned priority, collisions, overflow and layout-key style exclusion", async () => {
  const built = await build({ entryPoints: ["src/menu-bar-grid.ts"], format: "esm", bundle: true, write: false });
  const { menuBarGrid, menuBarLayoutKey } = await import(
    "data:text/javascript;base64," + Buffer.from(built.outputFiles[0].contents).toString("base64"));
  const pinned = { column: 1, row: 1, width: 2, height: 99 };
  const layout = { columns: 2, rows: 1, item_layouts: { a: pinned, b: pinned } };
  const grid = menuBarGrid(["a", "b"], layout, "b");
  assert.equal(grid.rows, 1);
  assert.deepEqual(grid.positions.b, { column: 1, row: 1, width: 2, height: 4 });
  assert.equal(grid.positions.a.row, 5);
  const config = { menus: [{ id: "x", label: "A" }], menu_bar_layout: layout };
  const before = menuBarLayoutKey(config);
  config.menus[0].label = "B";
  assert.equal(menuBarLayoutKey(config), before);
  layout.overflow = "scroll";
  assert.notEqual(menuBarLayoutKey(config), before);
});
