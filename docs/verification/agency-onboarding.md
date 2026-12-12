# Agency onboarding and key management

This release extends the [original access controls](P01.md) for a local, single-process CRM. Keep it on loopback and use fictional data. The [operator guide](../../README.md) covers startup.

## Who can create what

| Starting point | Result |
|---|---|
| Empty database and `npm run setup` | An owner with a time-based authenticator, one agency and an empty client. Choosing **Include sample clients** creates Forma Studio and Harbor Dental instead. |
| Existing clients from before authentication, with no accounts | The first owner claims those clients. Setup rejects attempts to rename, replace or seed them. |
| Existing authenticated installation | Migration 004 preserves the original owner through their primary directory membership, authenticator and active admin grant. Current users keep their existing client grants. |
| Signed-in owner → **Clients** → **New client** | One empty workspace in an owned agency. Only the creator receives an admin grant. |
| Signed-in owner → **Clients** → **New agency** | A separate agency owned by the same account with its own first client. |
| Operator runs `npm run setup:agency` after initial enrollment | An independent owner with a new email, authenticator and agency. Their initial workspace is empty. |
| Team invitation | A viewer or editor grant in the inviting workspace. No agency ownership. |

The two setup commands issue independent bearer codes. Each replaces its previous file atomically. The file holds a digest and a 30-minute expiry. Both preparation and registration check the current file and database state. A successful registration consumes the digest in the same transaction as the account, session, grants and workspace. A failed transaction leaves the code usable until it expires or is replaced. The code is sensitive because its holder can request the enrollment secret. The demo has no email verification, account recovery or owner transfer service.

## Request and database boundaries

- [POST /api/portfolio](../../src/app/api/portfolio/route.ts) takes either `{ action: "agency", requestId, agencyName, clientName }` or `{ action: "client", requestId, agencyId, clientName }` as JSON. The origin and session must match. The server derives the actor and grants. A directory membership or client admin grant alone cannot authorize provisioning.
- Names are trimmed, normalized to Unicode NFC and limited to 80 UTF-16 code units. Internal whitespace is collapsed and control characters are rejected. Case-insensitive uniqueness applies to the owner's agencies and to clients inside each agency. Two independent owners can use the same display names.
- Each submission uses a new UUID. A matching retry by the same authorized actor returns the original IDs with HTTP 200. The initial creation returns 201. Changed details on a reused ID and duplicate names return 409. The embedded single writer serializes creation. A multi-writer deployment needs database-enforced name uniqueness and concurrency controls.
- [Migration 004](../../db/004-portfolio.sql) adds a restricted provisioning role. It can only insert workspace and stage rows. Row policies require a live session, enabled owner with MFA, the bound agency and a new workspace ID. After the directory row is created the provisioning policy closes. Contacts, team grants and integration bindings do not copy across clients.
- Names, scope IDs and other directory metadata are queryable. Identity and private CRM fields retain their existing authenticated encryption. Audit events record IDs and outcomes for provisioning success, replay and permission denial. The API omits database errors and secrets.

## Key storage and recovery

1. Stop the server before backing up or moving data. Save the database and its matching key securely. Protect their backups separately. Keep keys and data outside the repository and any web-served directories.
2. For a new installation choose the default local key or set `GROOVY_MASTER_KEY_FILE` to the absolute canonical path of a separate file containing **32 random raw bytes**. On Linux the server user must own the file with mode 0400 or 0600. Avoid symlinks, multiple hard links and paths under the project, data or public directories. Keep the same configuration on each server start.
3. To move an existing installation to an external file, move its original `master.key` intact while the server is stopped. Configure the new path. The application rejects simultaneous sources. Generating a replacement key cannot decrypt existing data.
4. Start the matching application revision on a private copy to test recovery. Verify sign-in, workspace grants, one known contact and its deal. A pre-binding installation checks one encrypted account email and one contact name when available. Startup then binds the key to the database using a salted HMAC. Later starts reject a mismatch. A legacy database without either record cannot independently validate its previous key on first binding.
5. For rollback, stop the server and restore the preceding database backup, matching application revision and original key together. Never reset the verifier to work around a mismatch.

External file support still requires the application process to hold the root key. Production requires managed key wrapping, rotation, restore drills and separate migration credentials. PGlite can assume bootstrap privileges. Provider connections and creative previews remain simulations. There is no outbound generation, billing or permanent media storage.

## Reproduce the checks

Run `npm run verify` in a clean test environment with both dependency sets installed and Chromium available. The [enrollment tests](../../tests/data/onboarding.test.ts) exercise rotated codes, simultaneous registration, access denial across owners, malicious invitation fields and replay after a grant change. [Portfolio tests](../../tests/data/portfolio.test.ts) force the fifth pipeline stage to fail and verify rollback before retrying. [Key tests](../../tests/data/key-binding.test.ts) open legacy data with the wrong key, then check recovery with the original. [Chromium tests](../../tests/e2e/portfolio.spec.ts) exercise the desktop and 360-pixel phone layouts, including an independent owner using the CLI-issued code.
