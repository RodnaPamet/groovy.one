# Scenario video integration contract

**Pilot.** A marketer drafts a four-second silent product clip for one client, reviews the estimated cost, approves one generation and previews the result in that client’s private library. Publishing or sending requires a separate action. Use synthetic product descriptions for tests. Keep contacts, inbox transcripts, personal images and customer identifiers out of prompts and provider metadata.

**Evidence.** Reviewed Scenario’s [OpenAPI document](https://cdn.cloud.scenario.com/static/api/openapi.json), developer guides and policies on 12 December 2026. Examples are illustrative fixtures. No credentials were used, API jobs submitted or credits spent. The controls below are proposed CRM behavior.

## 1. Bind the account and approve spend

Map each client workspace to a separate Scenario project and a server-side credential reference. Authorize the operator and resolve that mapping on every operation. Use [Basic authentication](https://docs.scenario.com/get-started/documentation/key-concepts-terminology/api-key-and-authentication/index.md) over TLS with `Authorization: Basic <base64(apiKey:apiSecret)>`. Never put keys in frontend bundles, URLs, CRM templates or exported snapshots. Confirm the plan permits API access, commercial use and any intended resale under [Scenario terms §§5 and 7](https://www.scenario.com/terms-and-conditions). Rate limits vary by plan.

Set the API base to `https://api.cloud.scenario.com/v1`. Recheck `GET /models/model_veo3-1-fast` before enabling the [Veo 3.1 Fast preset](https://docs.scenario.com/get-started/generation/video-generation/video-generation-google/index.md). The published inputs allow 4, 6 or 8 seconds, landscape or portrait and 720p or 1080p. Explicitly supply the required audio flag. For the pilot, accept text only and fix all parameters except the prompt.

```http
POST /v1/generate/custom/model_veo3-1-fast?projectId=PROJECT_ID&dryRun=api HTTP/1.1
Host: api.cloud.scenario.com
Authorization: Basic REDACTED
Content-Type: application/json
X-Scenario-Task-Id: clip-7fd62e58

{
  "prompt": "A folded paper crane on a wooden desk in soft sunlight. Slow camera push in.",
  "duration": 4,
  "generateAudio": false,
  "aspectRatio": "16:9",
  "resolution": "720p"
}
```

[Run Model](https://docs.scenario.com/api/resources/generate/methods/run_model/index.md) uses **HTTP 269** for an API-tier estimate with `creativeUnitsCost`. Parse this separately from a job. Omit `ipDetection` because its preflight may incur a charge even on a dry run. Validate the estimate, show compute units, reserve budget atomically and bind approval to the workspace, project, model, input hash, quoted amount and expiry. Refuse stale or changed quotes. A quote is an estimate, so retain a spending buffer and reconcile. Release an unused reservation on expiry.

## 2. Submit once and track the job

After approval, use the same request without `dryRun`. On **HTTP 200**, persist `job.jobId` alongside the local request ID. Use a unique local submission key and a durable worker claim. On a timeout after sending the request, mark the outcome uncertain, hold the reservation and reconcile before authorizing any replacement. The task header supports [usage filtering](https://docs.scenario.com/api/resources/usages/methods/list/index.md). It provides no documented guarantee against duplicate submissions.

| Operation | Provider contract | CRM handling |
|---|---|---|
| [Poll](https://docs.scenario.com/api/resources/jobs/methods/retrieve/index.md) | `GET /jobs/{jobId}?projectId=PROJECT_ID` | Read `job.status` and optional progress from 0 to 1. Back off with jitter, respect throttling and cap active polling. Keep a scheduled reconciliation pass. |
| In progress | `pending`, `queued`, `warming-up`, `in-progress`, `finalizing` | Display progress and last update. A local timeout moves the job to review. |
| Finished | `success`, `failure`, `canceled` | Only success with validated assets can reach review. Hold missing outputs for reconciliation. Record failures with sanitized reasons. |
| [Cancel](https://docs.scenario.com/api/resources/jobs/methods/trigger_action/index.md) | `POST /jobs/{jobId}/action?projectId=PROJECT_ID` with `{"action":"cancel"}` | Inference jobs only. Track cancellation requested until confirmed. A late successful output remains unpublished and must be reconciled or deleted. |
| [Resolve outputs](https://docs.scenario.com/get-started/content/retrieve-asset-url-by-asset-id/index.md) | For each `job.metadata.assetIds[]`, call `GET /assets/{assetId}?projectId=PROJECT_ID` and read `asset.url`. | Stream the authorized result into private, workspace-scoped storage. Verify media type, byte limit, duration and checksum. Deduplicate using project and asset IDs. |

The [video guide](https://docs.scenario.com/get-started/generation/video-generation/index.md) also uses `processing` and `failed` in examples. Use the Jobs API enum as canonical, map these two aliases conservatively and flag unknown statuses for review. A reduced completion fixture follows.

```json
{"job":{"jobId":"job_example","status":"success","metadata":{"assetIds":["asset_example"]}}}
```

## 3. Verify callbacks and reconcile

Register a project HTTPS endpoint for `generation.completed` and `generation.failed`. Store the once-disclosed endpoint signing secret separately. [Scenario’s webhook guide](https://docs.scenario.com/get-started/documentation/webhooks/index.md) describes the following contract.

1. Parse `X-SCENARIO-SIGNATURE` as a decimal Unix timestamp in milliseconds, a dot and a hex digest. Reject malformed or stale signatures. Allow at most five minutes of clock difference in either direction.
2. With the entire endpoint secret, compute HMAC-SHA256 over the timestamp bytes, one literal dot and the exact raw body bytes. Compare the digest in constant time before parsing JSON.
3. Persist a receipt unique on endpoint and event `id`, enqueue reconciliation and respond with 2xx well within 30 seconds. On duplicates return 2xx again. Delivery order varies. Scenario attempts delivery up to three times total and retains delivery logs for 90 days.
4. Match `data.jobId` against the known endpoint, workspace, project and job. Quarantine unmatched events. Fetch the authoritative job through the bound project. Polling still covers missed callbacks and cancellation.

**Verified test vector.** Freeze the test clock at `1625002200000`. Use the public sample key `my-secret-key` and the following exact single line without a trailing newline.

```json
{"id":"whevent_test","type":"generation.completed","data":{"jobId":"job_test","jobType":"flux","modelId":"flux.1-dev"}}
```

Expected header, recomputed locally, is `1625002200000.5d70e7dfcb9ed1a627832c7f8e6152fd1efe1cb87278bd4f562267dc07de9303`. Changing one space must fail verification.

## 4. Settle costs and control retention

- **Costs.** Capture optional `job.billing` fields including `cuCost`, `cuDiscount`, `cuCostDetails` and `disableRefund`. Main cost can retain the original value after a refund. Some models disable failure refunds. IP-detection and moderation fees may survive failure or cancellation. Reconcile estimates and provider usage by project and opaque task ID before settling the ledger. Do not promise refunds from a status alone.
- **Downloads.** [CDN URLs expire and thumbnails are public](https://docs.scenario.com/get-started/documentation/content-delivery-network-cdn/index.md). Store provider IDs, refresh expired URLs via the assets endpoint, and restrict downloads to the verified HTTPS CDN origin. Never forward API credentials to the CDN. Generate private previews locally. Avoid logging signed URLs.
- **Retention.** [Privacy policy §10](https://www.scenario.com/privacy-policy) retains generated content and prompts while the account is active and specifies deletion within 60 days after termination, subject to legal and enterprise exceptions. Model provider terms vary. A client leaving the CRM may leave the Scenario account active. Track provider and local deletion separately. [Delete up to 100 assets](https://docs.scenario.com/api/resources/assets/methods/delete_multiple/index.md) with `DELETE /assets?projectId=PROJECT_ID` and `{"assetIds":["asset_example"]}`. The [restore API](https://docs.scenario.com/api/resources/assets/methods/restore_multiple/index.md) describes a 30-day bin with configurable enterprise exceptions. Verify residual prompt and log retention before promising erasure.

## Acceptance checks

Use mocked responses for every automated run. Verify that a 269 response creates no media job, two approvals racing the last credit allow at most one reservation, a dropped POST response cannot auto-resubmit, and a 429 while polling backs off. Repeat the same signed callback twice, swap client projects, change one byte and advance the clock beyond tolerance. Verify a missing callback is recovered, an expired link refreshes without regenerating, a late success after cancellation cannot publish, and a failed job with nonrefundable fees leaves the correct balance. Reserve a live end-to-end check for an explicitly funded test project.
