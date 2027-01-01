import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const wranglerConfig = readFileSync(new URL("../../wrangler.toml", import.meta.url), "utf8");

test("Space RSS requests run through the Worker before SPA asset fallback", () => {
  const assetsSection = wranglerConfig.match(/\\[assets\\]([\\s\\S]*?)(?=\\n\\[|$)/)?.[1];
  assert.ok(assetsSection, "Wrangler [assets] section must exist");

  const routeList = assetsSection.match(/run_worker_first\\s*=\\s*\\[([^\\]]*)\\]/s)?.[1];
  assert.ok(routeList, "run_worker_first must use explicit route patterns");

  const patterns = [...routeList.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  assert.ok(
    patterns.includes("/spaces/*/rss.xml"),
    "Space RSS endpoint must invoke the Worker before SPA fallback",
  );

  // Do not route all /spaces pages through the API Worker; the Space UI must
  // continue to be served by the static SPA fallback.
  assert.ok(
    !patterns.includes("/spaces/*"),
    "Only the RSS endpoint should bypass static asset routing",
  );
});
