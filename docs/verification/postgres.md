# P01.B • PostgreSQL connection isolation

Local development and CI only. Keep fictional data and the loopback HTTP restriction. Existing embedded installations keep their data and key. Choosing PostgreSQL starts a separate installation. The app does not copy data between clusters.

## Start a dedicated PostgreSQL 17 installation

1. Use a fresh cluster. Role names are cluster-wide. Reserve the bootstrap administrator for migrations and restores. Supply its private connection string only to the migration process as `GROOVY_MIGRATION_URL`. The current migrations require schema and role creation and ownership transfer.
2. Choose a private `GROOVY_DATA_DIR` for enrollment records. Generate a separate 32-byte random key once and set `GROOVY_MASTER_KEY_FILE` as described in [key storage](agency-onboarding.md#key-storage-and-recovery). Use the same key and directory for migration and the web process.
3. Back up the database and key separately. Read the [migration 009 recovery notes](F01.md#upgrade-and-recovery). Run `npm run migrate` with writers stopped. This applies missing migrations in order, binds or verifies the key and closes the privileged connection. Runtime connections never run migrations.
4. In an administrative psql session set distinct random SCRAM passwords with `\password groovy_app`, `\password groovy_identity` and `\password groovy_worker`. Enable each required login using `ALTER ROLE groovy_app LOGIN` and the equivalent command for each other login. Keep roles NOINHERIT, without superuser, schema ownership, role management or RLS bypass. Keep the worker disabled until needed.
5. Give the web process only `GROOVY_APP_URL` and `GROOVY_IDENTITY_URL` for the same database using those respective logins. Use verified TLS outside loopback. Run `npm run setup` for the first owner and start the app as usual. With neither URL set the demo uses PGlite. A missing half of the pair or an unsafe login stops initialization.
6. Verify enrollment, a client switch, an encrypted contact and revocation. Keep a backup of the database and its matching key separately. For rollback stop writers, restore a matching database snapshot and code revision, verify the key and reconcile later access changes before reopening. Never switch to a stale demo as failover.

## Controls and repeatable tests

The app login can assume only `app_user`. The identity login can use `access_user`, `provision_user`, `app_user` for owner setup and `support_viewer` for approved read-only visits. Restricted functions resolve a live session and record successful actions in the same transaction. The worker login can assume only `job_user`. Scope is transaction local. Failed rollbacks discard the connection.

Set `GROOVY_TEST_POSTGRES` to an administrator URL for a **disposable empty loopback cluster** for each data suite run. The test creates cluster roles, a backup database and a restored database. Use an administrator with database creation rights and no other clients connected to the source during the copy. See the [F01.H recovery drill](F01-H.md). Discard the cluster after the run. The required GitHub Actions verify job provisions its own service. Run `npm run test:data` or `npm run verify`. The [pool suite](../../tests/data/postgres.test.ts) checks role restrictions, schema inventory, key binding, account revocation and 1,000 transactions across two agencies and four clients, including 200 rollbacks. The one-connection pool must expose zero foreign contacts, change zero foreign rows and clear all scope settings.

The [P01 exit review](P01.md#database-inventory) describes policy classifications, catalog drift checks and migration review.

The single-process PGlite demo shares migrations and policies but its process retains bootstrap privileges. Managed key storage, recovery, production infrastructure and customer imports remain on hold.
