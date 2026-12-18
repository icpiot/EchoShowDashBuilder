import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const entityTiles = fs.readFileSync("src/runtime/entity-tiles.ts", "utf8");
const integration = fs.readFileSync("custom_components/echo_dash_builder/__init__.py", "utf8");
const apply = fs.readFileSync("src/editor/apply.ts", "utf8");

test("light labels are escaped before insertion into tile HTML", () => {
  assert.match(entityTiles, /const safeLabel = escapeAttribute\(light\.label \|\| light\.entity\)/);
  assert.match(entityTiles, /light-name[^`]*\$\{safeLabel\}/);
  assert.doesNotMatch(entityTiles, /light-name[^`]*\$\{light\.label/);
});

test("DashCast services are administrator-only and registered at integration setup", () => {
  assert.match(integration, /if not hass\.data\[DOMAIN\]\.get\("services_registered"\)/);
  assert.equal((integration.match(/async_register_admin_service\(/g) || []).length, 4);
  assert.doesNotMatch(integration, /async_remove\(DOMAIN/);
});

test("deployment records failure without claiming configuration sent", () => {
  assert.match(integration, /metadata\["last_deploy"\] = \{"device": device, "stage": "failed"/);
  assert.match(integration, /metadata\["last_deploy"\] = \{"device": device, "stage": "configuration_sent"/);
});

test("deployment rollback captures and restores presentation controls", () => {
  assert.match(apply, /presentation:\s*Object\.fromEntries\(\(target\.presentationControls/);
  assert.match(apply, /priorDeviceState\.presentation\?\./);
  assert.match(apply, /for \(const control of target\.presentationControls \|\| \[\]\)/);
});

test("deployment rollback attempts every device restoration independently", () => {
  assert.match(apply, /const rollbackErrors: string\[\] = \[\]/);
  assert.match(apply, /const restore = async \(label: string, operation: \(\) => Promise<unknown>\)/);
  assert.match(apply, /await restore\("dashboard mode"/);
  assert.match(apply, /await restore\("idle switch"/);
  assert.match(apply, /await restore\("dashboard selection"/);
  assert.match(apply, /await restore\(control\.label/);
  assert.match(apply, /rollbackErrors\.join\("; "\)/);
});
