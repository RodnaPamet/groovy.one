import { setTimeout as delay } from "node:timers/promises";
import { checkLogin, postgres } from "../src/server/postgres";
import { pollBackoff, processOne } from "../src/server/jobs";

const url = process.env.GROOVY_WORKER_URL;
if (!url) throw Error("Set GROOVY_WORKER_URL for the restricted worker");
const db = postgres(url, 2);
let stopping = false;
let failures = 0;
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
      const result = await processOne(db);
      failures = 0;
      if (result === "idle") await delay(1000);
    } catch {
      console.error("Local worker unavailable. Retrying after backoff.");
      await delay(pollBackoff(++failures));
    }
  }
} finally {
  await db.close();
}
