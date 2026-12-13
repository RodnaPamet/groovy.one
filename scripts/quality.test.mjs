import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { read, verifyBrowser, verifyGroups } from "./quality.mjs";

test("coverage gates reject unmeasured sources, empty groups and reduced thresholds", () => {
  const groups = read("tests/coverage-groups.json");
  const files = Object.values(groups).flatMap((group) =>
    group.sources.map((source) => "src/server/" + source + ".ts"),
  );
  files.push("src/server/fixtures.ts");
  const full = Object.fromEntries(
    ["branches", "functions", "lines", "statements"].map((metric) => [
      metric,
      { covered: 100, total: 100 },
    ]),
  );
  const report = Object.fromEntries(
    files.map((file) => [resolve(file), structuredClone(full)]),
  );
  const check = (next = groups) => verifyGroups(files, report, next, groups);
  assert.equal(check().policies.lines.pct, 100);
  assert.throws(
    () => check({ ...groups, events: { ...groups.events, sources: [] } }),
    /Empty group/,
  );
  assert.throws(
    () => check({ ...groups, library: { ...groups.library, lines: 88 } }),
    /reduced/,
  );
  assert.throws(
    () => verifyGroups([...files, "unimported.ts"], report, groups),
    /Missing/,
  );
  report[resolve("src/server/jobs.ts")].branches.covered = 74;
  assert.throws(() => check(), /events branches/);
});

test("browser gate rejects missing specs, skipped behaviors, and missing mobile evidence", () => {
  const title = "seeded mobile actions 360x780-light";
  const file = "responsive.spec.ts";
  const registry = {
    specFiles: 1,
    cases: 1,
    behaviors: { cards: ["src/features/crm/Sales.tsx", file, title] },
  };
  const phone = {
    profiles: [{ width: 360, height: 780, theme: "light" }],
    states: ["cards"],
  };
  const result = { status: "passed", attachments: [] };
  const run = {
    status: "expected",
    expectedStatus: "passed",
    results: [result],
  };
  const report = { suites: [{ specs: [{ file, title, tests: [run] }] }] };
  const check = (files = [file], reg = registry, fixtures = phone) =>
    verifyBrowser(report, files, reg, fixtures, registry, phone);
  assert.throws(() => check([file, "lost.spec.ts"]), /every spec/);
  assert.throws(() => check([file], { ...registry, cases: 0 }), /Lost browser/);
  assert.throws(
    () => check([file], { ...registry, behaviors: {} }),
    /Lost behavior/,
  );
  assert.throws(
    () => check([file], registry, { ...phone, states: ["other"] }),
    /Missing state/,
  );
  assert.throws(
    () =>
      check([file], registry, {
        ...phone,
        profiles: [{ width: 360, height: 780, theme: "dark" }],
      }),
    /Missing profile/,
  );
  assert.throws(
    () => check([file], { ...registry, specFiles: 0 }),
    /Lost browser specFiles/,
  );
  assert.throws(() => check(), /Missing or duplicate capture/);
  result.attachments.push({
    contentType: "image/png",
    name: "360x780-light-cards",
    body: "AA==",
  });
  assert.throws(() => check(), /Invalid capture/);
  result.status = "skipped";
  assert.throws(() => check(), /Skipped/);
});
