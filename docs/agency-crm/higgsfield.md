# Higgsfield video generation contract

Use one approved creative brief to generate a short vertical clip. Return it to a private media library for review before any publication. Start with one model and authenticated polling. The examples below are synthetic fixtures based on Higgsfield’s public documentation, checked 12 December 2026. No credentials, account-specific quotes or live generations were used.

## 1. Quote and submit

Use the [Kling 3.0 Standard text-to-video endpoint](https://docs.higgsfield.ai/docs/models/kling-3/standard-text-to-video.md) on `https://api.higgsfield.ai`. Send [authentication](https://docs.higgsfield.ai/docs/authentication.md) from a server worker only. Store `HF_API_KEY_ID` and `HF_API_KEY_SECRET` in a secrets manager. Keep them out of browser bundles, logs and media downloads.

1. Validate a nonblank prompt up to 2,500 characters, integer duration 3–15 seconds, aspect ratio `16:9`, `9:16` or `1:1` and sound `on` or `off`. Reject overlength prompts locally because the model can truncate them. Keep custom shots disabled since their summed duration determines billing. Send only approved creative copy without CRM customer details.
2. [Estimate the cost](https://docs.higgsfield.ai/docs/concepts/billing-and-retention.md) with `POST /estimate/kling-video/v3.0/std/text-to-video`, the same JSON below, authorization and JSON content type. Read `usd` as a decimal string. Show the quote, reserve against the workspace cap atomically and bind approval to the exact parameters. Block generation if the quote is missing or above budget. Requote edits.
3. Persist a local job with the workspace, actor, provider account, versioned brief, approved estimate, options and a fresh UUID. Send one generation request using that UUID. These [headers](https://docs.higgsfield.ai/docs/api-reference/headers.md) illustrate a one-hour retention choice.

```http
POST /kling-video/v3.0/std/text-to-video HTTP/1.1
Host: api.higgsfield.ai
Authorization: Key <key-id>:<key-secret>
Content-Type: application/json
Idempotency-Key: ce5875ac-d43e-4e84-b0ee-0c71dbe55c22
Hf-Expires-After: 3600

{"prompt":"A slow push toward a ceramic coffee cup on a sunlit oak table. Steam rises in the morning light.","duration":5,"aspect_ratio":"9:16","sound":"off"}
```

```json
{
  "status": "queued",
  "request_id": "17d1cec6-412a-4a1f-bba6-75b10b68a14d",
  "status_url": "https://api.higgsfield.ai/requests/17d1cec6-412a-4a1f-bba6-75b10b68a14d/status",
  "cancel_url": "https://api.higgsfield.ai/requests/17d1cec6-412a-4a1f-bba6-75b10b68a14d/cancel",
  "expires_after": 3600
}
```

Save the receipt and `X-Correlation-ID`. Before attaching credentials, verify returned control URLs match the HTTPS API origin, action and expected request ID. Disable redirects. Resolve every job through workspace authorization.

## 2. Run the job

| Condition | Worker behavior |
| --- | --- |
| Ambiguous submit timeout or 5xx | Back off and replay using the [same key](https://docs.higgsfield.ai/docs/concepts/idempotency.md), endpoint, body, webhook and retention header. A replay may say `queued` after completion. Read the current status. Stop on 422 and investigate. A deliberate new render needs a fresh approval and UUID. |
| Queue pressure | [Concurrency limits](https://docs.higgsfield.ai/docs/concepts/rate-limits.md) vary by account and model. Accepted excess work queues automatically. On 429 honor `Retry-After` in seconds. Cap attempts. On 401, 403 or 404 review credentials, balance or model access. [Error reference](https://docs.higgsfield.ai/docs/concepts/errors.md). |
| `queued` or `in_progress` | [GET the status URL](https://docs.higgsfield.ai/docs/api-reference/requests/get-request-status.md) with authorization. [Poll](https://docs.higgsfield.ai/docs/concepts/polling.md) from two to ten seconds with jitter. At the application deadline, mark the job for reconciliation and keep the budget hold until the outcome is known. |
| User requests cancellation | Only queued work can be [canceled](https://docs.higgsfield.ai/docs/api-reference/requests/cancel-a-queued-request.md). POST the cancel URL. A 202 has an empty body. A 400 can mean generation already started. Reconcile from status. |
| `completed` | Read `video.url` directly from the [status response](https://docs.higgsfield.ai/docs/concepts/requests.md). Store provider success separately from local media availability. Copy once before `expires_at` using a restricted HTTPS downloader, byte and time limits and media validation. Store a checksum and workspace-private object key. Retry a failed copy independently of generation. |
| `failed`, `nsfw` or `canceled` | Stop polling, release the hold and reconcile refunds. Successful generations are chargeable. Failed, moderated and successfully canceled queued requests are refunded if reserved. Record a safe reason and block automatic regeneration. |

Example completed status, with an illustrative media URL.

```json
{"request_id":"17d1cec6-412a-4a1f-bba6-75b10b68a14d","status":"completed","video":{"url":"https://cdn.example.com/clip.mp4"},"expires_at":"2026-12-12T19:00:00Z"}
```

## 3. Optional callbacks and data lifecycle

[Webhooks](https://docs.higgsfield.ai/docs/how-to/webhooks.md) use the URL-encoded HTTPS query parameter `hf_webhook`. The console creates an account-wide `whsec_` signing secret on first reveal. Earlier deliveries are unsigned. Keep polling until signing is configured. Verify raw bytes using Standard Webhooks with `webhook-id`, `webhook-timestamp` and `webhook-signature` and a five-minute tolerance. Reject unsigned or invalid deliveries. During rotation both keys work for 24 hours.

Persist and deduplicate by account and event ID, then respond 2xx within ten seconds. Acknowledge valid duplicates. Network failures and 5xx can retry for up to two hours. A 4xx ends delivery attempts. The documented events are `completed`, `failed` and `nsfw`. Webhook video lives at `payload.video.url`. Use authenticated status to reconcile cancellations, missing callbacks and conflicting results. One terminal transition per provider request must control both asset creation and financial reconciliation.

[Retention rules](https://docs.higgsfield.ai/docs/enterprise/data-retention.md) count from completion. Default seven-day expiry removes files but keeps prompt and parameters. Shorter retention, from 3,600 seconds to the account limit, or `DELETE /requests/{request_id}` after completion also removes prompt and parameters. Delete returns 200 on repeat and 409 while active. Billing and operational metadata remain. Separate uploads and downstream model providers have their own rules. Define deletion for local copies and backups separately.

## 4. Offline release checks

- Drop the first submission response and return the same ID on replay. Assert one provider job, one budget reservation and one saved clip after a simulated worker restart.
- Include 429, 422, a cancellation race, a missing video URL, expired output and a moderation rejection. Verify no hidden second charge or publication.
- Race duplicate signed callbacks against polling. Reject tampered bytes, stale timestamps and mismatched account IDs. Confirm no duplicate media or ledger entries.
- Deny another workspace’s status, cancel, download and publish operations. Verify the browser and logs contain no credentials or raw provider URLs. Validate only synthetic responses until a separate live test is authorized.
