# Agency CRM contract lab

This small Node 24 project exercises the foundation and three provider contracts before the full application exists. The test transports return local fixtures only. There are no API keys, real quotes, provider calls, playable videos or production credentials. The adapters accept a server-supplied transport. Never connect them directly to a public request body.

## Run locally

From `tools/contract-lab` use Node 24 and npm. The initial install downloads locked development dependencies. The tests then run offline.

```sh
npm ci --ignore-scripts
npm test
```

The test run creates an ephemeral PGlite database in memory, loads schema.sql and enforces the checked-in c8 floors on src/*.mjs. Run this SQL only in a disposable test database. It creates a role and schema. The tests exercise actual PostgreSQL row policy behavior via an embedded build, without a network pool. The SQL test role uses SET LOCAL ROLE app_user and app.tenant_id. Those are the Inflect names for the CRM workspace scope. Never expose the privileged fixture connection to a product runtime.

## Boundaries

- **[downloads.mjs](src/downloads.mjs)** models a private, single-use, 60-second link with synthetic in-memory objects. The host supplies the authenticated actor, workspace, grant check, clock and a separate workspace media key. Object bytes are encrypted with AES-256-GCM and bound to the workspace and asset ID. The fixture checks the current approval and asset digest under row security. It makes no network requests and exposes no web route. Link state lasts only for the test process. Production storage, scanning, delivery and revocation enforcement remain separate work.

- **boundary.mjs** demonstrates tenant-local transactions, AES-256-GCM field protection using a supplied key, additional authenticated data for each field and an atomic reserved-to-submitting claim. Host code must authenticate, authorize, maintain versioned wrapped keys, record the binding version separately and reserve real budgets. The fixture uses synthetic keys. A content digest is not encryption.
- **[runway.mjs](src/runway.mjs)** is the fixed Gen-4.5 client used by the [server pilot](../../docs/agency-crm/runway.md). It accepts a server-supplied transport, a single bearer key and up to 1,000 UTF-16 code units. The lab injects fixtures only. The server handles approval and claims before dispatch.
- **video.mjs** demonstrates provider request shaping, price-unit validation, an approval fingerprint, disabled and reviewed modes, one submit attempt and status normalization. Inputs are server-resolved primitives. The lab deliberately limits text to 2,000 UTF-16 code units for the Higgsfield and Scenario presets. The caller must enforce agency policy and issue an expiring internal permit recording the approved amount and unit. The digest is an integrity comparison against trusted stored state. It is not a signature or authorization token.
- **Worker sequence.** Resolve tenant and verified connection. Prepare an estimate only after authorized disclosure of the prompt. Commit an approval and budget reservation together with an outbox record. Immediately before spending, recheck policy, lock the connection revision, verify customer budgets and call the claim logic in that same transaction. Commit before calling submit. Reconcile a stranded submitting job instead of resetting it. The fixture demonstrates only the conditional claim. The production implementation must add the other checks and the outbox.
- **Output.** The ingesting state contains a temporary sensitive media locator for a restricted worker. It is never a download grant. Implement the downloader, egress policy, scans, storage, lifecycle and playback authorization in V02. Keep raw locators out of logs. The adapter returns unknown on any unconfirmed submit, including an explicit provider rejection. Implement provider-specific reconciliation before enabling real traffic.

## Test interpretation

The local c8 per-file thresholds are the measured 100% floors for these four small modules. They cover executed statements, branches, functions and lines. They do not measure SQL, product completeness, mobile behavior or server-wide Inflect coverage. Preserve the thresholds in code review, and install the full Jest, behavioral inventory and Playwright checks described in [mobile quality](../../docs/agency-crm/mobile-quality.md) in the application repo.

Before real use, add production Postgres concurrency and pool tests, managed keys and restore drills, authorized provider connections, immutable approvals, rate-aware scheduling, durable reconciliation, cancellation, private media processing and audit. Verify one explicitly budgeted request per account only after confirming current model access and commercial permissions.

The dev-only test-exclude dependency uses pinned glob and minimatch overrides for the dependency audit. Recheck these when upgrading c8, including an intentional coverage regression in a throwaway copy.
