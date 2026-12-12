import { test } from "node:test";
import assert from "node:assert/strict";
import { runway, gen45 } from "../src/runway.mjs";

const id = "17d1cec6-412a-4a1f-bba6-75b10b68a14d";
const prompt = "Steam rises from a coffee cup";
const output = ["https://media.example.test/clip.mp4?private"];
const client = (send) => runway("fixture", send);

test("Gen-4.5 sends exactly one fixed text-to-video request and polls by task ID", async () => {
  const calls = [];
  const api = client(async (url, init) => {
    calls.push([url, init]);
    return Response.json({ id, status: "SUCCEEDED", output });
  });
  assert.deepEqual(await api.submit(prompt), { state: "running", id });
  assert.equal(await api.poll(id), "succeeded");
  assert.deepEqual(
    calls.map(([url, init]) => [url, init.method]),
    [
      ["https://api.dev.runwayml.com/v1/text_to_video", "POST"],
      ["https://api.dev.runwayml.com/v1/tasks/" + id, "GET"],
    ],
  );
  for (const [, init] of calls) {
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    assert.deepEqual(init.headers, {
      Authorization: "Bearer fixture",
      "X-Runway-Version": "2024-11-06",
      "Content-Type": "application/json",
    });
  }
  assert.deepEqual(JSON.parse(calls[0][1].body), {
    model: "gen4.5",
    promptText: prompt,
    ratio: "1280:720",
    duration: 5,
  });
  assert.equal(calls[1][1].body, undefined);
});

test("Runway rejects invalid inputs before dispatch and never replays uncertain submissions", async () => {
  for (const key of [null, "", "key\r\nheader"])
    assert.throws(() => runway(key), /credentials/);
  let count = 0;
  const api = client(async () => {
    count++;
    throw Error("sensitive exception");
  });
  for (const bad of [false, "  ", "🎵".repeat(501)])
    await assert.rejects(api.submit(bad), /brief/);
  assert.equal(gen45("🎵".repeat(500)).duration, 5);
  for (const bad of [null, "../test"])
    await assert.rejects(api.poll(bad), /invalid task/);
  assert.equal(count, 0);
  assert.deepEqual(await api.submit(prompt), { state: "unknown" });
  assert.equal(count, 1);
  for (const data of [{}, { id: "bad" }, { id: 123 }])
    assert.deepEqual(
      await client(async () => Response.json(data)).submit(prompt),
      { state: "unknown" },
    );
  for (const response of [
    new Response("private", { status: 429 }),
    new Response("invalid"),
  ])
    await assert.rejects(client(async () => response).poll(id), {
      message: "Runway response unavailable",
    });
});

test("Runway validates task identity, status and one private output", async () => {
  const poll = (data) => client(async () => Response.json(data)).poll(id);
  for (const status of ["PENDING", "THROTTLED", "RUNNING"])
    assert.equal(await poll({ id, status }), "running");
  assert.equal(await poll({ id, status: "FAILED" }), "failed");
  assert.equal(await poll({ id, status: "CANCELLED" }), "canceled");
  for (const data of [null, { id: "other" }, { id, status: "NEW_STATE" }])
    await assert.rejects(poll(data));
  for (const bad of [
    null,
    [],
    [1],
    [...output, ...output],
    ["?"],
    ["http://example.test"],
    ["https://a:b@example.test"],
    ["https://:p@example.test"],
  ])
    await assert.rejects(poll({ id, status: "SUCCEEDED", output: bad }));
});
