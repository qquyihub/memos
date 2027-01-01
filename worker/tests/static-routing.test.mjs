import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const wranglerConfig = readFileSync(new URL("../../wrangler.toml", import.meta.url), "utf8");

test("Space RSS requests run through the Worker before SPA asset fallback", () => {
  const assetsStart = wranglerConfig.indexOf("[assets]");
  assert.notEqual(assetsStart, -1, "Wrangler [assets] section must exist");

  const assetsSection = wranglerConfig.slice(assetsStart);
  const routeLine = assetsSection
    .split("\n")
    .find((line) => line.trim().startsWith("run_worker_first"));
  assert.ok(routeLine, "run_worker_first must use explicit route patterns");

  assert.ok(
    routeLine.includes('"/spaces/*/rss.xml"'),
    "Space RSS endpoint must invoke the Worker before SPA fallback",
  );

  // Do not route all /spaces pages through the API Worker; the Space UI must
  // continue to be served by the static SPA fallback.
  assert.ok(
    !routeLine.includes('"/spaces/*"'),
    "Only the RSS endpoint should bypass static asset routing",
  );
});
