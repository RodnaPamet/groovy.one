# groovy.one

An agency CRM for managing sales and creative work across client accounts. Start with a blank workspace or choose two sample clients with 38 fictional contacts.

**Use fictional data only.** The local prototype includes sign-in and workspace grants. Keep the server on loopback. It defaults to an embedded database, supports [pooled PostgreSQL](docs/verification/postgres.md) and has no account recovery service.

[Roadmap](docs/agency-crm/ROADMAP.md) · [Marketing research](docs/agency-crm/marketing-research.md) · [92 implementation prompts](docs/agency-crm/backlog.csv) · [Inflect UI inventory](docs/inflect/) · [Mobile screenshot](docs/screens/phone.png)

![Sales dashboard for the fictional Forma Studio workspace](docs/screens/overview.png)

## Run the demo

Use Node.js 24 and npm. Run these commands from the repository root.

```sh
npm ci --ignore-scripts
npm run setup
npm run dev
```

On the first run, copy the private setup code from the terminal. Open [127.0.0.1:3000](http://127.0.0.1:3000) and choose **Use a setup or invitation code** on the [sign-in screen](docs/screens/signin.png). Enter the code within 30 minutes. Name your agency and first client, or select **Include sample clients** to follow the illustrated walkthrough. Choose a fictional email and a unique password, then add the displayed key to an authenticator app as a time-based account with six digits and a 30-second period. Enter its current code to finish creating the owner.

On later runs use `npm run dev` and sign in. Each authenticator code works once. Running setup again replaces an unused setup code. It cannot reset an existing owner's password or authenticator. Keep the authenticator available.

### Manage clients and teammates

Open [Clients](docs/screens/clients.png) to search your authorized workspaces. Each tab keeps its own [workspace and page](docs/verification/navigation.md). Switching clients opens the new overview. Back and Forward restore the page after checking access. Save drafts before switching, as filters and unsaved changes are cleared.

Agency owners can use [**New client**](docs/screens/new-client-phone.png) to add an [empty workspace](docs/screens/welcome-phone.png) to an agency they own. **New agency** creates another agency and its first client under the same owner. Each new workspace starts with five pipeline stages, a single admin and no contacts or provider connections.

To enroll a **different owner**, run `npm run setup:agency` after the first owner exists. Give the new owner the one-time code privately. In a separate browser profile, use the code within 30 minutes to create a new account, agency and first client. Each owner needs a separate email and authenticator enrollment. This code grants no access to previous clients. See [onboarding and key management](docs/verification/agency-onboarding.md) for upgrades, tests and limitations.

For people working across clients, open **Clients → [Staff access](docs/screens/staff-desktop.png) → Assign staff**. Choose the agency first if you own several. Enter a fictional email and select **Viewer** or **Editor** for each client they need. The [phone layout](docs/screens/staff-phone.png) has the same controls. Existing accounts get immediate access. For a new account, share the single-use code privately and redeem it within 24 hours. Replacing the invitation invalidates the old code.

For a single direct invitation, open [Team](docs/screens/team.png) and invite a fictional email as a viewer or editor. For a new account, copy the 24-hour code and redeem it in another browser profile or private window. No email is sent. Inviting an existing local account gives it immediate access. Select **Manage** to change a role, revoke a grant or restore it. Access is checked on every protected request.

**Team** lists active agency assignments separately. A direct viewer who is also an assigned editor can edit. Removing the agency assignment returns them to viewer access. To remove all access, review both sources.

| Action within a granted workspace | Viewer | Editor | Admin |
|---|:---:|:---:|:---:|
| Open contacts, notes, deals and the dashboard | Yes | Yes | Yes |
| Create or edit contacts and move deals | — | Yes | Yes |
| Use Creative Studio simulations | — | Yes | Yes |
| Manage the team and provider settings | — | — | Yes |

Open [Integrations](docs/screens/integrations.png) as the owner to set up a simulated Higgsfield account, Scenario project or Runway organization. The server generates dummy credentials. Test the connection, rotate keys, pause, resume, reauthorize a new target or disconnect. Try the [phone outage and recovery flow](docs/verification/F01.md#try-an-outage-and-recovery) and inspect the check history. Use only demo settings in this panel. Studio simulations run independently of these settings.

### Approve read-only support

Enroll an independent MFA operator with `npm run setup:support`. Agency owners who administer the client can then use **Team → Temporary support** to grant read-only access for 30 minutes by default, up to two hours. [Support setup and revocation](docs/verification/support.md) explains the separate portal, audit records and recovery steps.

### Inspect background jobs

As a client admin, open **Operations** after creating or editing a contact. The [worker guide](docs/verification/jobs.md) covers PostgreSQL processing, paused jobs and safe retries. The embedded demo records queued events only.

### Explore the sales workflow

1. Choose a client in the top bar. The sample clients are **Forma Studio** and **Harbor Dental**. Switch the overview between deal counts and amounts, then select a stage to see its contacts.
2. **Add contact** creates a person and one opportunity. Edit the person, filter by stage or use Ctrl/⌘ K to find a record. In **Contacts**, select rows to total their deal value. [Phone cards and desktop tables](docs/verification/F01-C.md) share the same selection when you resize. Reload to verify saved changes.
3. Open an existing contact and choose [Relationships & activity](docs/screens/relationships.png). Link two companies with the Billing role, add a second phone number or record a timeline note. These changes save independently of the Details form.
4. In **Contacts**, open [Advanced filters](docs/screens/advanced-filter.png). Try an exact international phone number or a custom field. Editors and admins can save personal views. Admins can export the current page of names, IDs and custom fields as JSON. See [field visibility and migration notes](docs/verification/P02.md).
5. As a client admin, choose **Contacts → Import CSV**. Try the [fictional sample](docs/examples/sample-contacts.csv), map `customer` to **Full name** and [review shared phone matches](docs/verification/P02.md#p02b--contact-imports). The demo supports up to 100 rows per CSV. Keep real customer files out of the prototype. See the [rollback and retention drill](docs/verification/P02.md#p02h--data-handling) for changed contacts, erasure exclusions and the 50,000-contact test.
6. Open a saved contact as a client admin and choose **Preferences**. Try a marketing grant, switch to reminders and check the result. See the [permission rules and erasure limits](docs/verification/P02.md#p02c--permission-to-contact).
7. In the [pipeline](docs/screens/pipeline.png), drag a deal between stages or use its stage selector. On phones, use **Show stage** to browse the board.
8. In [Creative Studio](docs/screens/creative-studio.png), edit the brief, change the palette, choose Higgsfield, Scenario or Runway Gen-4.5 and review a simulated estimate. Cancel a queued simulation or approve the sample concept.

The Creative Studio illustration is a local preview. Sample prices are illustrative. Simulations keep prompts local and spend no credits. The draft and simulated approval clear when you leave the studio. The separate [contract lab](tools/contract-lab/) tests provider request formats and failure handling with offline fixtures.

**Direct Runway API pilot** · [Setup and recovery](docs/agency-crm/runway.md). The optional paid path is off by default. A server operator can authorize one attempt for a selected workspace. Only a workspace admin can approve a paid render. Runway receives the approved prompt and fixed Gen-4.5 preset. Studio tracks the task and shows the ID for retrieval through Runway. Private video ingestion and in-app playback are still planned.

## Data boundary

- Next.js serves the app and the [CRM API](src/app/api/crm/route.ts). The server checks the origin of writes and uses opaque eight-hour HttpOnly sessions. Protected API calls and logout require the [session header](docs/verification/session-boundary.md#http-client-upgrade) returned by `GET /api/session`. Reload tabs after upgrading. The [access implementation notes](docs/verification/P01.md) describe the permission checks, upgrade procedure and remaining production requirements.
- [PGlite](https://pglite.dev/) persists PostgreSQL data in `.data/pgdata`. Use a single server process per directory. Set `GROOVY_DATA_DIR` to a separate empty directory for a fresh demo. Keep it outside any public directory.
- [CRM](db/001-crm.sql), [identity](db/002-access.sql), [integration](db/003-integrations.sql), [portfolio](db/004-portfolio.sql), [staff](db/005-staff.sql) and [pool](db/006-pools.sql) migrations run automatically in the embedded demo. [Outbox](db/007-outbox.sql), [support](db/008-support.sql), [workspace keys](db/009-workspace-keys.sql), [provider checks](db/010-integration-probes.sql), [Runway receipts](db/011-runway.sql), [generation checks](db/012-generation-fence.sql), [contact records](db/013-records.sql), [import receipts](db/014-imports.sql), [preferences](db/015-preferences.sql) and [contact disposition](db/016-disposition.sql) complete the current schema. The [policy inventory](db/policy-inventory.json) covers all 35 tables and the effective-access view. Twenty-one tables use forced row-level security. See the [P01 exit review](docs/verification/P01.md) for directory exceptions and test evidence. The transaction binds the workspace, user, session and request. A separate restricted role handles identity data. Composite keys prevent cross-workspace references. Version checks reject stale edits and stage changes are recorded in the same transaction.
- [Field encryption](src/server/protection.ts) uses separate random keys for client records, integration secrets and support reasons. AES-256-GCM binds fields to their workspace, purpose, generation, row and field. Review the [offline upgrade and recovery steps](docs/verification/F01.md#upgrade-and-recovery) before opening an existing installation. Workspace HMACs support duplicate primary email checks and exact filtering by contact points, tags and typed fields. Stages, amounts and relational metadata remain queryable. By default the local master key is stored beside the database in `.data/master.key`. To store the key separately, configure [`GROOVY_MASTER_KEY_FILE`](docs/verification/agency-onboarding.md#key-storage-and-recovery) before startup. Keep both private. Losing that key makes the encrypted fields unreadable.
- [PostgreSQL rotation and recovery](docs/verification/F01-H.md) require a maintenance window, a backup and the matching external root. Protected writes use READ COMMITTED. The [field inventory](db/field-inventory.json) covers all 242 columns.
- Production work includes managed key storage and rotation, independent restore drills, managed identity and recovery, live provider grants, budget reservations and protected media storage. See [data protection](docs/agency-crm/data-protection.md) and [video delivery](docs/agency-crm/video.md).

## Verify a change

Set up a fresh disposable [PostgreSQL test service](docs/verification/postgres.md#controls-and-repeatable-tests) and export `GROOVY_TEST_POSTGRES`. Install the application dependencies as above. Install the lab dependencies separately. The browser suite uses `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`, then `/usr/bin/chromium` if available, then Playwright's installed Chromium.

```sh
npm --prefix tools/contract-lab ci --ignore-scripts
npx playwright install chromium
npm run verify
```

| Command | Scope |
|---|---|
| `npm run verify:ui` | Check the pinned Inflect sources, adaptations and exclusions. See the [upstream comparison instructions](docs/inflect/README.md). |
| `npm run typecheck` and `npm run typecheck:ui` | Check the Next.js app and the complete UI workspace. |
| `npm run test:data` | Test the route handlers and real SQL policies, persistence, failed transactions, encryption and validation. Enforce [server coverage floors](.c8rc.json). |
| `npm run test:contracts` | Exercise all three provider contracts, database boundaries and private download links with [per-file coverage floors](tools/contract-lab/.c8rc.json). |
| `npm run verify:coverage` | Read both reports, check the five [server groups](tests/coverage-groups.json), reject untested modules and compare floors with a supplied base commit. |
| `npm run build` then `npm run test:e2e` | Build and test desktop and phone workflows in Chromium. The suite starts a separate server on port 3219 with a temporary database. |
| `npm run verify:browser` | Require the full Playwright report, [registered behaviors](tests/browser-inventory.json) and all [mobile captures](tests/e2e/mobile.json). |

Percentage floors apply to the listed server and lab code. Run `GROOVY_BASE_REVISION=$(git rev-parse origin/main) npm run verify` on a feature branch to reject lowered floors. Raise the floors when coverage improves. The broader mobile, accessibility and UI coverage goals are in the [quality plan](docs/agency-crm/mobile-quality.md).

## Design and planning

The [planning guide](docs/agency-crm/) connects the 23 phases to the CRM, marketing automation and resource management research, provider documentation, acceptance criteria and hardening assignments. It distinguishes planned capabilities from the working demo.

The complete `@inflect/ui` package is imported unchanged. The host supplies 200 UI, layout and hook source files with documented adaptations and omissions. CRM screens use English labels and USD amounts. Wider screen parity, internationalization and role-specific experiences remain in [UI01](docs/agency-crm/ui-port.md). The [upstream license](docs/inflect/LICENSE) and [notice](docs/inflect/NOTICE) are preserved for the imported sources.
