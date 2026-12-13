import { execFileSync } from "node:child_process";
import { appendFileSync, globSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { read, previous, verifyGroups } from "./quality.mjs";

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
  const floor = read(config);
  const old = previous(config) ?? floor;
  const report = read(suite.path + "coverage/coverage-summary.json");
  const files = globSync(suite.files).filter((file) => file !== suite.types);
  if (
    !files.length ||
    !floor.all ||
    !floor["check-coverage"] ||
    (old["per-file"] && !floor["per-file"])
  ) {
    throw Error("Missing coverage inputs or disabled checks in " + config);
  }
  for (const metric of ["statements", "branches", "functions", "lines"]) {
    if (!Number.isFinite(floor[metric]) || floor[metric] < old[metric]) {
      throw Error(
        config + " cannot lower the " + metric + " floor from " + old[metric],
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
  if (!suite.path) {
    const path = "tests/coverage-groups.json";
    const groups = verifyGroups(files, report, read(path), previous(path));
    const commit = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
    writeFileSync(
      "coverage/groups.json",
      JSON.stringify({ commit, groups }, null, 2),
    );
    if (process.env.GITHUB_STEP_SUMMARY) {
      const table = [
        "### Server coverage · " + commit,
        "",
        "| Group | Sources | Branches | Functions | Lines | Statements |",
        "|---|---:|---:|---:|---:|---:|",
        ...Object.entries(groups).map(([name, g]) =>
          [
            "",
            name,
            g.files.length,
            g.branches.pct + "%",
            g.functions.pct + "%",
            g.lines.pct + "%",
            g.statements.pct + "%",
            "",
          ].join("|"),
        ),
        "",
        "",
      ];
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, table.join("\n"));
    }
    for (const [name, group] of Object.entries(groups))
      console.log(
        name,
        group.files.length,
        "sources,",
        group.branches.pct + "% branches",
      );
  }
  console.log(
    "Verified " +
      files.length +
      " measured sources and coverage floors for " +
      config,
  );
}
