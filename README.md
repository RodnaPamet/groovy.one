# groovy.one

An agency CRM for managing sales and creative work across client accounts. The first build runs locally with two sample workspaces and 38 fictional contacts.

**Use fictional data only.** This prototype has no login. Anyone who can reach the app can operate both demo workspaces. Keep it on your own machine.

[Roadmap](docs/agency-crm/ROADMAP.md) · [80 implementation prompts](docs/agency-crm/backlog.csv) · [Inflect UI inventory](docs/inflect/) · [Mobile screenshot](docs/screens/phone.png)

![Sales dashboard for the fictional Forma Studio workspace](docs/screens/overview.png)

## Run the demo

Use Node.js 24 and npm. Run these commands from the repository root.

```sh
npm ci --ignore-scripts
npm run dev
```

Open [127.0.0.1:3000](http://127.0.0.1:3000). Initial startup creates the embedded PostgreSQL database and seeds it with examples. The app uses locally packaged fonts. No external database, login, API key or paid account is required.

1. Choose **Forma Studio** or **Harbor Dental** in the top bar. Switch the overview between deal counts and amounts, then select a stage to see its contacts.
2. **Add contact** creates a person and one opportunity. Edit the person, filter by stage or use Ctrl/⌘ K to find a record. Reload to verify saved changes.
3. In the [pipeline](docs/screens/pipeline.png), drag a deal between stages or use its stage selector. On phones, use **Show stage** to browse the board.
4. In [Creative Studio](docs/screens/creative-studio.png), edit the brief, change the palette, choose Higgsfield or Scenario and review a simulated estimate. Cancel a queued simulation or approve the sample concept.

The Creative Studio illustration is a local preview. Sample prices are illustrative. No prompt leaves the app, no video is rendered and no money is spent. The draft and simulated approval clear when you leave the studio. The separate [contract lab](tools/contract-lab/) tests provider request formats and failure handling with offline fixtures.

## Data boundary

- Next.js serves the app and the [CRM API](src/app/api/crm/route.ts). The default server binds to loopback. Local origin checks protect writes. The workspace selector uses a fixed demo allowlist. Production requires authenticated agency membership and permission checks.
- [PGlite](https://pglite.dev/) persists PostgreSQL data in `.data/pgdata`. Use a single server process per directory. Set `GROOVY_DATA_DIR` to a separate empty directory for a fresh demo. Keep it outside any public directory.
- The [schema](db/001-crm.sql) enforces row-level security on five tables. Each request runs under `app_user` with a transaction-local `app.tenant_id`. Composite keys prevent cross-workspace references. Version checks reject stale edits and stage changes are recorded in the same transaction.
- [Field encryption](src/server/protection.ts) uses AES-256-GCM for contact text and deal titles. It binds ciphertext to a workspace, row and field. A separate HMAC key supports duplicate email checks within a workspace. Stages, amounts and relational metadata remain queryable. The local master key is stored beside the database in `.data/master.key`. Keep both private. Losing that key makes the encrypted fields unreadable.
- Production work includes a separate privileged migration role, managed key storage and rotation, restore drills, a connection registry, provider grants, budget reservations, durable jobs and protected media storage. See [data protection](docs/agency-crm/data-protection.md) and [video delivery](docs/agency-crm/video.md).

## Verify a change

Install the application dependencies as above. Install the lab dependencies separately. The browser suite uses `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`, then `/usr/bin/chromium` if available, then Playwright's installed Chromium.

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
| `npm run test:contracts` | Exercise both simulated provider contracts and their database boundaries with [per-file coverage floors](tools/contract-lab/.c8rc.json). |
| `npm run verify:coverage` | Read both reports, reject missing or untested modules and compare the floors with a supplied base commit. |
| `npm run build` then `npm run test:e2e` | Build and test desktop and phone workflows in Chromium. The suite starts a separate server on port 3219 with a temporary database. |

Coverage floors apply only to the listed server and lab code. Run `GROOVY_BASE_REVISION=$(git rev-parse origin/main) npm run verify` on a feature branch to reject lowered floors. Raise the floors when coverage improves. The broader mobile, accessibility and UI coverage goals are in the [quality plan](docs/agency-crm/mobile-quality.md).

## Design and planning

The [planning guide](docs/agency-crm/) connects the 20 phases to the CRM research, provider documentation, acceptance criteria and hardening assignments. It distinguishes planned capabilities from the working demo.

The complete `@inflect/ui` package is imported unchanged. The host supplies 200 UI, layout and hook source files with documented adaptations and omissions. CRM screens use English labels and USD amounts. Wider screen parity, internationalization and role-specific experiences remain in [UI01](docs/agency-crm/ui-port.md). The [upstream license](docs/inflect/LICENSE) and [notice](docs/inflect/NOTICE) are preserved for the imported sources.
