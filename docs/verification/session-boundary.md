# P01.H • Session changes and browser caches

## What an operator sees

When a different account signs in using the same browser profile, other open tabs recheck their session. If a form from the previous login reaches the server with the replacement cookie, the server refuses it even when both people can edit the same client. The tab removes the draft and records. Choose **Try again**, verify the account and client, then reopen the record. Check for any earlier committed change before resubmitting.

A failed session check, including a network timeout, clears the workspace and unsaved changes. Reconnect and use **Try again**. If the browser has duplicate session cookies, clear site data for this application and sign in again. This also removes browser preferences for the site.

## HTTP client upgrade

Upgrade the web app and API together. Reload old tabs. Any direct client of the internal cookie API must follow this sequence.

1. Complete login or enrollment using the existing session endpoint. Keep the HttpOnly cookie in the same browser context.
2. Read `GET /api/session` with caching disabled. Keep its `X-Groovy-Session` response header in memory with the profile that created the current view.
3. Include that value as a request header for CRM, Team, Integrations, Operations (`/api/jobs`), Staff, Portfolio, Support and logout. Existing origin, input, session and role checks still apply. Login, enrollment and session discovery remain available without this header.
4. Treat a 401 as a boundary between logins. Discard outstanding work before loading a fresh profile. Never retry a previous mutation with a newly fetched tag. Handle 403 by checking current grants before reopening a protected panel.

The [HTTP handler](../../src/server/http.ts) derives a separate digest from the high-entropy session cookie with a fixed namespace. The tag is only a comparison value. It grants no access on its own. It changes on every login, including reauthentication as the same person. Keep cookies, tags and submitted fields out of logs, URLs and persisted browser state. Intermediaries must forward the custom header and honor `Cache-Control: private, no-store`. Responses also vary on the cookie and session header.

## Browser lifecycle

The [request client](../../src/features/access/request.ts) binds its tag and abort signal to a single mounted workspace or support portal. Scope changes cancel pending work. Focus, return to a visible tab and a 30-second visible-tab timer trigger session checks with a 15-second timeout. Storage notifications trigger a fresh profile read. Access to an already rendered record may remain visible until a check or protected operation detects a change.

On `pagehide` the [workspace](../../src/features/crm/Workspace.tsx) synchronously removes protected content before a browser can freeze the page. A persisted `pageshow` starts with fresh reads. A network failure keeps the workspace closed. Browser history can still retain previous titles and URLs. This cannot recall information a person already viewed or copied.

## Verification and rollback

Run `npm run verify` with the [disposable PostgreSQL environment](postgres.md). The following tests use synthetic clients and disposable accounts.

- [Route tests](../../tests/data/access.test.ts) exercise missing, stale and duplicate session inputs, logout, independent sessions, role downgrade and revocation.
- [Browser tests](../../tests/e2e/session.spec.ts) change the shared login between editing and submission, check that the record was never written and verify sign-out in another tab. They dispatch persisted page lifecycle events explicitly and simulate a failed session check.
- [Cache tests](../../tests/e2e/cache.spec.ts) check production response headers for successful and denied requests, then simulate lost staff and support permissions.
- [PostgreSQL tests](../../tests/data/postgres.test.ts) cover connection reuse, rollback and account suspension during a job.

There is no schema or key migration. For rollback, restore the matching web and API builds together, end active sessions and reload tabs. Earlier builds lack the stale-form check. Continue to use fictional data. Offline CRM caches, file transfer links and live provider traffic remain outside this prototype.
