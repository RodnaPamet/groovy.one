import assert from "node:assert/strict";
import { openStore } from "../../src/server/store";
import { postgres } from "../../src/server/postgres";
import { claim, finish } from "../../src/server/jobs";

// Each process receives only its own disposable credentials.
const { WORKER, APP, IDENTITY, DIRECTORY, SESSION, CLIENT } = process.env;
if (WORKER) {
  const worker = postgres(WORKER, 1);
  try {
    const job = await claim(worker);
    assert.ok(job && job.workspace === "studio");
    assert.ok(await finish(worker, job, "done"));
  } finally {
    await worker.close();
  }
} else {
  const store = await openStore(DIRECTORY!, APP!, IDENTITY!);
  try {
    const name = "Rotation client " + CLIENT;
    const result = await store.execute(SESSION!, "studio", "POST", { name });
    assert.ok(result.contacts.some((record) => record.name === name));
  } finally {
    await store.close();
  }
}
