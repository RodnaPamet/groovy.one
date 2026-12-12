import { setTimeout as delay } from "node:timers/promises";
import { checkLogin, postgres } from "../src/server/postgres";
import { processOne } from "../src/server/jobs";

const url = process.env.GROOVY_WORKER_URL;
if (!url) throw Error("Set GROOVY_WORKER_URL for the restricted worker");
const db = postgres(url, 2);
let stopping = false;
process.once("SIGTERM", () => {
  stopping = true;
});
process.once("SIGINT", () => {
  stopping = true;
});
try {
  await checkLogin(db, "groovy_worker");
  while (!stopping) {
    try {
      if ((await processOne(db)) === "idle") await delay(1000);
    } catch {
      console.error("Local worker unavailable. Retrying after backoff.");
      await delay(5000);
    }
  }
} finally {
  await db.close();
}
