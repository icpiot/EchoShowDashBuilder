import { writeFileSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium, setup, selectPage, settle } from "./browser-fixture.mjs";

// Run only in the intercepted fixture. The editor uses its real handlers while
// storage and service effects are confined to one page and one attempt.
async function apply({ reuse, standard, fail = [], after = false, direct, selector, cancel }) {
  const master = "echo-show-dash-builder";
  const list = [
    { mode: "storage", id: "other", title: "Foreign", url_path: "foreign" },
    ...(!reuse ? [] : [
      { mode: "storage", id: "won", title: "Original", url_path: "old" },
      { mode: "storage", id: "dup", title: "Duplicate", url_path: "duplicate" },
    ]),
  ];
  const managed = target => ({ strategy: { type: "custom:echo-show", echo_managed: true,
    echo_target: target, title: "Original", marker: { unchanged: true } } });
  const store = {
    [master]: { strategy: { type: "custom:echo-show", echo_managed: false, unknown: 9 } },
    foreign: managed("foreign"),
  };
  if (reuse) Object.assign(store, { old: managed("demo"), duplicate: managed("demo") });
  const before = structuredClone(store);
  const trace = [];
  const device = { mode: "Streamed", idle: "turn_off", selected: "Automatic" };
  const hits = {};
  function operation(name, payload, mutate) {
    const count = hits[name] = (hits[name] || 0) + 1;
    const step = count === 1 ? name : name + "-" + count;
    trace.push({ step, payload: structuredClone(payload) });
    if (!after && fail.includes(step)) throw Error("before " + step);
    const value = mutate();
    if (after && fail.includes(step)) throw Error("after " + step);
    return structuredClone(value);
  }
  if (direct || selector) delete state.services.echo_dash_builder;
  if (selector) {
    state.services.esphome = {};
    state.states["select.demo_dashboard_to_show"].attributes.options = ["Overview", "Original", "Automatic"];
    host.render();
  }
  state.callWS = async message => {
    const { type, url_path: path, dashboard_id: id } = message;
    switch (type) {
      case "lovelace/dashboards/list": return operation("list", message, () => list);
      case "lovelace/config":
        if (path === "holder") return operation("holder", message, () => ({
          views: [{ cards: [{ type: "markdown", content: "Fixture card" }] }],
        }));
        return operation(path === master ? "master-read" : "read-" + path, message, () => store[path]);
      case "lovelace/config/save":
        return operation(path === master ? "master-save" : "write", message,
          () => { store[path] = structuredClone(message.config); });
      case "lovelace/dashboards/create":
        return operation("create", message, () => {
          const created = { ...message, id: "new" };
          list.push(created);
          store[path] = {};
          return created;
        });
      case "lovelace/dashboards/delete":
        return operation("delete-" + id, message, () => {
          const index = list.findIndex(entry => entry.id === id);
          if (index === -1) throw Error("Unknown id");
          delete store[list[index].url_path];
          list.splice(index, 1);
        });
      default: throw Error("Unexpected WS action " + type);
    }
  };
  state.callService = async (domain, service, data) => {
    const key = domain === "switch" ? "idle" : domain === "select"
      ? data.entity_id.endsWith("_to_show") ? "selected" : "mode" : service;
    return operation(key, { domain, service, data }, () => {
      device[key] = data.option || data.path || data.dashboard_path || service;
    });
  };
  const button = standard ? "#echo-apply-standard" : "#echo-create-dashboard";
  const status = standard ? "#standard-dashboard-status" : "#echo-create-status";
  sel(button).click();
  if (!standard) sel(cancel ? "#builder-dialog-cancel" : "#builder-dialog-confirm").click();
  // Every operation above resolves via promises, without wall-clock timers.
  for (let i = 0; i < 150; i++) await Promise.resolve();
  return { trace, store, before, device, message: sel(status)?.textContent,
    disabled: sel(button).disabled, listed: host.managedDashboards.map(d => d.id) };
}

const browser = await chromium.launch();
const results = {};
const master = "echo-show-dash-builder";
async function attempt(name, options) {
  const { page, errors } = await setup(browser);
  try {
    await selectPage(page, "deployment");
    const result = await page.evaluate(apply, options);
    await settle(page);
    assert.deepEqual(errors, [], name);
    const { before, trace, store, message, disabled } = result;
    assert.equal(disabled, false, name);
    assert.deepEqual(store.foreign, before.foreign, name);
    assert.ok(!trace.some(e => ["delete-other", "delete-won"].includes(e.step)), name);
    const steps = trace.map(e => e.step);
    for (const step of options.fail || []) assert.ok(steps.includes(step), name + " missed " + step);
    if (!options.cancel) assert.match(message, /Applied|Could not|could not/i, name);
    if (steps.includes("master-save")) {
      const payload = trace.find(e => e.step === "master-save").payload.config.strategy;
      assert.equal(payload.echo_managed, false);
      assert.equal(payload.unknown, 9);
      assert.equal(payload.type, "custom:echo-show-editor");
    }
    if (steps.includes("write")) {
      const payload = trace.find(e => e.step === "write").payload.config.strategy;
      assert.equal(payload.type, "custom:echo-show");
      assert.equal(payload.echo_mode, "Streamed");
      assert.equal(payload.echo_managed, true);
      assert.ok(!("saved_profiles" in payload));
      assert.ok(!("key" in payload));
    }
    results[name] = result;
    return { ...result, steps };
  } finally { await page.close(); }
}

