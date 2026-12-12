import { execFileSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const base = process.env.GROOVY_BASE_REVISION;
if (base && !/^[0-9a-f]{40}$/i.test(base)) {
  throw Error("GROOVY_BASE_REVISION must be a full Git commit SHA.");
}

const suites = [
  {
    path: "",
    files: ["src/server/**/*.ts", "src/app/api/**/*.ts"],
    types: "src/server/types.ts",
  },
  { path: "tools/contract-lab/", files: ["tools/contract-lab/src/**/*.mjs"] },
];

for (const suite of suites) {
  const config = suite.path + ".c8rc.json";
  const floor = JSON.parse(readFileSync(config, "utf8"));
  const previous = base
    ? JSON.parse(
        execFileSync("git", ["show", base + ":" + config], {
          encoding: "utf8",
        }),
      )
    : floor;
  const report = JSON.parse(
    readFileSync(suite.path + "coverage/coverage-summary.json", "utf8"),
  );
  const files = globSync(suite.files).filter((file) => file !== suite.types);
  if (
    !files.length ||
    !floor.all ||
    !floor["check-coverage"] ||
    (previous["per-file"] && !floor["per-file"])
  ) {
    throw Error("Missing coverage inputs or disabled checks in " + config);
  }
  for (const metric of ["statements", "branches", "functions", "lines"]) {
    if (!Number.isFinite(floor[metric]) || floor[metric] < previous[metric]) {
      throw Error(
        config +
          " cannot lower the " +
          metric +
          " floor from " +
          previous[metric],
      );
    }
    const pct = report.total?.[metric]?.pct;
    if (!Number.isFinite(pct) || pct < floor[metric]) {
      throw Error(
        config + " " + metric + " below floor or missing from report.",
      );
    }
  }
  for (const file of files) {
    if (!report[resolve(file)]?.lines?.covered)
      throw Error("Missing or untested source file " + file);
  }
  console.log(
    "Verified " +
      files.length +
      " measured sources and coverage floors for " +
      config,
  );
}
