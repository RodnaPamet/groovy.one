# Runway Gen-4.5 in Creative Studio

Choose **Runway → Simulate estimate** to try a five-second 1280 × 720 landscape clip with fictional data. The local example spends 60 of 100 sample credits and leaves 40. No API key is needed. The illustration previews the layout. The text-to-video request includes only the prompt and fixed preset, so it cannot reproduce headline or call-to-action overlays.

## Direct API pilot

**Off by default.** Each activation allows an administrator of one selected workspace to submit one paid task. The [Runway client](../../tools/contract-lab/src/runway.mjs) connects to Runway directly. The [Studio route](../../src/app/api/runway/route.ts) uses the existing origin, session and workspace checks. There is no intermediary account or browser-side API key.

1. Back up the database and matching master key. Stop writers and apply [011](../../db/011-runway.sql) through startup for PGlite or `npm run migrate` for pooled PostgreSQL. Use a single database for all instances. Use fictional content and a dedicated Runway organization with a low provider-side spending limit. Check current model access, terms, pricing, retention and available credits.
2. Select the client's workspace ID from the app URL. Supply these **server-only** environment variables using a secret manager. Keep them out of source control, browser configuration, logs and screenshots.

   | Variable | Value |
   |---|---|
   | `GROOVY_RUNWAY_WORKSPACE` | Exact authorized workspace ID |
   | `GROOVY_RUNWAY_SLOT` | Fresh UUID for one authorized attempt. Generate once with `node -p "crypto.randomUUID()"` and persist across restarts. |
   | `RUNWAYML_API_SECRET` | API key issued by the selected Runway organization |

3. Restart the server. As a client admin, select **Creative Studio → Runway → Review paid render**. Check the exact prompt, format, account pricing and estimated charge. Review sends the prompt only to the groovy.one server. **Approve paid render** sends it to Runway and can incur a real charge. A simulation, including a successful local check in Integrations, cannot authorize a paid render. The local connection controls manage only demo keys.
4. Choose **Check task status** at least five seconds apart. Reopening the same workspace and selecting Runway restores the task for the active slot. Keep the same organization, key and slot until reconciliation. The protected receipt stores an encrypted task ID. The server discards signed output links.
5. For a successful render, an authorized operator can retrieve the task through Runway's [Get task detail](https://docs.dev.runwayml.com/api/) using the displayed ID and the same organization key. Retrieve the MP4 from the temporary output before expiry. Treat the URL as a secret. Private ingestion, scanning, durable storage and in-app playback are V02 work.

## Charges and recovery

The [server](../../src/server/runway.ts) signs a five-minute review with the workspace, actor, slot, exact request, expiry and 60-credit estimate. Approval atomically claims the UUID before any external call. The unique slot prevents a second submission across tabs or processes sharing the database. The quote is a local calculation using [Runway pricing](https://docs.dev.runwayml.com/guides/pricing/) of 12 credits per second for five seconds. It cannot cap vendor charges. There is no recurring budget, automated retry, cancellation, fallback or rebilling.

A timeout, malformed response or crash after claiming leaves the slot consumed with an unknown outcome. Reconcile usage and task history with the provider before authorizing more spend. A lost browser response can be checked by reopening Studio. Keep the database and key intact. Restoring an old backup or using another database can lose a claim. Disable access and reconcile every outstanding slot before recovery. Never generate a new UUID at startup.

For another separately budgeted request, record the previous receipt and issue a new slot only after reconciliation. To disable the pilot, remove the server variables and restart all instances. Revoke the provider key if immediate shutdown is needed. This cannot cancel accepted tasks. Roll back application code with the additive schema and receipts intact. Avoid downgrading the provider constraint while Runway rows exist.

## API and verification

- [Model reference](https://docs.dev.runwayml.com/guides/models/) and [API reference](https://docs.dev.runwayml.com/api/) specify bearer authentication and `X-Runway-Version: 2024-11-06`. The client fixes the origin to `https://api.dev.runwayml.com`, rejects redirects and times out after 30 seconds.
- `POST /v1/text_to_video` sends `model=gen4.5`, `duration=5`, `ratio=1280:720` and a nonblank `promptText` of up to 1,000 UTF-16 code units. The response must contain a UUID.
- `GET /v1/tasks/{id}` must return the same task ID. Pending, throttled and running tasks remain in progress. Failed and cancelled tasks are terminal. Success requires one HTTPS output without embedded credentials. Invalid status responses leave the task available for another read.
- Run `npm run verify` with a disposable PostgreSQL cluster. [Transport tests](../../tools/contract-lab/test/runway.test.mjs), [authenticated requests](../../tests/data/access.test.ts) and [browser tests](../../tests/e2e/crm.spec.ts) use fixtures. A live paid canary and a private delivery review remain open before production use.