async function discovery() {
  const { page, errors } = await setup(browser);
  try {
    const result = await page.evaluate(async () => {
      const data = {
        "config/entity_registry/list": [
          { entity_id: "light.a", area_id: "room", device_id: "one" },
          { entity_id: "light.b", device_id: "one" },
        ],
        "config/device_registry/list": [{ id: "one", area_id: "other" }],
        "config/area_registry/list": [{ area_id: "room", name: "Room" }, { area_id: "other", name: "Other" }],
      };
      const previous = state.callWS;
      delete state.callWS;
      state.connection = { sendMessagePromise: async m => data[m.type] || previous(m) };
      await host.loadAreaRegistry();
      const areas = structuredClone(host.entityAreas);
      state.callWS = async () => { throw Error("synthetic denial"); };
      await host.loadDashboardDestinations();
      await host.loadManagedDashboards();
      const light = document.createElement("echo-light-controls");
      const label = 'Lamp <example data-marker="test"> & "quote"';
      light.setConfig({ lights: [{ entity: "light.lamp", label }] });
      light.hass = state;
      const text = light.shadowRoot.querySelector(".light-name");
      return [areas, host.dashboardDestinationsError, host.managedDashboardsError,
        text.textContent === label, text.children.length];
    });
    assert.deepEqual(result[0], { "light.a": "room", "light.b": "other" });
    assert.match(result[1], /synthetic denial/);
    assert.match(result[2], /synthetic denial/);
    assert.deepEqual(result.slice(3), [true, 0]);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

try {
  await discovery();
  assert.deepEqual((await attempt("cancel", { cancel: true })).steps, []);
  const created = await attempt("new", {});
  assert.deepEqual(created.steps.slice(0, 10), ["holder", "master-read", "master-save", "list",
    "read-foreign", "create", "write", "mode", "idle", "deploy_dashcast"]);
  const reused = await attempt("reuse", { reuse: true });
  assert.ok(reused.steps.indexOf("delete-dup") > reused.steps.indexOf("deploy_dashcast"));
  assert.ok(!reused.steps.includes("create") && !reused.store.duplicate);
  for (const options of [{ direct: true }, { selector: true }, {}]) {
    const standard = await attempt("standard-" + (options.direct ? "direct" : options.selector ? "selector" : "backend"),
      { standard: true, ...options });
    assert.deepEqual(standard.steps.filter(step => !step.startsWith("holder")), [
      "mode", "idle", ...(options.direct ? ["demo_dashboard_path", "demo_dashboard_show"]
        : options.selector ? ["selected"] : ["deploy_dashcast"]),
    ]);
    assert.deepEqual(standard.store, standard.before);
  }
  const standardFailure = await attempt("standard-fail", { standard: true, fail: ["deploy_dashcast"] });
  assert.deepEqual(standardFailure.steps, ["mode", "idle", "deploy_dashcast"]);
  for (const after of [false, true]) {
    const when = after ? "after-" : "before-";
    for (const stage of ["holder", "master-read", "master-save", "list", "read-foreign", "create",
      "write", "mode", "idle", "deploy_dashcast", "demo_dashboard_path", "demo_dashboard_show"]) {
      const run = await attempt(when + stage, { after, fail: [stage], direct: stage.startsWith("demo_") });
      assert.match(run.message, /could not/i);
      const pos = run.steps.indexOf(stage);
      const stored = run.steps.indexOf("master-save");
      const persisted = stored !== -1 && (pos > stored || (pos === stored && after));
      assert.equal(!!run.store[master].strategy.saved_profiles, persisted, stage);
      // Lost create acknowledgment leaves a record without a known id.
      assert.equal(!!run.store["demo-living-area"], stage === "create" && after, stage);
      if (run.steps.includes("write")) assert.ok(run.steps.includes("delete-new"), stage);
    }
    const reuse = await attempt(when + "reuse", { reuse: true, after, fail: ["deploy_dashcast"] });
    assert.deepEqual(reuse.store.old, reuse.before.old);
    assert.deepEqual(reuse.store.duplicate, reuse.before.duplicate);
    assert.deepEqual(reuse.steps.slice(reuse.steps.indexOf("deploy_dashcast") + 1, reuse.steps.indexOf("deploy_dashcast") + 4),
      ["write-2", "mode-2", "idle-2"]);
    const orphan = await attempt(when + "orphan", { after, fail: ["deploy_dashcast", "delete-new"] });
    assert.ok(orphan.listed.includes("new"));
    assert.equal(!!orphan.store["demo-living-area"], !after);
    const retained = await attempt(when + "duplicate", { reuse: true, after, fail: ["delete-dup"] });
    assert.ok(retained.listed.includes("dup"));
    assert.equal(!!retained.store.duplicate, !after);
    const failed = await attempt(when + "compensation", { reuse: true, after,
      fail: ["deploy_dashcast", "write-2", "mode-2", "idle-2"] });
    assert.match(failed.message, /Rollback/);
    assert.equal(failed.store.old.strategy.marker?.unchanged === true, after);
  }
  const selector = await attempt("selector-restore", { selector: true, reuse: true, fail: ["selected"] });
  assert.equal(selector.device.selected, "Automatic");
  assert.deepEqual(selector.store.old, selector.before.old);
  const transcript = JSON.stringify(results, null, 2);
  if (process.argv[2]) writeFileSync(process.argv[2], transcript, { flag: "wx" });
  if (process.argv[3]) {
    const original = JSON.parse(readFileSync(process.argv[3], "utf8"));
    const current = JSON.parse(transcript);
    assert.deepEqual(Object.keys(current), Object.keys(original));
    for (const key of Object.keys(current)) assert.deepEqual(current[key], original[key], key);
  }
  console.log(Object.keys(results).length, "assignment cases plus registry, denial and escaping checks passed");
} finally { await browser.close(); }
