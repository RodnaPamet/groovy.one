# P01.B • Temporary support

A support account has no normal workspace access. Each visit uses a separate, read-only view of one client's contacts and deals. This capability is for local testing with fictional data. Keep all enrollment codes, browser sessions and database credentials private.

## Setup and approval

1. After enrolling the first agency owner, run `npm run setup:support` in the same private data directory. Give the 30-minute single-use code to the designated operator privately. Reissuing it invalidates a pending code. As with owner setup, the prototype does not verify control of an email inbox.
2. In a separate browser profile use the code, a new operator email, a unique password and a TOTP authenticator. The dedicated account cannot receive staff or team assignments. Give the operator's verified identity to the approving owner through a trusted channel.
3. An MFA-enabled agency owner who is also a client admin opens **Team → Temporary support** in that client. Enter the enrolled address, a ticket reference or short reason and a duration. The default is 30 minutes and the maximum is two hours. Avoid personal information in the reason. Choose **Approve read-only**. See the [approval panel](../screens/support-desktop.png).
4. The operator opens the approved workspace from their support portal. A [persistent banner](../screens/support-phone.png) shows the client, agency, remaining time and read-only state. No normal CRM navigation, write controls, exports or provider tools are available. The portal clears the snapshot when leaving or hiding the view.
5. The owner can use **Revoke access** in the same panel. The database checks expiry and revocation on every protected read. An active browser checks the grant list every three seconds, clears records on failed checks or expiry and requires a fresh read to reopen. Information already seen or manually copied cannot be withdrawn.

## Access and audit

Migration 008 adds a dedicated account flag with mandatory MFA and a forced-RLS approval table. Each grant records the operator, owner, client, encrypted reason, start, deadline and optional revocation. The operator receives no client membership. The identity pool can switch to a restricted read-only role inside a transaction. Policies check the live operator session, request, exact grant, approving owner's authority, client and deadline. CRM and worker logins cannot assume that role.

`POST /api/support` accepts strictly validated actions. Owners use `list`, `approve` and `revoke` with a workspace. Operators use `inbox` and `read` with a grant ID for the latter. The server resolves the workspace from the grant. Approval, read and revocation audit entries link actor, request, client and grant IDs. Denials omit submitted details. Grant deadlines are the authoritative expiry record. No polling task needs to run for expiry to take effect.

## Verify and recover

Run `npm run verify` using [disposable PostgreSQL](postgres.md). See the [policy tests](../../tests/data/support.test.ts), [PostgreSQL concurrency tests](../../tests/data/postgres.test.ts) and [browser test](../../tests/e2e/support.spec.ts). Check two sessions, stale approvals, foreign client reads, invalid durations, redacted audit data and revocation during a view.

Before upgrading stop writers, back up the database and retain its key separately. Apply migrations with the migration credential. For emergency shutdown disable affected operator accounts and invalidate their sessions through restricted maintenance. Review and revoke outstanding approvals before re-enabling an account. For rollback stop the web process and worker, restore the matching pre-upgrade snapshot, key and source revision and reconcile changed grants. Never give support a general workspace role as a fallback.
