import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const base = process.env.GROOVY_BASE_REVISION;
if (base && !/^[0-9a-f]{40}$/i.test(base)) throw Error("Invalid base commit");
export const read = (path) => JSON.parse(readFileSync(path, "utf8"));
export function previous(path) {
  // A new manifest has no baseline until its first merge.
  if (
    !base ||
    !execFileSync("git", ["ls-tree", "--name-only", base, "--", path]).length
  )
    return;
  return JSON.parse(
    execFileSync("git", ["show", base + ":" + path], { encoding: "utf8" }),
  );
}

const metrics = ["branches", "functions", "lines", "statements"];
export function verifyGroups(files, report, groups, prior = {}) {
  const claimed = new Set();
  const totals = {};
  for (const name of new Set([
    "useCases",
    "policies",
    "events",
    "library",
    ...Object.keys(prior),
    ...Object.keys(groups),
  ])) {
    if (name === "remainder") continue;
    const group = groups[name];
    assert(group?.sources.length, "Empty group " + name);
    for (const source of prior[name]?.sources ?? [])
      assert(
        group.sources.includes(source),
        "Removed " + name + " source " + source,
      );
    const members = group.sources.map(
      (source) => "src/server/" + source + ".ts",
    );
    for (const file of members) {
      assert(
        files.includes(file) && !claimed.has(file),
        "Missing or duplicate group member " + file,
      );
      claimed.add(file);
    }
    measure(name, members);
  }
  measure(
    "remainder",
    files.filter((file) => !claimed.has(file)),
  );
  return totals;

  function measure(name, members) {
    assert(members.length && groups[name], "Empty group " + name);
    totals[name] = { files: members };
    for (const metric of metrics) {
      const floor = groups[name][metric];
      assert(
        Number.isFinite(floor) &&
          floor > 0 &&
          floor >= (prior[name]?.[metric] ?? 0),
        "Invalid or reduced " + name + " " + metric + " floor",
      );
      let total = 0,
        covered = 0;
      for (const file of members) {
        const row = report[resolve(file)]?.[metric];
        assert(
          row &&
            Number.isSafeInteger(row.total) &&
            Number.isSafeInteger(row.covered) &&
            row.covered >= 0 &&
            row.covered <= row.total,
          "Missing or invalid " + metric + " for " + file,
        );
        total += row.total;
        covered += row.covered;
      }
      const pct = Math.floor((10000 * covered) / total) / 100;
      assert(
        total && pct >= floor,
        name + " " + metric + " missing or below " + floor + "%",
      );
      totals[name][metric] = { total, covered, pct };
    }
  }
}

export function profileId({ width, height, theme }) {
  return width + "x" + height + "-" + theme;
}

export function verifyBrowser(
  report,
  files,
  inventory,
  mobile,
  prior,
  priorMobile,
) {
  const cases = new Map();
  function visit(suite) {
    for (const spec of suite.specs ?? []) {
      const key = spec.file + " / " + spec.title;
      assert(!cases.has(key), "Duplicate browser case " + key);
      const [run] = spec.tests;
      assert(
        spec.tests.length === 1 &&
          run.expectedStatus === "passed" &&
          run.status === "expected" &&
          run.results.length === 1 &&
          run.results[0].status === "passed",
        "Skipped or unsuccessful " + key,
      );
      cases.set(key, run.results[0]);
    }
    for (const child of suite.suites ?? []) visit(child);
  }
  visit(report);
  const tested = new Set([...cases.keys()].map((k) => k.split(" / ")[0]));
  assert.deepEqual(
    tested,
    new Set(files),
    "Browser report must include every spec",
  );
  for (const [field, count] of [
    ["cases", cases.size],
    ["specFiles", files.length],
  ]) {
    assert(
      Number.isInteger(inventory[field]) &&
        inventory[field] >= (prior?.[field] ?? 1) &&
        count >= inventory[field],
      "Lost browser " + field,
    );
  }
  for (const name of Object.keys(prior?.behaviors ?? {}))
    assert(Object.hasOwn(inventory.behaviors, name), "Lost behavior " + name);
  assert(Object.keys(inventory.behaviors).length, "Empty behavior registry");
  for (const [name, [source, file, title]] of Object.entries(
    inventory.behaviors,
  )) {
    assert(
      readFileSync(source, "utf8").trim() && cases.has(file + " / " + title),
      "Missing behavior " + name,
    );
  }
  const ids = mobile.profiles.map(profileId);
  assert(
    ids.length &&
      mobile.states.length &&
      new Set(ids).size === ids.length &&
      new Set(mobile.states).size === mobile.states.length,
    "Empty or duplicate mobile fixtures",
  );
  for (const state of priorMobile?.states ?? [])
    assert(mobile.states.includes(state), "Missing state " + state);
  for (const profile of priorMobile?.profiles ?? [])
    assert(
      ids.includes(profileId(profile)),
      "Missing profile " + profileId(profile),
    );
  const evidence = [];
  for (const profile of mobile.profiles) {
    const id = profileId(profile);
    const run = cases.get("responsive.spec.ts / seeded mobile actions " + id);
    assert(run, "Missing mobile run " + id);
    for (const state of mobile.states) {
      const name = id + "-" + state;
      const matches = run.attachments.filter(
        (a) => a.name === name && a.contentType === "image/png",
      );
      assert(matches.length === 1, "Missing or duplicate capture " + name);
      const bytes = Buffer.from(matches[0].body, "base64");
      assert(
        bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
          bytes.readUInt32BE(16) === profile.width &&
          bytes.readUInt32BE(20) === profile.height &&
          bytes.subarray(-8, -4).toString() === "IEND",
        "Invalid capture " + name,
      );
      evidence.push(name);
    }
  }
  return {
    files,
    cases: [...cases.keys()],
    behaviors: Object.keys(inventory.behaviors),
    evidence,
  };
}
