# P01.B • Durable CRM events

**Local delivery only.** A receipt proves the restricted worker processed the event locally. The worker has no API credentials and cannot send messages, create videos or charge an account.

## Run and inspect

1. Stop writers and back up the database and matching key. Follow the [PostgreSQL guide](postgres.md) and run `npm run migrate` to apply migration 007. On the embedded demo the migration runs on startup.
2. Start the web app with its application and identity URLs. In a separate environment give the worker only `GROOVY_WORKER_URL` using the restricted `groovy_worker` login for the same database. Start `npm run worker`. PGlite remains single-process and records events for inspection without a separate consumer.
3. Create a contact, edit it and change its deal stage. As an admin, open **Operations** in that client and refresh. Review [desktop](../screens/operations-desktop.png) and [phone](../screens/operations-phone.png) examples. Seed imports have no initiating user and produce no events.
4. Investigate paused or failed jobs before retry. Check the original actor's account, MFA for administrators and current editor rights. Select **Review** and **Confirm retry** to start a new generation of the same event. A stale review returns 409. Restoring an account never automatically restarts suspended jobs.

## Contracts and safeguards

- CRM writes, stage history, the success audit and `jobs.outbox` events commit together. The key combines workspace, event type, contact ID and version. The payload contains identifiers only. Each contact owns a single opportunity. Creation also records entry into its initial stage.
- `GET /api/jobs?workspace=…` returns the latest 100 summaries with paused and failed events first. POST accepts `{id, generation}` for review. Both require admin rights. Neither returns contact content, credentials, leases or raw errors.
- The scheduler returns only a due workspace ID. A restricted transaction sets the workspace, request and consumer before claiming a row with `SKIP LOCKED`. A 30-second lease fences late completions. Final authorization, a unique consumer receipt and completion commit together. Process loss before commit leaves a recoverable lease.
- The first three transient failures wait 2, 4 and 8 seconds respectively plus up to one second of jitter. The fourth failure or a permanent validation failure moves the event to **Failed**. Database outages use a separate polling backoff that doubles from five seconds up to one minute with jitter. Access changes can pause work conservatively even where a second grant survives.
- Migration 007 forces RLS on the outbox, receipt and append-only transition history. The queue reader can schedule due IDs and evaluate the initiating grant through restricted functions. The trigger role records transitions and pauses affected work. Neither role can log in. The worker has no direct CRM or session table rights.

## Verification and rollback

Run `npm run verify` with a disposable PostgreSQL cluster. [Worker tests](../../tests/data/jobs.test.ts) exercise rollback on the second event, lease expiry, late completion, access changes, retry limits and reviewed replay. [Pool tests](../../tests/data/postgres.test.ts) use two restricted workers and verify only one completion succeeds. [Browser coverage](../../tests/e2e/operations.spec.ts) checks redaction and phone layout.

Monitor the oldest due event, lease expirations and paused or failed counts. Stop the worker with SIGTERM to pause processing. Keep the queue intact for recovery. For schema rollback stop writers and restore the pre-migration snapshot, key and matching code together. Reconcile later contact changes and access revocations before resuming.
