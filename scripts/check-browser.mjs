import { execFileSync } from "node:child_process";
import { appendFileSync, globSync, writeFileSync } from "node:fs";
import { previous, read, verifyBrowser } from "./quality.mjs";

const registry = "tests/browser-inventory.json";
const fixtures = "tests/e2e/mobile.json";
const files = globSync("**/*.spec.ts", { cwd: "tests/e2e" }).sort();
const base = process.env.GROOVY_BASE_REVISION;
if (base) {
  const tracked = execFileSync(
    "git",
    ["ls-tree", "-r", "--name-only", base + ":tests/e2e"],
    { encoding: "utf8" },
  );
  for (const file of tracked.split("\n")) {
    if (file.endsWith(".spec.ts") && !files.includes(file))
      throw Error("Lost browser spec " + file);
  }
}
const result = verifyBrowser(
  read("test-results/browser.json"),
  files,
  read(registry),
  read(fixtures),
  previous(registry),
  previous(fixtures),
);
const commit = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
writeFileSync(
  "test-results/inventory.json",
  JSON.stringify({ commit, ...result }, null, 2),
);
console.log(
  "Verified",
  result.cases.length,
  "tests across",
  result.files.length,
  "specs,",
  result.behaviors.length,
  "registered behaviors and",
  result.evidence.length,
  "mobile captures.",
);

if (process.env.GITHUB_STEP_SUMMARY) {
  // Publish counts only. The raw report can include session-dependent output.
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    "### Chromium · " +
      commit +
      "\n\n" +
      result.cases.length +
      " passed across " +
      result.files.length +
      " specs, " +
      result.behaviors.length +
      " registered behaviors and " +
      result.evidence.length +
      " mobile captures.\n",
  );
}
