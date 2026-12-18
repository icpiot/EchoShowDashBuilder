// Prove each textual regression check rejects the corresponding source change.
// Only scratch copies are modified, never the checkout.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const backend = "custom_components/echo_dash_builder/__init__.py";
const checks = [
  ["src/runtime/entity-tiles.ts", "const safeLabel = escapeAttribute(", "light labels", "const safeLabel = ("],
  [backend, "async_register_admin_service(hass,", "DashCast services"],
  [backend, '"stage": "failed"', "deployment records failure"],
  ["src/editor/apply.ts", "presentation: Object.fromEntries(", "deployment rollback captures"],
  ["src/editor/apply.ts", 'await restore("idle switch"', "deployment rollback attempts"],
];
const root = mkdtempSync(join(tmpdir(), "echo-guards-"));
try {
  for (const file of new Set(checks.map(([file]) => file))) {
    mkdirSync(join(root, dirname(file)), { recursive: true });
    writeFileSync(join(root, file), readFileSync(file));
  }
  for (const [file, fragment, name, replacement = "INTENTIONAL_NEGATIVE_CONTROL"] of checks) {
    const text = readFileSync(file, "utf8");
    assert.ok(text.includes(fragment), fragment);
    writeFileSync(join(root, file), text.replace(fragment, replacement));
    const result = spawnSync(process.execPath, ["--test", "--test-reporter=tap",
      resolve("tests/public-beta-blockers.test.mjs")], { encoding: "utf8", cwd: root });
    assert.equal(result.status, 1, name);
    const failed = result.stdout.split(/\r?\n/).filter(line => line.startsWith("not ok "));
    assert.equal(failed.length, 1, name);
    assert.ok(failed[0].includes(name), name);
    writeFileSync(join(root, file), text);
    console.log("Rejected mutation:", name);
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
