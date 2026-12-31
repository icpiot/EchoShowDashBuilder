import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import assert from "node:assert/strict";

const chrome = process.env.CHROME_PATH || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find(existsSync);
assert.ok(chrome, "Set CHROME_PATH to a Chrome or Chromium executable");

const profile = await mkdtemp(join(tmpdir(), "echo-browser-smoke-"));
try {
  for (const page of ["browser-smoke.html", "camera-dialog.html", "deployment-warning.html"]) {
  const { stdout } = await promisify(execFile)(chrome, [
    "--headless",
    "--no-first-run",
    "--disable-gpu",
    "--allow-file-access-from-files",
    `--user-data-dir=${profile}`,
    "--dump-dom",
    new URL(page, import.meta.url).href,
  ], { timeout: 30_000, windowsHide: true });
  const result = stdout.match(/<output id="result" data-status="(\w+)">([\s\S]*?)<\/output>/);
  assert.equal(result?.[1], "passed", result?.[2] || "Browser did not report a result");
  console.log(result[2]);
  }
} finally {
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
