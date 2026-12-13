import { resolve } from "node:path";
import { loadKey } from "../src/server/key-source";
import { rotateWorkspace } from "../src/server/key-migration";
import { postgres } from "../src/server/postgres";

const url = process.env.GROOVY_MIGRATION_URL;
const [workspace, version, ...extra] = process.argv.slice(2);
if (
  !url ||
  !process.env.GROOVY_MASTER_KEY_FILE ||
  !workspace ||
  !/^[1-9]\d*$/.test(version) ||
  Number(version) >= 2147483647 ||
  extra.length
)
  throw Error(
    "Set the migration URL and external master key path and supply a workspace and current generation",
  );
const root = await loadKey(resolve(process.env.GROOVY_DATA_DIR || ".data"));
const db = postgres(url, 1);
try {
  const result = await db.transaction((tx) =>
    rotateWorkspace(tx, root, workspace, Number(version)),
  );
  console.log("Committed workspace key rotation", result);
} catch {
  console.error(
    "Rotation did not confirm success. Check the active generation and backup before retrying.",
  );
  process.exitCode = 1;
} finally {
  root.fill(0);
  await db.close();
}
