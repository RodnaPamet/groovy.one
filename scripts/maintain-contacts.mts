import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadKey } from "../src/server/key-source";
import { postgres } from "../src/server/postgres";
import { maintainContacts } from "../src/server/disposition";

const [workspace, action, id, version, ...extra] = process.argv.slice(2);
const url = process.env.GROOVY_MIGRATION_URL;
if (
  !url ||
  !process.env.GROOVY_MASTER_KEY_FILE ||
  !workspace ||
  !id ||
  extra.length ||
  (action === "rollback" ? version !== undefined : !version)
)
  throw Error(
    "Supply workspace, action, ID and contact version (omit version for rollback). Use the offline maintenance connection and external key.",
  );
const key = await loadKey(resolve(process.env.GROOVY_DATA_DIR || ".data"));
const db = postgres(url, 1);
try {
  const token = readFileSync(0, "utf8").trim();
  const request =
    action === "rollback"
      ? { action, entryId: id }
      : { action, contactId: id, version: Number(version) };
  console.log(
    JSON.stringify(await maintainContacts(db, key, token, workspace, request)),
  );
} catch {
  console.error(
    "Could not confirm contact maintenance. Check access, holds, version and journal before retrying.",
  );
  process.exitCode = 1;
} finally {
  key.fill(0);
  await db.close();
}
