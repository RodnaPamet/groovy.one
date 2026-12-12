import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { loadKey } from "../src/server/key-source";
import { bootstrap } from "../src/server/store";
import { postgres } from "../src/server/postgres";

const url = process.env.GROOVY_MIGRATION_URL;
if (!url || !process.env.GROOVY_MASTER_KEY_FILE)
  throw Error("Set the migration URL and external master key path");
const directory = resolve(process.env.GROOVY_DATA_DIR || ".data");
await mkdir(directory, { recursive: true, mode: 0o700 });
const db = postgres(url, 1);
try {
  await bootstrap(db, await loadKey(directory));
  console.log("Database migrations and master key verified");
} finally {
  await db.close();
}
