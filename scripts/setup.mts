import { mkdir, open, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { digest, newToken } from "../src/server/credentials";
import { setupFiles, setupLifetimeMs } from "../src/server/setup";

async function main(args: string[]) {
  const agency = args.length === 1 && args[0] === "--agency";
  if (args.length && !agency) {
    console.error("Usage: tsx scripts/setup.mts [--agency]");
    process.exitCode = 1;
    return;
  }

  const directory = resolve(process.env.GROOVY_DATA_DIR || ".data");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const code = newToken();
  const record = {
    hash: digest(code),
    expiresAt: Date.now() + setupLifetimeMs,
  };
  const target = join(
    directory,
    agency ? setupFiles.agency : setupFiles.initial,
  );

  // Publish one complete private record, even when replacing an older file.
  const temporary = join(directory, ".setup-" + randomUUID());
  const file = await open(temporary, "wx", 0o600);
  try {
    try {
      await file.writeFile(JSON.stringify(record) + "\n");
    } finally {
      await file.close();
    }
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }

  const purpose = agency ? "agency owner setup" : "setup";
  const command = agency ? "setup:agency" : "setup";
  console.log(
    `Open groovy.one on localhost and enter this one-time ${purpose} code within 30 minutes.`,
  );
  console.log(code);
  console.log(`Keep it private. Running ${command} again replaces this code.`);
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  await main(process.argv.slice(2));
}
