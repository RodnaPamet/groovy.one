# groovy.one • Agency CRM, marketing operations and video roadmap

**One agency, separate client workspaces.** The product covers the path from enquiry to booked work and lets an agency generate an approved marketing video on demand. A client gets its own people, inbox, calendar, provider accounts, creative library and spending limit. Agencies can reuse a campaign recipe while leaving customer data, credentials, approvals and paid job history behind.

**Marketing operations in the pilot.** Connect [work, funding and automation](marketing-design.md) around one campaign per client offer. MW01 handles marketing work management (MWM), MR01 handles marketing resource management (MRM), and MA01 supplies marketing automation (MAP). Test one brief, one funded video and one consent-checked email journey before adding bulk sends. The [eight-product comparison](marketing-research.md) explains the choices and deferrals. These are planned capabilities. See [P02 verification](../verification/P02.md) for the status of records and imports. Consent and suppression in P02.C must precede outreach.

**Start with P00, UI01, P01 and F01 in that order.** Adopt the Inflect UI, mobile experience, transaction-scoped row security, per-workspace key management, integration registry and quality checks before importing real records. Run all three video providers through simulated transports. The first creative milestone is a private, approved, downloadable asset. Publication and outbound messages require separate authorization.

## Release sequence

| Milestone | Scope | Exit demonstration | Estimated effort |
|---|---|---|---|
| Internal alpha | P00–P04 including UI01 and F01 | Two isolated clients, encrypted records, mobile UI, connector administration, coverage gates, form to assigned deal | 23–38 engineer-weeks |
| Creative studio | V01–V02 | Higgsfield, Scenario and Runway connections, quote, spend approval, render, private ingest, media review and download | +7–12 |
| Working service | P05–P07 | A rep responds and books. A pending follow-up stops when the lead replies. Provider failures are recoverable. | +14–22 |
| Marketing operations | MW01, MR01, MA01 | Schedule a brief, approve funding, review a video and cancel a simulated follow-up on booking. | +14–22 |
| Agency pilot | P08–P09 | Deploy sanitized rules to B, preserve local edits and reconcile work, spend, approvals, handoffs and bookings. | +7–11 |
| Expansion options | P10–P12 | Independently fund a HighLevel migration bridge, bulk distribution, experiments and reviews, or client invoices. | +4–7, +4–6, +4–7 |
| Paid release | P13–P14 | Branded subscription, provisioning, usage, safe suspension and rehearsed recovery with an explicit feature list | +7–12 |
| Optional inbox AI | P15 | Human-reviewed drafts reduce reading and writing time in a controlled trial. Video generation is already in the pilot. | +3–5 |

**Planning assumptions.** The estimates include engineering tests and hardening. They assume an experienced team, managed identity and key services, one initial mail provider, one calendar provider, three text-to-video presets and one deployment region. Budget separately for product, design, independent review, sender registration, video credits, external approvals, pilot observation and legal review. Re-estimate after the UI01.A inventory, F01 and V01. The expanded pilot totals 65–105 engineer-weeks, up from 51–83. The added 14–22 includes the integration changes in existing phases. It assumes one channel, one approval process and one funding currency per plan. With three engineers at 75% planned capacity that is roughly 29–47 weeks of work before sequencing constraints and outside waits. Allow at least two pilot observation weeks. A paid release without P10–P12 or inbox AI totals 72–117 engineer-weeks. All 23 phases total 87–142. These are planning ranges.

**Dependencies.** Existing P identifiers are stable. UI01 follows the P00 proof and blocks P01. F01 follows P01 and blocks P02. V01 can start after F01 in parallel with P02–P04. V02 requires V01 and P04 and can run alongside P05–P07. MW01 can start after P04 alongside P05 and V02. MR01 joins MW01 with V02. MA01 requires P07, MW01 and MR01. P08 packages these definitions only after their hardening gates. P09 rehearses the complete campaign in two clients. After P09, P10, P11, P12 and P13 can proceed independently. Prioritize P10 if the first buyer requires migration. P14 requires P13 and all enabled modules to pass. Put later additions through P14 again. P15 is optional.

**Keep out of the first contract.** Full site and funnel design, course and community hosting, native phone dialer, social scheduling, ad management, arbitrary custom objects, native mobile apps, a marketplace, long-form video editing and autonomous outbound AI are deferred. Start with a responsive web app and short product clips. Later model choices and provider features require new validation and cost tests.

## How to run this plan

These plans live under `docs/agency-crm`. The [backlog](backlog.csv) contains 92 assignments in 23 phases. A dependency on a phase means its hardening gate has passed. Use a phase prompt for the complete phase or use A, B, C and H from the backlog as separate assignments. Each assignment should produce a reviewable change, its tests and evidence. H is the hardening step. Do not mark a phase complete until H passes. Report unrun checks explicitly.

Use the [full UI port checklist](ui-port.md), [architecture and pilot fixture](architecture.md), [data protection contract](data-protection.md), [mobile and coverage guide](mobile-quality.md) and [video implementation plan](video.md). Use the [Higgsfield](higgsfield.md), [Scenario](scenario.md) and [Runway](runway.md) contracts for request examples and [tools/contract-lab](../../tools/contract-lab) for offline tests. The lab tests a limited set of contracts. The direct Runway pilot is disabled by default and requires separate operator configuration.

Review [GoHighLevel](highlevel.md), [other CRMs](peers.md), [REA findings](rea.md), [Inflect](inflect.md) and [Islestone](islestone.md) as relevant. Use the local [UI package](../../packages/ui), [provenance records](../inflect/) and [pinned upstream reference](https://github.com/RodnaPamet/inflect-compliance/tree/beaa06b9b3ed97319fdea1e137ef02837e1a4f92). Compare pinned files and dependency requirements before integrating. The historical migrations, tests and raw app modules are reference material. Adapt them to the new schema, permissions, secrets and deployment environment.

## Phase index

| Phase | Accountable team | Depends on | Engineer-weeks |
|---|---|---|---|
| P00 • Pilot contract and proof of reuse | Product + tech lead | None | 1–2 |
| UI01 • Full neutral Inflect UI port | Design systems + quality | P00 | 4–7 |
| P01 • Agency switcher and tenant isolation | Platform | UI01 | 4–6 |
| F01 • Encrypted data, integrations and mobile | Platform + quality | P01 | 5–8 |
| P02 • People, companies and consent | CRM core | F01 | 4–6 |
| P03 • Opportunity board and daily work | CRM core | P02 | 3–5 |
| P04 • Lead capture and assignment | Acquisition | P03 | 2–4 |
| V01 • Higgsfield, Scenario and Runway adapters | Integrations + finance | F01 | 3–5 |
| V02 • On-demand marketing video studio | Creative tools + product | V01, P04 | 4–7 |
| P05 • Shared inbox and safe delivery | Messaging | P02, P04 | 5–8 |
| P06 • Availability and booking | Scheduling | P03, P05 | 4–6 |
| P07 • Versioned workflows | Automation | P04, P05, P06 | 5–8 |
| MW01 • Marketing work and capacity | Marketing operations + CRM | P04 | 4–6 |
| MR01 • Marketing budgets and creative governance | Creative operations + finance | MW01, V02 | 5–8 |
| MA01 • Marketing automation and sales handoff | Marketing automation + messaging | P07, MW01, MR01 | 5–8 |
| P08 • Client templates and rollout | Agency platform | P07, MW01, MR01, MA01 | 4–6 |
| P09 • Client reporting and closed pilot | Analytics + customer success | P08, V02 | 3–5 |
| P10 • Migration and integration API | Integrations | P09 | 4–7 |
| P11 • Bulk campaigns, experiments and reviews | Growth | P09 | 4–6 |
| P12 • Quotes, invoices and collection | Commerce | P09 | 4–7 |
| P13 • Agency plans and white label | Agency platform + finance | P08, P09 | 4–7 |
| P14 • Production readiness and rollout | Reliability + product | P09, P13 and all enabled modules | 3–5 |
| P15 • Optional inbox AI assistance | Product + applied AI | P14 | 3–5 |

## P00 • Pilot contract and proof of reuse

Prove that a small agency can run two clients in one product. Pick one vertical, one country and one channel for a closed pilot. Use synthetic records until those choices are confirmed.

**Lead** — Product + tech lead\
**Depends on** — None\
**Estimate** — 1–2 engineer-weeks\
**Reuse** — Read the HighLevel and peer comparisons. Inspect the local Inflect package, its tsconfig and real tokens. Use the versioned SDK evidence to define migration unknowns.

### P00.A • Define the day in the life

Walk an agency operator, client manager and rep through onboarding, a new lead, a missed appointment and a monthly review. Write a job map, baseline time and data inventory. Mark interviews as pending until conducted. Choose creative approvers, credential ownership, cost ceilings and commercial permissions for all three video providers. Confirm the marketing planner, budget approver, reviewer, sender, attribution window, recipient timezone rule and capacity calendar for the pilot.

**Acceptance** — Each job has an actor, trigger, completion metric, fallback and decision owner. Record one traced brief-to-booking example and mark unresolved finance or outreach decisions as holds.

### P00.B • Build a thin UI proof

Extend the existing TypeScript Next.js workspace with the pinned Inflect package. Keep this proof in English. Render a client switcher, two fixture contact rows and a detail panel. Compile Tailwind and both themes. Record import graph and third-party notices. Exercise the existing Inflect mobile shell and use the exact checked-in Jest floors as the target for each populated source group. Register the coverage report count and current CRM behavior inventory.

**Acceptance** — Production build passes. Light and dark snapshots at 390 and 1440 px show the active client and working keyboard focus.

### P00.C • Freeze the contract

Write architecture decisions for agency versus workspace, permission intersections, imports, provider sandbox, deletion, regions and evidence retention. Save fixture A/B and sample event envelopes in tests.

**Acceptance** — A single local command rebuilds the example and validates its synthetic dataset. Every missing business input has an explicit provisional choice.

### P00.H • Hardening • Harden the proof

Run the package boundary check, audit licenses and rendered contrast, and test a long client name. Check the sample contains no live identifiers, secrets, tracking or outbound requests. Document any checks that still require interviews. Prove a missing coverage artifact and a deliberately clipped mobile action fail CI. Start a three-profile baseline.

**Acceptance** — A clean checkout can reproduce the proof. No app-domain import enters the UI package and unresolved rights are quarantined.

**Exit gate** — Approve one pilot brief, an owner for messaging rules and the fixture run. An unvalidated brief permits prototype work only.

**Rollback** — Keep the proof isolated and retain the signed decisions and screenshots. Remove the demo from production routes.

### P00 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P00 — Pilot contract and proof of reuse. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Prove that a small agency can run two clients in one product. Pick one vertical, one country and one channel for a closed pilot. Use synthetic records until those choices are confirmed.
Prerequisites — None. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Read the HighLevel and peer comparisons. Inspect the local Inflect package, its tsconfig and real tokens. Use the versioned SDK evidence to define migration unknowns.
P00.A Define the day in the life — Walk an agency operator, client manager and rep through onboarding, a new lead, a missed appointment and a monthly review. Write a job map, baseline time and data inventory. Mark interviews as pending until conducted. Choose creative approvers, credential ownership, cost ceilings and commercial permissions for all three video providers. Confirm the marketing planner, budget approver, reviewer, sender, attribution window, recipient timezone rule and capacity calendar for the pilot.
Proof — Each job has an actor, trigger, completion metric, fallback and decision owner. Record one traced brief-to-booking example and mark unresolved finance or outreach decisions as holds.
P00.B Build a thin UI proof — Extend the existing TypeScript Next.js workspace with the pinned Inflect package. Keep this proof in English. Render a client switcher, two fixture contact rows and a detail panel. Compile Tailwind and both themes. Record import graph and third-party notices. Exercise the existing Inflect mobile shell and use the exact checked-in Jest floors as the target for each populated source group. Register the coverage report count and current CRM behavior inventory.
Proof — Production build passes. Light and dark snapshots at 390 and 1440 px show the active client and working keyboard focus.
P00.C Freeze the contract — Write architecture decisions for agency versus workspace, permission intersections, imports, provider sandbox, deletion, regions and evidence retention. Save fixture A/B and sample event envelopes in tests.
Proof — A single local command rebuilds the example and validates its synthetic dataset. Every missing business input has an explicit provisional choice.
P00.H Harden the proof — Run the package boundary check, audit licenses and rendered contrast, and test a long client name. Check the sample contains no live identifiers, secrets, tracking or outbound requests. Document any checks that still require interviews. Prove a missing coverage artifact and a deliberately clipped mobile action fail CI. Start a three-profile baseline.
Proof — A clean checkout can reproduce the proof. No app-domain import enters the UI package and unresolved rights are quarantined.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Approve one pilot brief, an owner for messaging rules and the fixture run. An unvalidated brief permits prototype work only.
Recovery to demonstrate — Keep the proof isolated and retain the signed decisions and screenshots. Remove the demo from production routes.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P00.md. Keep personal data and secrets out of it.
```

## UI01 • Full neutral Inflect UI port

Deliver every reusable Inflect presentation component as a tested local primitive or host adapter. Keep workspace services, account data and compliance-specific behavior outside the library.

**Lead** — Design systems + quality\
**Depends on** — P00\
**Estimate** — 4–7 engineer-weeks\
**Reuse** — Read docs/agency-crm/ui-port.md and docs/inflect/README.md. Start from packages/ui, the host files in src and the pinned Inflect source. Use node scripts/check-inflect-ui.mjs to verify provenance.

Use the [inventory and coverage checklist](ui-port.md) to decide what moves into the host. P00 supplies an English prototype. UI01 closes the remaining UI work before P01 connects real permissions.

### UI01.A • Account for the complete UI surface

Compare the upstream commit with the package lock and host inventory. Classify each of the 488 candidate TS/TSX paths as copy, adapt, equivalent or excluded. Trace transitive dependencies, CSS, fonts, translations and tests. Record a local path, reason, owner and proof for each decision. Remove duplicate primitives and document local patches.

**Acceptance** — Every candidate has exactly one decision. Unexplained omissions, missing dependencies and unauthorized assets fail the inventory check.

### UI01.B • Port neutral controls and layouts

Retain the complete @inflect/ui workspace and source subpaths. Complete reusable forms, pickers, tables, filters, dashboards, charts, shell, navigation, command palette, overlays and mobile interactions in the host. Inject data, routes, permissions and formatting. Supply synthetic examples for all interactive states and typed fixtures for helper modules.

**Acceptance** — The isolated package typecheck and host production build pass with one copy per peer. Every included component resolves and has a demonstration or a test. No compliance domain import reaches the library.

### UI01.C • Verify themes, language and input modes

Verify all 47 contract variables against both host themes. Extend the English proof to Bulgarian. Exercise keyboard, screen reader, touch, reduced motion and responsive resizing with synthetic Alpha and Beta workspaces. Test overlays, search, validation, bulk actions, chart alternatives and theme persistence.

**Acceptance** — Every exposed message resolves in both languages. Cards and overlays switch correctly at 639, 640, 767 and 768 px. No stale selection, private value or focus trap survives a workspace switch.

### UI01.H • Hardening • Enforce coverage and rehearse rollback

Run the inventory, import boundary, rendered behavior, E2E, phone and coverage gates from ui-port.md. Prove each fails when its protected behavior is removed. Verify no real connector, donor route or customer record is reachable. Restore the last compatible package, host and theme together, then rerun the English proof.

**Acceptance** — All neutral candidates have working local implementations or tested equivalents. Every high-risk interaction has an executing regression. All required captures and coverage reports exist, and injected failures block CI.

**Exit gate** — Approve the reviewed inventory, rendered behavior matrix, mobile checks, translations, licensing evidence and rollback record before P01. A package copy by itself leaves UI01 open.

**Rollback** — Restore the previously verified dependency lock, local package, host adapters, tokens and catalogs together. Keep the P00 proof usable and disable unfinished routes.

### UI01 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment UI01 — Full neutral Inflect UI port. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Deliver every reusable Inflect presentation component as a tested local primitive or host adapter. Keep workspace services, account data and compliance-specific behavior outside the library.
Prerequisites — P00. Check the English prototype and its synthetic fixtures first.
Reuse — Read docs/agency-crm/ui-port.md and docs/inflect/README.md. Start from packages/ui, the host files in src and the pinned Inflect source. Use node scripts/check-inflect-ui.mjs to verify provenance.
UI01.A Account for the complete UI surface — Compare the upstream commit with the package lock and host inventory. Classify each of the 488 candidate TS/TSX paths as copy, adapt, equivalent or excluded. Trace transitive dependencies, CSS, fonts, translations and tests. Record a local path, reason, owner and proof for each decision. Remove duplicate primitives and document local patches.
Proof — Every candidate has exactly one decision. Unexplained omissions, missing dependencies and unauthorized assets fail the inventory check.
UI01.B Port neutral controls and layouts — Retain the complete @inflect/ui workspace and source subpaths. Complete reusable forms, pickers, tables, filters, dashboards, charts, shell, navigation, command palette, overlays and mobile interactions in the host. Inject data, routes, permissions and formatting. Supply synthetic examples for all interactive states and typed fixtures for helper modules.
Proof — The isolated package typecheck and host production build pass with one copy per peer. Every included component resolves and has a demonstration or a test. No compliance domain import reaches the library.
UI01.C Verify themes, language and input modes — Verify all 47 contract variables against both host themes. Extend the English proof to Bulgarian. Exercise keyboard, screen reader, touch, reduced motion and responsive resizing with synthetic Alpha and Beta workspaces. Test overlays, search, validation, bulk actions, chart alternatives and theme persistence.
Proof — Every exposed message resolves in both languages. Cards and overlays switch correctly at 639, 640, 767 and 768 px. No stale selection, private value or focus trap survives a workspace switch.
UI01.H Enforce coverage and rehearse rollback — Run the inventory, import boundary, rendered behavior, E2E, phone and coverage gates from ui-port.md. Prove each fails when its protected behavior is removed. Verify no real connector, donor route or customer record is reachable. Restore the last compatible package, host and theme together, then rerun the English proof.
Proof — All neutral candidates have working local implementations or tested equivalents. Every high-risk interaction has an executing regression. All required captures and coverage reports exist, and injected failures block CI.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Approve the reviewed inventory, rendered behavior matrix, mobile checks, translations, licensing evidence and rollback record before P01. A package copy by itself leaves UI01 open.
Recovery to demonstrate — Restore the previously verified dependency lock, local package, host adapters, tokens and catalogs together. Keep the P00 proof usable and disable unfinished routes.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/UI01.md. Keep personal data and secrets out of it.
```

## P01 • Agency switcher and tenant isolation

Give agency staff a portfolio view and client users a single workspace. Every screen, job and file must have an accountable actor and a verifiable scope.

**Lead** — Platform\
**Depends on** — UI01\
**Estimate** — 4–6 engineer-weeks\
**Reuse** — UI01 AppShellFrame and workspace-scoped view state, Inflect firm-client assignments, runInTenantContext, job context and audit patterns. Rebuild roles and authorization for CRM.

### P01.A • Define grants

Model Agency, Workspace, User, Membership, Assignment and Entitlement. Require MFA for privileged users, expiring invitations and grant provenance. Separate account administration, contact access, sends, export and billing.

**Acceptance** — Removing an agency assignment preserves independent client invitations. A plan upgrade alone grants no row access.

### P01.B • Enforce isolation

Use scoped transactions, PostgreSQL row-level security (RLS), composite foreign keys, explicit job principals and a transactional outbox. Provide time-limited, approved support access. Add audit events, request IDs and encrypted provider references. Adopt Inflect runInTenantContext and runInTenantJobContext, SET LOCAL ROLE app_user and app.tenant_id. Require FORCE RLS, request identity, a nonprivileged runtime pool and no broad non-application bypass.

**Acceptance** — A foreign workspace ID fails at service and database layers, also through a reused pool connection. Outbox and business writes commit or fail together.

### P01.C • Make context visible

Implement portfolio, search, workspace switch, invitations and role editor. Change URL, cancel in-flight requests and partition caches, uploads, downloads and saved state. Display workspace in action dialogs.

**Acceptance** — Revocation takes effect on the next protected operation. Two tabs show the correct client even when old queries return late.

### P01.H • Hardening • Harden the boundary

Run positive and negative role tests with two agencies and three workspaces using the real app DB role. Exercise direct URLs, jobs, cache, logs, file URLs and stale grants. Disable and restore an account during a job. Require one database policy classification for every new scoped model. Prove a pooled request after rollback cannot inherit an old workspace.

**Acceptance** — Zero foreign rows, files or counts. Every denied privileged action has a redacted audit trail. Suspended jobs stay paused until reviewed.

**Exit gate** — Demonstrate grant, switch, revoke and restore with no manual SQL. Make the isolation suite a required CI check.

**Rollback** — Disable delegation and pause workers. Keep direct access subject to normal policies. Never bypass RLS as a fallback.

### P01 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P01 — Agency switcher and tenant isolation. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Give agency staff a portfolio view and client users a single workspace. Every screen, job and file must have an accountable actor and a verifiable scope.
Prerequisites — UI01. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — UI01 AppShellFrame and workspace-scoped view state, Inflect firm-client assignments, runInTenantContext, job context and audit patterns. Rebuild roles and authorization for CRM.
P01.A Define grants — Model Agency, Workspace, User, Membership, Assignment and Entitlement. Require MFA for privileged users, expiring invitations and grant provenance. Separate account administration, contact access, sends, export and billing.
Proof — Removing an agency assignment preserves independent client invitations. A plan upgrade alone grants no row access.
P01.B Enforce isolation — Use scoped transactions, PostgreSQL row-level security (RLS), composite foreign keys, explicit job principals and a transactional outbox. Provide time-limited, approved support access. Add audit events, request IDs and encrypted provider references. Adopt Inflect runInTenantContext and runInTenantJobContext, SET LOCAL ROLE app_user and app.tenant_id. Require FORCE RLS, request identity, a nonprivileged runtime pool and no broad non-application bypass.
Proof — A foreign workspace ID fails at service and database layers, also through a reused pool connection. Outbox and business writes commit or fail together.
P01.C Make context visible — Implement portfolio, search, workspace switch, invitations and role editor. Change URL, cancel in-flight requests and partition caches, uploads, downloads and saved state. Display workspace in action dialogs.
Proof — Revocation takes effect on the next protected operation. Two tabs show the correct client even when old queries return late.
P01.H Harden the boundary — Run positive and negative role tests with two agencies and three workspaces using the real app DB role. Exercise direct URLs, jobs, cache, logs, file URLs and stale grants. Disable and restore an account during a job. Require one database policy classification for every new scoped model. Prove a pooled request after rollback cannot inherit an old workspace.
Proof — Zero foreign rows, files or counts. Every denied privileged action has a redacted audit trail. Suspended jobs stay paused until reviewed.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Demonstrate grant, switch, revoke and restore with no manual SQL. Make the isolation suite a required CI check.
Recovery to demonstrate — Disable delegation and pause workers. Keep direct access subject to normal policies. Never bypass RLS as a fallback.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P01.md. Keep personal data and secrets out of it.
```

## F01 • Encrypted data, integrations and mobile

Make Inflect’s isolation, encryption, integration registry, responsive views and CI ratchets prerequisites for every feature that stores customer data. Follow data-protection.md and mobile-quality.md.

**Lead** — Platform + quality\
**Depends on** — P01\
**Estimate** — 5–8 engineer-weeks\
**Reuse** — Use the upstream references pinned in inflect.md and data-protection.md. Start from db-context, tenant-key-manager, tenant-sealed, encrypted-fields, registry, connection-health, DataTable and mobile-ratchet. Test the contracts in tools/contract-lab before changing them.

### F01.A • Secure records and keys

Extend P01 with Inflect-style transaction scope for requests, reads and jobs. Require ENABLE and FORCE RLS, composite tenant references and schema inventory. Provision KMS-wrapped per-workspace keys, AES-256-GCM field envelopes with context binding, purpose-separated HMAC indexes and encryption for object storage, volumes, WAL and backups.

**Acceptance** — Inspect a raw storage canary for each field class. A missing key, ciphertext swap or wrong workspace fails closed. RLS denies unscoped reads and cross-workspace writes under the runtime role.

### F01.B • Create one connection service

Port the registry and connection lifecycle to typed capabilities. Validate config separately from credentials. Provide connection owner, masked settings, safe probe, rotation, disconnect, audit, throttling, bounded transport, health and tenant-scoped receipts. Keep send, sync and paid render permissions separate.

**Acceptance** — Changing provider or project requires a new binding and invalidates outstanding grants. Secrets never appear in form loads, diagnostics or browser logs. A revoked worker stops without removing its audit trail.

### F01.C • Ship the responsive shell and checks

Use Inflect mobile drawer, card fallback, bottom sheets and safe-area hooks. Make the same permitted actions work in both layouts. Register actual CRM inventory and behavioral tests. Keep the upstream percentage floors for populated groups and require every CI report. Start a mobile route list with real seeded states.

**Acceptance** — Resize across 639, 640, 767 and 768 px. No lost selection or duplicate action. Missing coverage, an empty registered group, a lost E2E spec or a clipped approval must fail the build.

### F01.H • Hardening • Harden platform invariants

Run 1,000 pooled transactions across four workspaces with rollback, raw access, upsert and revoked jobs. Interrupt key rotation with two app processes and a worker, resume and restore in isolation. Simulate lost keys, credential swaps and missing mobile fixtures. Test that lower floors cannot merge silently.

**Acceptance** — No data leak, plaintext protected value or stale active key generation after rotation. All protected fields and tables classified. Restore from backup proves access with current keys and reenforces revocations.

**Exit gate** — Require a repeatable migrated PostgreSQL run, scope inventory, restore report, connector outage test, mobile evidence and verified ratchet failures before customer imports.

**Rollback** — Block affected writes and provider commands. Keep keys available for authorized recovery. Restore compatible ciphertext readers and replay journals without relaxing RLS or CI thresholds.

### F01 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment F01 — Encrypted data, integrations and mobile. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Make Inflect’s isolation, encryption, integration registry, responsive views and CI ratchets prerequisites for every feature that stores customer data. Follow data-protection.md and mobile-quality.md.
Prerequisites — P01. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Use the upstream references pinned in inflect.md and data-protection.md. Start from db-context, tenant-key-manager, tenant-sealed, encrypted-fields, registry, connection-health, DataTable and mobile-ratchet. Test the contracts in tools/contract-lab before changing them.
F01.A Secure records and keys — Extend P01 with Inflect-style transaction scope for requests, reads and jobs. Require ENABLE and FORCE RLS, composite tenant references and schema inventory. Provision KMS-wrapped per-workspace keys, AES-256-GCM field envelopes with context binding, purpose-separated HMAC indexes and encryption for object storage, volumes, WAL and backups.
Proof — Inspect a raw storage canary for each field class. A missing key, ciphertext swap or wrong workspace fails closed. RLS denies unscoped reads and cross-workspace writes under the runtime role.
F01.B Create one connection service — Port the registry and connection lifecycle to typed capabilities. Validate config separately from credentials. Provide connection owner, masked settings, safe probe, rotation, disconnect, audit, throttling, bounded transport, health and tenant-scoped receipts. Keep send, sync and paid render permissions separate.
Proof — Changing provider or project requires a new binding and invalidates outstanding grants. Secrets never appear in form loads, diagnostics or browser logs. A revoked worker stops without removing its audit trail.
F01.C Ship the responsive shell and checks — Use Inflect mobile drawer, card fallback, bottom sheets and safe-area hooks. Make the same permitted actions work in both layouts. Register actual CRM inventory and behavioral tests. Keep the upstream percentage floors for populated groups and require every CI report. Start a mobile route list with real seeded states.
Proof — Resize across 639, 640, 767 and 768 px. No lost selection or duplicate action. Missing coverage, an empty registered group, a lost E2E spec or a clipped approval must fail the build.
F01.H Harden platform invariants — Run 1,000 pooled transactions across four workspaces with rollback, raw access, upsert and revoked jobs. Interrupt key rotation with two app processes and a worker, resume and restore in isolation. Simulate lost keys, credential swaps and missing mobile fixtures. Test that lower floors cannot merge silently.
Proof — No data leak, plaintext protected value or stale active key generation after rotation. All protected fields and tables classified. Restore from backup proves access with current keys and reenforces revocations.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Require a repeatable migrated PostgreSQL run, scope inventory, restore report, connector outage test, mobile evidence and verified ratchet failures before customer imports.
Recovery to demonstrate — Block affected writes and provider commands. Keep keys available for authorized recovery. Restore compatible ciphertext readers and replay journals without relaxing RLS or CI thresholds.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/F01.md. Keep personal data and secrets out of it.
```

## P02 • People, companies and consent

Let a client import a messy spreadsheet, resolve duplicates and open a trustworthy contact record without accidentally enabling outreach.

**Lead** — CRM core\
**Depends on** — F01\
**Estimate** — 4–6 engineer-weeks\
**Reuse** — Inflect table, sheet, filter and CSV guards. Islestone typed fields and saved-view ideas. Use HighLevel matching conflicts and HubSpot associations as test cases.

### P02.A • Build the record graph

Store contacts, companies, directional associations, multiple contact points, tags, owners and typed custom fields. Add timeline, notes, search, saved views, field visibility and keyset pagination. Encrypt contact values, notes and typed sensitive fields. Use workspace HMAC exact lookup for normalized email and phone. Avoid unapproved free-text search or encrypted sorting.

**Acceptance** — One person can be billing contact for two companies. Missing, false and zero remain distinct in filters and exports.

### P02.B • Stage and reconcile imports

Implement mapping, locale/phone normalization, dry run, row errors, batch journal and restart. Prefer workspace + source + source ID. Treat conflicting email and phone as review items. Require a survivor preview and preserve aliases and all references. Reseal changed identities after a merge. Delete temporary staged uploads on schedule and protect import errors from copying source values.

**Acceptance** — Replay the same batch twice. Counts stay fixed. Two people sharing a switchboard remain separate. A concurrent edit blocks stale merge approval.

### P02.C • Record permission to contact

Append consent and suppression events by workspace, sender, contact point, channel and purpose with evidence, time and policy version. Build a preference view, restricted export and erasure request path. Expose a point-in-time eligibility check and an invalidation event for downstream audience, score and trace owners.

**Acceptance** — An imported blank never grants consent. Merge keeps the stricter suppression until resolved. Export rechecks current row and field access. Withdraw permission for one purpose and prove another purpose cannot inherit the original grant.

### P02.H • Hardening • Harden data handling

Test field revocation against cached views, malicious spreadsheet formulas, invalid encodings, batch rollback, retention exceptions and erased contacts returning through a reimport. Load a 50k contact fixture per busy client.

**Acceptance** — No formula executes in the supported export test. Reimport honors suppression and deletion rules. Report p95 and query plan for the top three views.

**Exit gate** — All input rows reconcile to created, linked, rejected or review. Prove a restricted rep cannot infer a hidden field through sorting or totals.

**Rollback** — Stop imports. Compensate only unchanged batch-owned rows using the journal, retain suppression evidence and queue subsequent edits for review.

### P02 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P02 — People, companies and consent. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Let a client import a messy spreadsheet, resolve duplicates and open a trustworthy contact record without accidentally enabling outreach.
Prerequisites — F01. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Inflect table, sheet, filter and CSV guards. Islestone typed fields and saved-view ideas. Use HighLevel matching conflicts and HubSpot associations as test cases.
P02.A Build the record graph — Store contacts, companies, directional associations, multiple contact points, tags, owners and typed custom fields. Add timeline, notes, search, saved views, field visibility and keyset pagination. Encrypt contact values, notes and typed sensitive fields. Use workspace HMAC exact lookup for normalized email and phone. Avoid unapproved free-text search or encrypted sorting.
Proof — One person can be billing contact for two companies. Missing, false and zero remain distinct in filters and exports.
P02.B Stage and reconcile imports — Implement mapping, locale/phone normalization, dry run, row errors, batch journal and restart. Prefer workspace + source + source ID. Treat conflicting email and phone as review items. Require a survivor preview and preserve aliases and all references. Reseal changed identities after a merge. Delete temporary staged uploads on schedule and protect import errors from copying source values.
Proof — Replay the same batch twice. Counts stay fixed. Two people sharing a switchboard remain separate. A concurrent edit blocks stale merge approval.
P02.C Record permission to contact — Append consent and suppression events by workspace, sender, contact point, channel and purpose with evidence, time and policy version. Build a preference view, restricted export and erasure request path. Expose a point-in-time eligibility check and an invalidation event for downstream audience, score and trace owners.
Proof — An imported blank never grants consent. Merge keeps the stricter suppression until resolved. Export rechecks current row and field access. Withdraw permission for one purpose and prove another purpose cannot inherit the original grant.
P02.H Harden data handling — Test field revocation against cached views, malicious spreadsheet formulas, invalid encodings, batch rollback, retention exceptions and erased contacts returning through a reimport. Load a 50k contact fixture per busy client.
Proof — No formula executes in the supported export test. Reimport honors suppression and deletion rules. Report p95 and query plan for the top three views.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — All input rows reconcile to created, linked, rejected or review. Prove a restricted rep cannot infer a hidden field through sorting or totals.
Recovery to demonstrate — Stop imports. Compensate only unchanged batch-owned rows using the journal, retain suppression evidence and queue subsequent edits for review.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P02.md. Keep personal data and secrets out of it.
```

## P03 • Opportunity board and daily work

Help a rep decide whom to call next. Track several opportunities per contact without sharing their stage history or follow-ups.

**Lead** — CRM core\
**Depends on** — P02\
**Estimate** — 3–5 engineer-weeks\
**Reuse** — Adapt Islestone board-model and keyboard interactions. Wrap Inflect host table, combobox, bulk action and side panel. Follow Pipedrive’s next-activity approach.

### P03.A • Model the pipeline

Add pipelines, ordered stages, one active stage per deal, owner, currency plus minor units, probability, expected close, status and loss reasons. Keep append-only stage visits with actor, time and previous version.

**Acceptance** — A contact has two deals in different pipelines. Moving or winning one leaves the other open. Retiring a populated stage requires a mapping.

### P03.B • Deliver board and list

Synchronize list, board, detail drawer and saved filters. Provide drag, keyboard and explicit Move actions. Guard transitions with an expected version, required fields and a visible retry path.

**Acceptance** — Two reps move one card concurrently. One wins, the other sees the new state. Exactly one transition event is committed.

### P03.C • Drive the workday

Link tasks and notes to contact and optional deal. Build Today, overdue and missing-next-action queues. Allow assignment, snooze, complete and schedule-next. Show a stage aging badge and owner workload. Give follow-ups a stable origin key and a typed handoff outcome for future work and scoring rules.

**Acceptance** — Finishing one task promotes the next. Time boundaries use client timezone. Reopening retains earlier outcomes in history. Duplicate handoff events produce one activity and one assignee.

### P03.H • Hardening • Harden state changes

Exercise concurrent bulk moves, inactive owners, archived stages, currency separation and keyboard-only operation. Compare board and list IDs after 100 randomized transitions with stale writes.

**Acceptance** — No orphaned deal, duplicate history or lost update. Totals match by currency and visible scope. A failed optimistic move restores focus and position.

**Exit gate** — One rep can qualify, lose, reopen and win from either view. Every open opportunity can be found by next action or missing action.

**Rollback** — Disable board writes and bulk actions. Keep the list and history accessible and rebuild projections from recorded transitions.

### P03 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P03 — Opportunity board and daily work. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Help a rep decide whom to call next. Track several opportunities per contact without sharing their stage history or follow-ups.
Prerequisites — P02. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Adapt Islestone board-model and keyboard interactions. Wrap Inflect host table, combobox, bulk action and side panel. Follow Pipedrive’s next-activity approach.
P03.A Model the pipeline — Add pipelines, ordered stages, one active stage per deal, owner, currency plus minor units, probability, expected close, status and loss reasons. Keep append-only stage visits with actor, time and previous version.
Proof — A contact has two deals in different pipelines. Moving or winning one leaves the other open. Retiring a populated stage requires a mapping.
P03.B Deliver board and list — Synchronize list, board, detail drawer and saved filters. Provide drag, keyboard and explicit Move actions. Guard transitions with an expected version, required fields and a visible retry path.
Proof — Two reps move one card concurrently. One wins, the other sees the new state. Exactly one transition event is committed.
P03.C Drive the workday — Link tasks and notes to contact and optional deal. Build Today, overdue and missing-next-action queues. Allow assignment, snooze, complete and schedule-next. Show a stage aging badge and owner workload. Give follow-ups a stable origin key and a typed handoff outcome for future work and scoring rules.
Proof — Finishing one task promotes the next. Time boundaries use client timezone. Reopening retains earlier outcomes in history. Duplicate handoff events produce one activity and one assignee.
P03.H Harden state changes — Exercise concurrent bulk moves, inactive owners, archived stages, currency separation and keyboard-only operation. Compare board and list IDs after 100 randomized transitions with stale writes.
Proof — No orphaned deal, duplicate history or lost update. Totals match by currency and visible scope. A failed optimistic move restores focus and position.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — One rep can qualify, lose, reopen and win from either view. Every open opportunity can be found by next action or missing action.
Recovery to demonstrate — Disable board writes and bulk actions. Keep the list and history accessible and rebuild projections from recorded transitions.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P03.md. Keep personal data and secrets out of it.
```

## P04 • Lead capture and assignment

Turn a client’s form submission into one assigned, traceable lead. Give staff a recovery queue when identity or ownership is uncertain.

**Lead** — Acquisition\
**Depends on** — P03\
**Estimate** — 2–4 engineer-weeks\
**Reuse** — Adapt Islestone Zod intake definitions and field rendering. Use the P02 conflict queue and P03 deal commands. Keep public handlers isolated from staff routes.

### P04.A • Publish versioned forms

Build a field picker, validation, accessible errors, preview, publish and embed for a single hosted form. Bind each public ID to one workspace and immutable schema. Version the consent copy separately from the form.

**Acceptance** — An old embed submits against its published schema or gets a clear expiry. No client-supplied workspace overrides the binding.

### P04.B • Capture source and identity

Persist submission ID, campaign parameters, first and last eligible touch, referring domain and consent proof under the selected privacy policy. Deduplicate transport retries separately from people. Route ambiguous records to review. Keep a workspace-scoped tracking reference that MW01 can bind to a campaign later.

**Acceptance** — A retried request creates one submission. A later new inquiry by the same person preserves first touch and records a second intent. A foreign tracking token never exposes another client or changes their outcomes.

### P04.C • Route to an owner

Configure coverage hours, eligible roster, round robin and fallback inbox. Atomically claim the lead, create the initial deal and due task, and start a response timer. Show unassigned and failed submissions.

**Acceptance** — A disabled rep is skipped. A roster with no available member raises one manager alert and retains the original submission.

### P04.H • Hardening • Harden public intake

Limit payload, rate and allowed fields. Test spam quarantine, forged workspace fields, replay during timeout, two workers claiming at once and withdrawal of a form version. Ensure confirmation hides contact existence.

**Acceptance** — 100 deliveries of one submission yield one processing outcome, at most one new deal and one first task. Quarantine is reviewable without exposing other clients.

**Exit gate** — Trace a form submit to owner, source, due task and consent evidence. Reprocess a failed assignment without making a second deal.

**Rollback** — Unpublish affected forms or switch to receipt-only mode. Preserve accepted submissions and replay unassigned items after repair.

### P04 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P04 — Lead capture and assignment. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Turn a client’s form submission into one assigned, traceable lead. Give staff a recovery queue when identity or ownership is uncertain.
Prerequisites — P03. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Adapt Islestone Zod intake definitions and field rendering. Use the P02 conflict queue and P03 deal commands. Keep public handlers isolated from staff routes.
P04.A Publish versioned forms — Build a field picker, validation, accessible errors, preview, publish and embed for a single hosted form. Bind each public ID to one workspace and immutable schema. Version the consent copy separately from the form.
Proof — An old embed submits against its published schema or gets a clear expiry. No client-supplied workspace overrides the binding.
P04.B Capture source and identity — Persist submission ID, campaign parameters, first and last eligible touch, referring domain and consent proof under the selected privacy policy. Deduplicate transport retries separately from people. Route ambiguous records to review. Keep a workspace-scoped tracking reference that MW01 can bind to a campaign later.
Proof — A retried request creates one submission. A later new inquiry by the same person preserves first touch and records a second intent. A foreign tracking token never exposes another client or changes their outcomes.
P04.C Route to an owner — Configure coverage hours, eligible roster, round robin and fallback inbox. Atomically claim the lead, create the initial deal and due task, and start a response timer. Show unassigned and failed submissions.
Proof — A disabled rep is skipped. A roster with no available member raises one manager alert and retains the original submission.
P04.H Harden public intake — Limit payload, rate and allowed fields. Test spam quarantine, forged workspace fields, replay during timeout, two workers claiming at once and withdrawal of a form version. Ensure confirmation hides contact existence.
Proof — 100 deliveries of one submission yield one processing outcome, at most one new deal and one first task. Quarantine is reviewable without exposing other clients.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Trace a form submit to owner, source, due task and consent evidence. Reprocess a failed assignment without making a second deal.
Recovery to demonstrate — Unpublish affected forms or switch to receipt-only mode. Preserve accepted submissions and replay unassigned items after repair.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P04.md. Keep personal data and secrets out of it.
```

## V01 • Higgsfield, Scenario and Runway adapters

Allow a client to connect its own provider account, obtain a quote and request one explicitly authorized render. Keep budgets and provider identities separate across all workspaces.

**Lead** — Integrations + finance\
**Depends on** — F01\
**Estimate** — 3–5 engineer-weeks\
**Reuse** — See video.md, higgsfield.md, scenario.md, runway.md and tools/contract-lab. Extend the Inflect connection registry with asynchronous generation capabilities, an outbox and a non-replayable reservation claim.

### V01.A • Register and verify accounts

Add Higgsfield, Scenario and Runway capability descriptors and server-only credentials. Pin allowed origins, request schemas, models, projects and permissions per connection. Implement credential status, renewal, suspension and owner audit. Require opt-in for external processing even on estimates.

**Acceptance** — A project or connection revision change invalidates every earlier quote. A disabled connection can neither quote nor submit. A second client cannot see job, cost or provider details.

### V01.B • Quote, approve and reserve

Build Higgsfield Kling 3.0 Standard vertical, Scenario Veo 3.1 Fast landscape and Runway Gen-4.5 landscape presets. Validate the text-only brief, distinguish USD, Scenario units and Runway credits and treat HTTP 269 as an estimate. Bind human approval to client, connection revision, parameters, quote, expiry and maximum spend. Commit an intent, budget hold and outbox atomically. Provide a stable hold reference and settlement events for MR01 with original units and an explicit unknown monetary cost when unpriced.

**Acceptance** — Failed estimates and expired, changed or over-cap approvals produce zero submissions. Two concurrent approvals cannot overspend the final available unit. An explicitly requested variation requires a new intent. A replay cannot double the hold or equate credits to cash.

### V01.C • Submit, poll and reconcile

Implement typed submit, status, cancel and output resolution. Use a single durable claim and bounded polling with jitter. Persist request IDs and sanitized status transitions. Recover Higgsfield only with the same key and identical payload. Hold ambiguous Scenario and Runway submissions without automatic replay or cross-provider fallback.

**Acceptance** — Fake all three providers through success, refusal, cancellation and lost acknowledgement. A restart picks up accepted work via status only. There is one reservation and at most one billable job per approved intent.

### V01.H • Hardening • Harden billing and credentials

Replay callbacks and race cancel with completion. Test 401, 403, 429, 5xx, invalid JSON, mismatched IDs, changed provider project, reused Runway slot, stale quote, tampered signatures, duplicate workers, budget exhaustion and account revocation mid-job. Compare receipts to provider usage before releasing ambiguous holds.

**Acceptance** — No duplicated charge, wrong-account call, leaked secret or falsely ready asset. Unknown outcomes reach an operator queue. Provider-specific kill switches stop new submissions while preserving safe reconciliation.

**Exit gate** — Require deterministic contracts for all three providers in CI. Before enabling live use, verify model availability, processing terms, pricing and one separately approved capped canary per provider.

**Rollback** — Disable new quotes and submissions per connection. Keep receipt handling and authorized read-only reconciliation running. Resolve existing holds before resuming.

### V01 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment V01 — Higgsfield, Scenario and Runway adapters. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Allow a client to connect its own provider account, obtain a quote and request one explicitly authorized render. Keep budgets and provider identities separate across all workspaces.
Prerequisites — F01. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — See video.md, higgsfield.md, scenario.md, runway.md and tools/contract-lab. Extend the Inflect connection registry with asynchronous generation capabilities, an outbox and a non-replayable reservation claim.
V01.A Register and verify accounts — Add Higgsfield, Scenario and Runway capability descriptors and server-only credentials. Pin allowed origins, request schemas, models, projects and permissions per connection. Implement credential status, renewal, suspension and owner audit. Require opt-in for external processing even on estimates.
Proof — A project or connection revision change invalidates every earlier quote. A disabled connection can neither quote nor submit. A second client cannot see job, cost or provider details.
V01.B Quote, approve and reserve — Build Higgsfield Kling 3.0 Standard vertical, Scenario Veo 3.1 Fast landscape and Runway Gen-4.5 landscape presets. Validate the text-only brief, distinguish USD, Scenario units and Runway credits and treat HTTP 269 as an estimate. Bind human approval to client, connection revision, parameters, quote, expiry and maximum spend. Commit an intent, budget hold and outbox atomically. Provide a stable hold reference and settlement events for MR01 with original units and an explicit unknown monetary cost when unpriced.
Proof — Failed estimates and expired, changed or over-cap approvals produce zero submissions. Two concurrent approvals cannot overspend the final available unit. An explicitly requested variation requires a new intent. A replay cannot double the hold or equate credits to cash.
V01.C Submit, poll and reconcile — Implement typed submit, status, cancel and output resolution. Use a single durable claim and bounded polling with jitter. Persist request IDs and sanitized status transitions. Recover Higgsfield only with the same key and identical payload. Hold ambiguous Scenario and Runway submissions without automatic replay or cross-provider fallback.
Proof — Fake all three providers through success, refusal, cancellation and lost acknowledgement. A restart picks up accepted work via status only. There is one reservation and at most one billable job per approved intent.
V01.H Harden billing and credentials — Replay callbacks and race cancel with completion. Test 401, 403, 429, 5xx, invalid JSON, mismatched IDs, changed provider project, reused Runway slot, stale quote, tampered signatures, duplicate workers, budget exhaustion and account revocation mid-job. Compare receipts to provider usage before releasing ambiguous holds.
Proof — No duplicated charge, wrong-account call, leaked secret or falsely ready asset. Unknown outcomes reach an operator queue. Provider-specific kill switches stop new submissions while preserving safe reconciliation.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Require deterministic contracts for all three providers in CI. Before enabling live use, verify model availability, processing terms, pricing and one separately approved capped canary per provider.
Recovery to demonstrate — Disable new quotes and submissions per connection. Keep receipt handling and authorized read-only reconciliation running. Resolve existing holds before resuming.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/V01.md. Keep personal data and secrets out of it.
```

## V02 • On-demand marketing video studio

Let an agency produce a client-branded video from an approved brief on a phone or desktop. Return a reviewed, downloadable marketing asset. Publication is a separate permission.

**Lead** — Creative tools + product\
**Depends on** — V01, P04\
**Estimate** — 4–7 engineer-weeks\
**Reuse** — Use the Inflect shell, cards, Sheet, Modal, audit, scan and storage patterns. Follow video.md for the two approvals and mobile-quality.md for the six phone states. Use simulated jobs until both live gates pass.

### V02.A • Brief to progress

Add Creative Studio to the active client. Select a campaign goal, brand kit, product description, rights attestation, locale, CTA and one provider preset. Show the exact provider-bound text, price units and expiry. Confirm spend and restore the same job after refresh. Support cancel and a new variation explicitly.

**Acceptance** — A marketer can complete the flow at 360 px with keyboard and inset. Edits invalidate the quote. Customer details never enter a default prompt. Browser back, reload and double tap return the same job.

### V02.B • Build a private media library

Fetch only authorized output via a restricted downloader. Quarantine, verify type, size, duration and checksum, then scan and create a poster and playable preview. Add deterministic logo, localized end card and optional captions from approved text. Track the source hash, render settings and each derivative. Keep private storage encrypted.

**Acceptance** — A failed import retries the copy only. Invalid or unscanned media stays quarantined. No original, poster, caption, range request or playback grant leaks across clients. A portrait preview preserves the frame.

### V02.C • Review and distribute

Give a reviewer approve, reject and request-changes actions tied to the exact final asset hash. Offer audited private download and link the approved revision to a campaign draft or independent creative record. Require separate publication authorization. Report usage, cost and approved outputs by client. Expose an immutable derivative ID, proof hash and revocation event for the future MR01 review queue.

**Acceptance** — A replacement edit voids approval. A revoked grant blocks new downloads. Approval never launches a campaign. A public derivative can be withdrawn without exposing an original. A revoked hash cannot authorize a revised derivative.

### V02.H • Hardening • Harden the studio

Test expired links, wrong MIME, truncated content, scan outages, unsafe redirects, oversized media, long rendering, lost connectivity, revoked source rights and deletion during processing. Exercise all six mobile states in both themes plus the client switch. Restore the job ledger without re-submission.

**Acceptance** — No publication or playback before approval except authorized private review. Zero new private grants after revocation. Test a maximum 60-second bearer window, one asset per output and no second provider charge after an import retry.

**Exit gate** — Deliver one synthetic vertical and one landscape job from brief through review, scoped download, campaign draft and revocation. Before pilot approval, record the results of authorized live canaries and a physical phone check.

**Rollback** — Disable generation and publication separately. Revoke delivery grants, quarantine suspect derivatives, retain billing evidence and return to approved manual uploads while processing recovers.

### V02 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment V02 — On-demand marketing video studio. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Let an agency produce a client-branded video from an approved brief on a phone or desktop. Return a reviewed, downloadable marketing asset. Publication is a separate permission.
Prerequisites — V01, P04. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Use the Inflect shell, cards, Sheet, Modal, audit, scan and storage patterns. Follow video.md for the two approvals and mobile-quality.md for the six phone states. Use simulated jobs until both live gates pass.
V02.A Brief to progress — Add Creative Studio to the active client. Select a campaign goal, brand kit, product description, rights attestation, locale, CTA and one provider preset. Show the exact provider-bound text, price units and expiry. Confirm spend and restore the same job after refresh. Support cancel and a new variation explicitly.
Proof — A marketer can complete the flow at 360 px with keyboard and inset. Edits invalidate the quote. Customer details never enter a default prompt. Browser back, reload and double tap return the same job.
V02.B Build a private media library — Fetch only authorized output via a restricted downloader. Quarantine, verify type, size, duration and checksum, then scan and create a poster and playable preview. Add deterministic logo, localized end card and optional captions from approved text. Track the source hash, render settings and each derivative. Keep private storage encrypted.
Proof — A failed import retries the copy only. Invalid or unscanned media stays quarantined. No original, poster, caption, range request or playback grant leaks across clients. A portrait preview preserves the frame.
V02.C Review and distribute — Give a reviewer approve, reject and request-changes actions tied to the exact final asset hash. Offer audited private download and link the approved revision to a campaign draft or independent creative record. Require separate publication authorization. Report usage, cost and approved outputs by client. Expose an immutable derivative ID, proof hash and revocation event for the future MR01 review queue.
Proof — A replacement edit voids approval. A revoked grant blocks new downloads. Approval never launches a campaign. A public derivative can be withdrawn without exposing an original. A revoked hash cannot authorize a revised derivative.
V02.H Harden the studio — Test expired links, wrong MIME, truncated content, scan outages, unsafe redirects, oversized media, long rendering, lost connectivity, revoked source rights and deletion during processing. Exercise all six mobile states in both themes plus the client switch. Restore the job ledger without re-submission.
Proof — No publication or playback before approval except authorized private review. Zero new private grants after revocation. Test a maximum 60-second bearer window, one asset per output and no second provider charge after an import retry.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Deliver one synthetic vertical and one landscape job from brief through review, scoped download, campaign draft and revocation. Before pilot approval, record the results of authorized live canaries and a physical phone check.
Recovery to demonstrate — Disable generation and publication separately. Revoke delivery grants, quarantine suspect derivatives, retain billing evidence and return to approved manual uploads while processing recovers.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/V02.md. Keep personal data and secrets out of it.
```

## P05 • Shared inbox and safe delivery

Give staff one assigned conversation per relevant channel thread. Start with email. Add SMS behind a separate provider and jurisdiction gate.

**Lead** — Messaging\
**Depends on** — P02, P04\
**Estimate** — 5–8 engineer-weeks\
**Reuse** — Use Inflect lease claims and external-write modes. HighLevel separates message submission, unsubscribe lookup and cancellation. Build a CRM-specific send policy.

### P05.A • Normalize inbound mail

Bind verified sender and inbound provider account to workspace. Normalize signed inbound events, replies, attachments and bounces. Deduplicate by provider account and event ID. Preserve provider thread IDs, participants and ambiguity queue. Use F01 connection validation, sealed credentials, health reporting and execution receipts.

**Acceptance** — A duplicate reply appears once. A shared email with competing contacts waits for review. Attachments are isolated and scanned before access.

### P05.B • Operate the inbox

Build queue, unread state, claim/reassign, internal note, reply, snippet preview, schedule/cancel and delivery timeline. Keep internal comments distinct from outbound payloads. Track first human response separately from bots.

**Acceptance** — Two agents cannot silently overwrite assignment. A reply is attributable to a sender, actor and exact content revision. Internal content never leaves.

### P05.C • Dispatch safely

Create a send intent with idempotency key and check current sender, entitlement, purpose, consent, suppression, quiet hours and caps at dispatch. Record queued, accepted, delivered, failed or unknown. Handle unsubscribe, STOP and complaints before further sends. Provide one atomic marketing frequency check shared by future MA01 programs and P11 batches.

**Acceptance** — A withdrawal between compose and dispatch blocks the send. Unknown provider results enter reconciliation. No blind resend. A delivery receipt never counts as a reply. Concurrent programs competing for the last permitted delivery receive one claim and one explained skip.

### P05.H • Hardening • Harden provider failures

Use fake and sandbox adapters. Test forged callbacks, delayed receipts, duplicate inbound, cancellation races, timeout after accept, sender suspension, out-of-order STOP and channel disable. Exclude message bodies from logs.

**Acceptance** — Zero unauthorized or duplicate sends in replay. Show a kill switch per sender, agency and platform. Document the in-flight window and escalation owner.

**Exit gate** — Complete a verified inbound-to-reply round trip in a sandbox and prove one scheduled reply is suppressed. Keep real channels disabled until approved.

**Rollback** — Pause dispatch independently of inbound and suppression processing. Reconcile accepted or unknown intents before allowing retries.

### P05 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P05 — Shared inbox and safe delivery. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Give staff one assigned conversation per relevant channel thread. Start with email. Add SMS behind a separate provider and jurisdiction gate.
Prerequisites — P02, P04. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Use Inflect lease claims and external-write modes. HighLevel separates message submission, unsubscribe lookup and cancellation. Build a CRM-specific send policy.
P05.A Normalize inbound mail — Bind verified sender and inbound provider account to workspace. Normalize signed inbound events, replies, attachments and bounces. Deduplicate by provider account and event ID. Preserve provider thread IDs, participants and ambiguity queue. Use F01 connection validation, sealed credentials, health reporting and execution receipts.
Proof — A duplicate reply appears once. A shared email with competing contacts waits for review. Attachments are isolated and scanned before access.
P05.B Operate the inbox — Build queue, unread state, claim/reassign, internal note, reply, snippet preview, schedule/cancel and delivery timeline. Keep internal comments distinct from outbound payloads. Track first human response separately from bots.
Proof — Two agents cannot silently overwrite assignment. A reply is attributable to a sender, actor and exact content revision. Internal content never leaves.
P05.C Dispatch safely — Create a send intent with idempotency key and check current sender, entitlement, purpose, consent, suppression, quiet hours and caps at dispatch. Record queued, accepted, delivered, failed or unknown. Handle unsubscribe, STOP and complaints before further sends. Provide one atomic marketing frequency check shared by future MA01 programs and P11 batches.
Proof — A withdrawal between compose and dispatch blocks the send. Unknown provider results enter reconciliation. No blind resend. A delivery receipt never counts as a reply. Concurrent programs competing for the last permitted delivery receive one claim and one explained skip.
P05.H Harden provider failures — Use fake and sandbox adapters. Test forged callbacks, delayed receipts, duplicate inbound, cancellation races, timeout after accept, sender suspension, out-of-order STOP and channel disable. Exclude message bodies from logs.
Proof — Zero unauthorized or duplicate sends in replay. Show a kill switch per sender, agency and platform. Document the in-flight window and escalation owner.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Complete a verified inbound-to-reply round trip in a sandbox and prove one scheduled reply is suppressed. Keep real channels disabled until approved.
Recovery to demonstrate — Pause dispatch independently of inbound and suppression processing. Reconcile accepted or unknown intents before allowing retries.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P05.md. Keep personal data and secrets out of it.
```

## P06 • Availability and booking

Let a lead book a real slot with the assigned rep. Keep the appointment correct through reschedules, time changes and external calendar outages.

**Lead** — Scheduling\
**Depends on** — P03, P05\
**Estimate** — 4–6 engineer-weeks\
**Reuse** — Use Inflect calendar reconciliation and stable outbound IDs. Borrow Islestone’s pure time helpers after review. Write timed reservations and external busy-state handling separately.

### P06.A • Calculate slots

Store host IANA zone, working hours, duration, buffers, notice, booking horizon, holidays and busy intervals. Offer one-host and team round robin. Display visitor timezone and expiry of the current quote.

**Acceptance** — A busy block hides overlapping starts without creating a CRM contact. Test Europe/Sofia spring gap and autumn ambiguity against UTC.

### P06.B • Reserve and confirm

Create expiring holds and database-enforced non-overlap for host plus buffered interval. Confirm, cancel, reschedule and mark attended or no-show. Use opaque expiring management links and audit timeline entries.

**Acceptance** — Two buyers race for the same host. Only one confirms. Failed reschedule retains the old reservation. Repeated cancellation is safe.

### P06.C • Synchronize one provider

Start with Google sandbox or a fake. Write CRM bookings via outbox and reconcile external IDs, token revocation and edited events. Check external freshness before confirming. Queue policy-checked reminders keyed by booking revision. Use the same F01 registry and credential rotation contract.

**Acceptance** — A moved booking cancels obsolete reminders. A stale connection blocks affected inventory and exposes a repair task. External edits follow a documented conflict rule.

### P06.H • Hardening • Harden the calendar

Run 100 competing requests for one slot, lease expiry during checkout, crossing midnight, daylight changes, revoked access, partial provider success and duplicate callbacks. Validate redacted busy-only access.

**Acceptance** — One active hold or confirmation per slot, zero stale reminders and no private event titles in visitor views. Reconciliation converges after reconnection.

**Exit gate** — A visitor can book, reschedule and cancel with an accurate local time, one calendar record and correct activity history.

**Rollback** — Pause public bookings and outbound sync per calendar. Keep existing reservations authoritative and provide manual reconciliation and cancellation.

### P06 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P06 — Availability and booking. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Let a lead book a real slot with the assigned rep. Keep the appointment correct through reschedules, time changes and external calendar outages.
Prerequisites — P03, P05. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Use Inflect calendar reconciliation and stable outbound IDs. Borrow Islestone’s pure time helpers after review. Write timed reservations and external busy-state handling separately.
P06.A Calculate slots — Store host IANA zone, working hours, duration, buffers, notice, booking horizon, holidays and busy intervals. Offer one-host and team round robin. Display visitor timezone and expiry of the current quote.
Proof — A busy block hides overlapping starts without creating a CRM contact. Test Europe/Sofia spring gap and autumn ambiguity against UTC.
P06.B Reserve and confirm — Create expiring holds and database-enforced non-overlap for host plus buffered interval. Confirm, cancel, reschedule and mark attended or no-show. Use opaque expiring management links and audit timeline entries.
Proof — Two buyers race for the same host. Only one confirms. Failed reschedule retains the old reservation. Repeated cancellation is safe.
P06.C Synchronize one provider — Start with Google sandbox or a fake. Write CRM bookings via outbox and reconcile external IDs, token revocation and edited events. Check external freshness before confirming. Queue policy-checked reminders keyed by booking revision. Use the same F01 registry and credential rotation contract.
Proof — A moved booking cancels obsolete reminders. A stale connection blocks affected inventory and exposes a repair task. External edits follow a documented conflict rule.
P06.H Harden the calendar — Run 100 competing requests for one slot, lease expiry during checkout, crossing midnight, daylight changes, revoked access, partial provider success and duplicate callbacks. Validate redacted busy-only access.
Proof — One active hold or confirmation per slot, zero stale reminders and no private event titles in visitor views. Reconciliation converges after reconnection.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — A visitor can book, reschedule and cancel with an accurate local time, one calendar record and correct activity history.
Recovery to demonstrate — Pause public bookings and outbound sync per calendar. Keep existing reservations authoritative and provide manual reconciliation and cancellation.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P06.md. Keep personal data and secrets out of it.
```

## P07 • Versioned workflows

Automate an inquiry follow-up that stops on reply or booking. Explain exactly why a step ran, waited, failed or was suppressed.

**Lead** — Automation\
**Depends on** — P04, P05, P06\
**Estimate** — 5–8 engineer-weeks\
**Reuse** — Adapt Islestone rule-graph validation and Inflect write modes. Use durable storage for timers and executions. Derive re-entry tests from HighLevel and Twenty.

### P07.A • Define a small language

Support form accepted, stage entered, reply received and booking changed triggers. Add typed predicates, branch, wait, task, assign, notify and send. Validate references and cycles. Design draft, test, publish and retire states with immutable versions. Support separate predicates on original event facts and current record state, plus a bounded scheduled entry contract for MA01.

**Acceptance** — A dry-run trace on a fixture shows each branch and skipped action without external effects. Reject stale or inaccessible fields at publish. A changed profile affects the live branch while the original trigger remains reproducible.

### P07.B • Persist runs

Atomically enqueue an event and pin a published version per run. Separate contact and deal subjects. Persist timer due time, step attempt, result, lease and side-effect key. Bound retries, hops and per-tenant concurrency. Route exhausted work to review.

**Acceptance** — A worker restart resumes a wait once. Two deals for one person can run independently. Editing a workflow leaves an existing run on its original version.

### P07.C • Give operators control

Ship a step editor and execution inspector with reason, pause, cancel, safe retry and explicit re-entry policy. Recheck goal completion, current permission and channel policy at each effect. Stop waiting sequences on reply or booking. Allow an automation to request a draft creative brief. It cannot authorize provider spend or publish an asset.

**Acceptance** — A reply during a wait cancels the follow-up. A repeated event does not re-enroll. Retrying one failed action preserves completed steps.

### P07.H • Hardening • Harden execution

Inject crashes before and after a provider acknowledgement, late events, poison jobs, self-triggering chains, revoked roles and a hot workspace. Race a due timer with a committed stop event using a fake clock.

**Acceptance** — No send after a stop committed before the final dispatch check. No second accepted effect per key. A busy client cannot starve the control workspace.

**Exit gate** — Replay three saved traces for follow-up, cancellation and no-show recovery. Support can explain each decision and recover a failed step without SQL.

**Rollback** — Pause enrollment and effect dispatch separately. Pin running jobs, quarantine ambiguous outcomes and revert new enrollment to the prior published version.

### P07 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P07 — Versioned workflows. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Automate an inquiry follow-up that stops on reply or booking. Explain exactly why a step ran, waited, failed or was suppressed.
Prerequisites — P04, P05, P06. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Adapt Islestone rule-graph validation and Inflect write modes. Use durable storage for timers and executions. Derive re-entry tests from HighLevel and Twenty.
P07.A Define a small language — Support form accepted, stage entered, reply received and booking changed triggers. Add typed predicates, branch, wait, task, assign, notify and send. Validate references and cycles. Design draft, test, publish and retire states with immutable versions. Support separate predicates on original event facts and current record state, plus a bounded scheduled entry contract for MA01.
Proof — A dry-run trace on a fixture shows each branch and skipped action without external effects. Reject stale or inaccessible fields at publish. A changed profile affects the live branch while the original trigger remains reproducible.
P07.B Persist runs — Atomically enqueue an event and pin a published version per run. Separate contact and deal subjects. Persist timer due time, step attempt, result, lease and side-effect key. Bound retries, hops and per-tenant concurrency. Route exhausted work to review.
Proof — A worker restart resumes a wait once. Two deals for one person can run independently. Editing a workflow leaves an existing run on its original version.
P07.C Give operators control — Ship a step editor and execution inspector with reason, pause, cancel, safe retry and explicit re-entry policy. Recheck goal completion, current permission and channel policy at each effect. Stop waiting sequences on reply or booking. Allow an automation to request a draft creative brief. It cannot authorize provider spend or publish an asset.
Proof — A reply during a wait cancels the follow-up. A repeated event does not re-enroll. Retrying one failed action preserves completed steps.
P07.H Harden execution — Inject crashes before and after a provider acknowledgement, late events, poison jobs, self-triggering chains, revoked roles and a hot workspace. Race a due timer with a committed stop event using a fake clock.
Proof — No send after a stop committed before the final dispatch check. No second accepted effect per key. A busy client cannot starve the control workspace.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Replay three saved traces for follow-up, cancellation and no-show recovery. Support can explain each decision and recover a failed step without SQL.
Recovery to demonstrate — Pause enrollment and effect dispatch separately. Pin running jobs, quarantine ambiguous outcomes and revert new enrollment to the prior published version.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P07.md. Keep personal data and secrets out of it.
```

## MW01 • Marketing work and capacity

Turn a client request into a campaign with an accountable owner, measurable goal, deliverables and a realistic schedule.

**Lead** — Marketing operations + CRM\
**Depends on** — P04\
**Estimate** — 4–6 engineer-weeks\
**Reuse** — Use P03 activities, P04 validation, Inflect tables, sheets and calendar controls. Adapt Wrike intake and blueprints, Asana goals and Aprimo work planning.

### MW01.A • Accept a campaign brief

Build authenticated conditional intake for objective, success measure, target date, market, owner, channel and required creative. Version the brief. Provide a triage queue with accept, return and decline decisions. On acceptance create one workspace campaign and attach the source request, goal and tracking identity.

**Acceptance** — A replay creates one campaign. A request missing a required disclaimer returns for revision. Renaming a campaign preserves its goal and P04 source links.

### MW01.B • Schedule work from a template

Instantiate versioned work templates with relative due dates, prerequisites, milestone owners and linked P03 activities. Provide a calendar, list and blocked-work view over the same items. Detect cycles, preview changes and preserve manually pinned dates. Connect a draft video request by ID with no implicit spend.

**Acceptance** — A delayed brief shifts dependent tasks once. A pinned deadline shows a conflict. An inaccessible or circular dependency is rejected. A task in two views has one completion record.

### MW01.C • Balance agency capacity

Allocate effort in minutes against working schedules, holidays and leave. Compare estimated with submitted time. Let an authorized planner split or reassign work and see aggregate availability across permitted assignments. Provide phone cards and a keyboard reschedule action.

**Acceptance** — Two six-hour requests competing for four free hours cannot both be committed. A planner can split work across days. Client users cannot infer another client’s assignments or rates.

### MW01.H • Hardening • Harden intake, staffing and deadlines

Replay submissions, race allocation edits, cross daylight-saving boundaries and remove a scheduler grant with the calendar open. Check encrypted brief recovery, forced RLS, template drift, responsive controls and stale projections.

**Acceptance** — No duplicate work, unauthorized capacity disclosure or silent overbooking. A stale reschedule fails with a recoverable conflict. Rebuild the calendar from source records.

**Exit gate** — Accept a request, resolve a staffing conflict and finish a deliverable in Alpha. Show a separate Beta calendar and prove completed tasks alone do not increase bookings.

**Rollback** — Pause intake and scheduling. Preserve briefs, completed work and time entries. Reverse only unchanged generated tasks, release their future allocations and queue conflicts for manual review.

### MW01 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment MW01 — Marketing work and capacity. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Turn a client request into a campaign with an accountable owner, measurable goal, deliverables and a realistic schedule.
Prerequisites — P04. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Use P03 activities, P04 validation, Inflect tables, sheets and calendar controls. Adapt Wrike intake and blueprints, Asana goals and Aprimo work planning.
MW01.A Accept a campaign brief — Build authenticated conditional intake for objective, success measure, target date, market, owner, channel and required creative. Version the brief. Provide a triage queue with accept, return and decline decisions. On acceptance create one workspace campaign and attach the source request, goal and tracking identity.
Proof — A replay creates one campaign. A request missing a required disclaimer returns for revision. Renaming a campaign preserves its goal and P04 source links.
MW01.B Schedule work from a template — Instantiate versioned work templates with relative due dates, prerequisites, milestone owners and linked P03 activities. Provide a calendar, list and blocked-work view over the same items. Detect cycles, preview changes and preserve manually pinned dates. Connect a draft video request by ID with no implicit spend.
Proof — A delayed brief shifts dependent tasks once. A pinned deadline shows a conflict. An inaccessible or circular dependency is rejected. A task in two views has one completion record.
MW01.C Balance agency capacity — Allocate effort in minutes against working schedules, holidays and leave. Compare estimated with submitted time. Let an authorized planner split or reassign work and see aggregate availability across permitted assignments. Provide phone cards and a keyboard reschedule action.
Proof — Two six-hour requests competing for four free hours cannot both be committed. A planner can split work across days. Client users cannot infer another client’s assignments or rates.
MW01.H Harden intake, staffing and deadlines — Replay submissions, race allocation edits, cross daylight-saving boundaries and remove a scheduler grant with the calendar open. Check encrypted brief recovery, forced RLS, template drift, responsive controls and stale projections.
Proof — No duplicate work, unauthorized capacity disclosure or silent overbooking. A stale reschedule fails with a recoverable conflict. Rebuild the calendar from source records.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Accept a request, resolve a staffing conflict and finish a deliverable in Alpha. Show a separate Beta calendar and prove completed tasks alone do not increase bookings.
Recovery to demonstrate — Pause intake and scheduling. Preserve briefs, completed work and time entries. Reverse only unchanged generated tasks, release their future allocations and queue conflicts for manual review.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/MW01.md. Keep personal data and secrets out of it.
```

## MR01 • Marketing budgets and creative governance

Fund campaign work, explain the remaining balance and prove that every use of a creative asset is authorized for its exact version and purpose.

**Lead** — Creative operations + finance\
**Depends on** — MW01, V02\
**Estimate** — 5–8 engineer-weeks\
**Reuse** — Use the V01 reservation and V02 private asset contracts. Combine Uptempo scenario planning, Aprimo version lineage and IntelligenceBank conditional proof review. Reuse Inflect compare sheets and mobile actions.

### MR01.A • Fund the campaign

Create period and currency scoped funding plans, approval limits, allocations and append-only postings. Separate planner, finance approver and spend authority. Connect V01 holds, settlement and reversals by stable reference. Show labor forecasts, outstanding commitments, actuals and remaining funds separately.

**Acceptance** — With 1,000 approved and 120 reserved, 880 is available. Settling 90 twice leaves 910. An unknown provider result keeps the hold. A different currency has its own total.

### MR01.B • Compare a proposed transfer

Show baseline and proposed allocations, committed amounts, changes by goal and expected outcomes with labeled assumptions. Revalidate balances and plan versions under lock when a second authorized person approves. Record balanced transfers and reasons. Provide a variance queue and a reversible compensating entry.

**Acceptance** — A preview makes no postings. Of two conflicting transfers only the affordable one commits. A stale approval cannot divert reserved funds. Transfers across clients or currencies fail.

### MR01.C • Approve a specific creative use

Link the brief and V02 master to derivatives and time-coded feedback. Build an approval queue with version comparison, conditional brand and legal stages, named delegates, expiry and return for changes. Bind a usage grant to the exact proof, market, channel and purpose. Check current rights at download and launch.

**Acceptance** — A different disclaimer or render invalidates prior review. Approval for email cannot publish a landing page. Revocation blocks queued use, while the original receipt and proof history remain available to authorized reviewers.

### MR01.H • Hardening • Harden budget and proof controls

Race V01 reservations with transfer approval, replay supplier receipts, inject interrupted settlement and test revoked delegates, expired rights, stale signed links and cross-client artifact substitution. Rotate encrypted feedback and reconcile a restored ledger.

**Acceptance** — No duplicate settlement, self-approval, unauthorized derivative or lost hold. All postings balance against source evidence. Report unknown supplier costs separately and block additional spend on overruns.

**Exit gate** — Demonstrate the full path from approved allocation to a reconciled simulated render and an approved use. Revoke that use and prove a pending release stops.

**Rollback** — Freeze transfers and new spend. Keep uncertain holds for reconciliation, compensate posted errors with linked entries and revoke affected use grants and links. Preserve legally required review history.

### MR01 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment MR01 — Marketing budgets and creative governance. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Fund campaign work, explain the remaining balance and prove that every use of a creative asset is authorized for its exact version and purpose.
Prerequisites — MW01, V02. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Use the V01 reservation and V02 private asset contracts. Combine Uptempo scenario planning, Aprimo version lineage and IntelligenceBank conditional proof review. Reuse Inflect compare sheets and mobile actions.
MR01.A Fund the campaign — Create period and currency scoped funding plans, approval limits, allocations and append-only postings. Separate planner, finance approver and spend authority. Connect V01 holds, settlement and reversals by stable reference. Show labor forecasts, outstanding commitments, actuals and remaining funds separately.
Proof — With 1,000 approved and 120 reserved, 880 is available. Settling 90 twice leaves 910. An unknown provider result keeps the hold. A different currency has its own total.
MR01.B Compare a proposed transfer — Show baseline and proposed allocations, committed amounts, changes by goal and expected outcomes with labeled assumptions. Revalidate balances and plan versions under lock when a second authorized person approves. Record balanced transfers and reasons. Provide a variance queue and a reversible compensating entry.
Proof — A preview makes no postings. Of two conflicting transfers only the affordable one commits. A stale approval cannot divert reserved funds. Transfers across clients or currencies fail.
MR01.C Approve a specific creative use — Link the brief and V02 master to derivatives and time-coded feedback. Build an approval queue with version comparison, conditional brand and legal stages, named delegates, expiry and return for changes. Bind a usage grant to the exact proof, market, channel and purpose. Check current rights at download and launch.
Proof — A different disclaimer or render invalidates prior review. Approval for email cannot publish a landing page. Revocation blocks queued use, while the original receipt and proof history remain available to authorized reviewers.
MR01.H Harden budget and proof controls — Race V01 reservations with transfer approval, replay supplier receipts, inject interrupted settlement and test revoked delegates, expired rights, stale signed links and cross-client artifact substitution. Rotate encrypted feedback and reconcile a restored ledger.
Proof — No duplicate settlement, self-approval, unauthorized derivative or lost hold. All postings balance against source evidence. Report unknown supplier costs separately and block additional spend on overruns.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Demonstrate the full path from approved allocation to a reconciled simulated render and an approved use. Revoke that use and prove a pending release stops.
Recovery to demonstrate — Freeze transfers and new spend. Keep uncertain holds for reconciliation, compensate posted errors with linked entries and revoke affected use grants and links. Preserve legally required review history.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/MR01.md. Keep personal data and secrets out of it.
```

## MA01 • Marketing automation and sales handoff

Run one permission-aware enquiry nurture journey, stop on a booking and show sales why an eligible person qualified.

**Lead** — Marketing automation + messaging\
**Depends on** — P07, MW01, MR01\
**Estimate** — 5–8 engineer-weeks\
**Reuse** — Use P02 typed predicates and permission history, P05 dispatch, P07 durable runs, MW01 campaigns and MR01 grants. Adapt Marketo qualification and recurrence, Klaviyo event splits and frequency limits, and HubSpot scoring.

### MA01.A • Preview the audience

Create versioned team segment definitions with typed AND and OR groups, event windows, exclusions, field authorization and a reason preview. Evaluate changes incrementally and reconcile against a full rebuild. Keep original trigger facts separate from current profile state. Provide a dry run before publishing.

**Acceptance** — The same event replay changes membership once. Missing, false and zero stay distinct. A field revocation blocks affected previews and aggregates. A segment match alone never grants consent.

### MA01.B • Publish one nurture program

Compose eligibility, event or scheduled entry, branches, waits, exit goals and re-entry windows over P07. Pin content, sender, rule and proof versions for independent launch approval. Use P05 to check current consent, suppression, quiet hours, frequency, approval, rights and available funds. Expose a mobile trace with skip reasons and pause controls.

**Acceptance** — A booking during a wait stops the email. Simultaneous journeys for one contact point respect the shared cap. A proof replacement requires review. Duplicate triggers and restarts create one logical effect.

### MA01.C • Qualify and hand off to sales

Separate fit from engagement using versioned weighted predicates, time decay, score limits and test profiles. Preview score distribution and show authorized reasons. Create one P03 follow-up on threshold crossing, with owner, due time, accept, return and cooldown. Capture the sales outcome for reporting.

**Acceptance** — A repeated event cannot double the score or task. Decay and a later qualifying event obey re-entry policy. A salesperson cannot infer restricted facts. A high score cannot override withdrawal.

### MA01.H • Hardening • Harden journey decisions

Replay the 100-person fixture in marketing-design.md. Race opt-out, reply, booking, approval expiry and competing cap claims against a due timer. Test late events, timezone gaps, revoked fields, provider ambiguity, contact erasure, score recalculation and tenant fairness.

**Acceptance** — The disjoint exclusions leave 80 intents and 75 eligible simulated deliveries. Replaying all events adds no accepted sends. Unknown receipts remain quarantined. No unauthorized audience totals or score reasons are exposed.

**Exit gate** — Trace one accepted, one suppressed and one canceled journey from campaign to receipt or stop reason. Rebuild audience and score state and reconcile handoffs with P03.

**Rollback** — Pause enrollment and delivery independently. Cancel unclaimed intents, retain suppression and cap history, quarantine ambiguous receipts and restore the previous policy for newly approved enrollments only.

### MA01 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment MA01 — Marketing automation and sales handoff. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Run one permission-aware enquiry nurture journey, stop on a booking and show sales why an eligible person qualified.
Prerequisites — P07, MW01, MR01. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Use P02 typed predicates and permission history, P05 dispatch, P07 durable runs, MW01 campaigns and MR01 grants. Adapt Marketo qualification and recurrence, Klaviyo event splits and frequency limits, and HubSpot scoring.
MA01.A Preview the audience — Create versioned team segment definitions with typed AND and OR groups, event windows, exclusions, field authorization and a reason preview. Evaluate changes incrementally and reconcile against a full rebuild. Keep original trigger facts separate from current profile state. Provide a dry run before publishing.
Proof — The same event replay changes membership once. Missing, false and zero stay distinct. A field revocation blocks affected previews and aggregates. A segment match alone never grants consent.
MA01.B Publish one nurture program — Compose eligibility, event or scheduled entry, branches, waits, exit goals and re-entry windows over P07. Pin content, sender, rule and proof versions for independent launch approval. Use P05 to check current consent, suppression, quiet hours, frequency, approval, rights and available funds. Expose a mobile trace with skip reasons and pause controls.
Proof — A booking during a wait stops the email. Simultaneous journeys for one contact point respect the shared cap. A proof replacement requires review. Duplicate triggers and restarts create one logical effect.
MA01.C Qualify and hand off to sales — Separate fit from engagement using versioned weighted predicates, time decay, score limits and test profiles. Preview score distribution and show authorized reasons. Create one P03 follow-up on threshold crossing, with owner, due time, accept, return and cooldown. Capture the sales outcome for reporting.
Proof — A repeated event cannot double the score or task. Decay and a later qualifying event obey re-entry policy. A salesperson cannot infer restricted facts. A high score cannot override withdrawal.
MA01.H Harden journey decisions — Replay the 100-person fixture in marketing-design.md. Race opt-out, reply, booking, approval expiry and competing cap claims against a due timer. Test late events, timezone gaps, revoked fields, provider ambiguity, contact erasure, score recalculation and tenant fairness.
Proof — The disjoint exclusions leave 80 intents and 75 eligible simulated deliveries. Replaying all events adds no accepted sends. Unknown receipts remain quarantined. No unauthorized audience totals or score reasons are exposed.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Trace one accepted, one suppressed and one canceled journey from campaign to receipt or stop reason. Rebuild audience and score state and reconcile handoffs with P03.
Recovery to demonstrate — Pause enrollment and delivery independently. Cancel unclaimed intents, retain suppression and cap history, quarantine ambiguous receipts and restore the previous policy for newly approved enrollments only.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/MA01.md. Keep personal data and secrets out of it.
```

## P08 • Client templates and rollout

Provision client B from client A’s reviewed setup, then ship a change to both without overwriting local work. This is the central agency feature.

**Lead** — Agency platform\
**Depends on** — P07, MW01, MR01, MA01\
**Estimate** — 4–6 engineer-weeks\
**Reuse** — Use HighLevel’s snapshot lifecycle as a benchmark. Borrow Inflect diff and approval patterns. Build new portable identifiers and a typed dependency resolver.

### P08.A • Package allowed configuration

Define a signed, immutable manifest with stable logical keys, schema versions and hashes. Include field definitions, stages, form definitions, placeholder calendar rules, message templates and workflows. Scan text for client-specific data. Exclude records, replies, secrets, consent, runs, domains and grants. Copy only sanitized creative recipes and placeholder brand requirements. Exclude media IDs, provider bindings, budget holds, approvals and link tokens. Allow reviewed work templates, conditional review policies, segment definitions, score rules and inactive journey versions. Rebind every destination field and role. Exclude live memberships, staffing, allocations, financial postings, proofs and decisions.

**Acceptance** — A manifest containing a live recipient, user ID, webhook secret or unsafe literal is rejected or held for explicit cleanup. Detect broken references and cycles. Beta has no Alpha audience, budget or live release. A missing reviewer blocks activation.

### P08.B • Preview and apply

Resolve dependencies in order and map placeholders to destination IDs. Show create, unchanged, conflict and skipped counts. Apply using a versioned journal and per-workspace key. Keep all external effects off until owners bind senders, hosts and policies.

**Acceptance** — Applying twice creates no duplicates. B has its own IDs, empty contact list and disabled sends. A half-applied manifest is never exposed as ready.

### P08.C • Roll out updates

Implement source refresh, immutable new release, three-way diff against last applied and local versions, opt-in canary, per-client status and staged promotion. Offer keep local, remap or skip. Require destination approval for activation.

**Acceptance** — A changed B template survives an A update. Fleet status records divergent clients. An unchanged client can adopt a new version while B defers.

### P08.H • Hardening • Harden template delivery

Inject interruption during dependency resolution and after apply, replay concurrent installs, tamper with a manifest and revoke the approver. Roll back with local edits and real records referencing old stages.

**Acceptance** — No source identifiers or live business data move. Rollback restores unchanged config, retains referenced assets and flags collisions without touching records.

**Exit gate** — Time setup of a clean second workspace to a working test inquiry in under 30 minutes excluding third-party verification. Rehearse one partial update and recovery.

**Rollback** — Stop fleet rollout, disable activation and revert only journaled configuration whose current hash matches the applied version. Preserve all business data.

### P08 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P08 — Client templates and rollout. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Provision client B from client A’s reviewed setup, then ship a change to both without overwriting local work. This is the central agency feature.
Prerequisites — P07, MW01, MR01, MA01. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Use HighLevel’s snapshot lifecycle as a benchmark. Borrow Inflect diff and approval patterns. Build new portable identifiers and a typed dependency resolver.
P08.A Package allowed configuration — Define a signed, immutable manifest with stable logical keys, schema versions and hashes. Include field definitions, stages, form definitions, placeholder calendar rules, message templates and workflows. Scan text for client-specific data. Exclude records, replies, secrets, consent, runs, domains and grants. Copy only sanitized creative recipes and placeholder brand requirements. Exclude media IDs, provider bindings, budget holds, approvals and link tokens. Allow reviewed work templates, conditional review policies, segment definitions, score rules and inactive journey versions. Rebind every destination field and role. Exclude live memberships, staffing, allocations, financial postings, proofs and decisions.
Proof — A manifest containing a live recipient, user ID, webhook secret or unsafe literal is rejected or held for explicit cleanup. Detect broken references and cycles. Beta has no Alpha audience, budget or live release. A missing reviewer blocks activation.
P08.B Preview and apply — Resolve dependencies in order and map placeholders to destination IDs. Show create, unchanged, conflict and skipped counts. Apply using a versioned journal and per-workspace key. Keep all external effects off until owners bind senders, hosts and policies.
Proof — Applying twice creates no duplicates. B has its own IDs, empty contact list and disabled sends. A half-applied manifest is never exposed as ready.
P08.C Roll out updates — Implement source refresh, immutable new release, three-way diff against last applied and local versions, opt-in canary, per-client status and staged promotion. Offer keep local, remap or skip. Require destination approval for activation.
Proof — A changed B template survives an A update. Fleet status records divergent clients. An unchanged client can adopt a new version while B defers.
P08.H Harden template delivery — Inject interruption during dependency resolution and after apply, replay concurrent installs, tamper with a manifest and revoke the approver. Roll back with local edits and real records referencing old stages.
Proof — No source identifiers or live business data move. Rollback restores unchanged config, retains referenced assets and flags collisions without touching records.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Time setup of a clean second workspace to a working test inquiry in under 30 minutes excluding third-party verification. Rehearse one partial update and recovery.
Recovery to demonstrate — Stop fleet rollout, disable activation and revert only journaled configuration whose current hash matches the applied version. Preserve all business data.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P08.md. Keep personal data and secrets out of it.
```

## P09 • Client reporting and closed pilot

Give the client a trustworthy answer to which leads became appointments and won work. Prove an agency can repeat the setup and operate it safely.

**Lead** — Analytics + customer success\
**Depends on** — P08, V02\
**Estimate** — 3–5 engineer-weeks\
**Reuse** — Use Inflect visx chart hosts and table drill-downs. Replace hardcoded currency formatters. Read P03 history, P04 touches, P05 replies and P06 attendance.

### P09.A • Define metrics

Publish a metric dictionary with denominators, event times, reporting timezone, exclusions and late-event policy. Build a rebuildable daily projection with freshness markers. Separate sourced pipeline, won value and cash. Track render success, ingest failure, time to approval, usage by unit and campaign-linked outcomes. Do not mix provider cost, invoiced amount and attributed sales. Use MW01 goals, MR01 costs and MA01 eligibility reasons. Distinguish sourced from influenced bookings and task completion from business results.

**Acceptance** — The reference fixture reconciles from event IDs to dashboard. Duplicate events leave results unchanged and late events repair affected days. Two assisting touches cannot double a booking. Unknown spend cannot yield a zero cost per booking.

### P09.B • Report by scope

Ship client funnel, response time, stage age, booked versus attended and revenue by currency. Add agency portfolio summaries for explicitly granted clients. Drill down to permitted rows and export through a separate capability.

**Acceptance** — A client manager sees only its workspace. A rep with dashboard access and no export grant cannot download the backing rows. Changing filters updates drill-down and totals together.

### P09.C • Run the pilot

Create onboarding checklist, provider readiness and privacy review, release flags, support process and weekly scorecard. Target two consenting agencies with two clients each. Start on synthetic data and stage opt-in live use only after data-handling and channel review. Rehearse the brief, staffing, ledger, proof and 100-person journey fixtures in marketing-design.md for two isolated clients.

**Acceptance** — Record actual baseline and outcomes separately. Each agency can onboard a second workspace, recover a failed action, export permitted data and leave. Reconcile all 100 candidates, 75 eligible simulated deliveries and the funding balance before live approval.

### P09.H • Hardening • Harden before live use

Exercise a backup restore in isolation, client offboarding, deletion replay, access revocation, inbox outage, workload skew and a late correction. Run the entire golden journey with both themes and keyboard. Measure p95 with representative fixtures. Require both provider canary receipts before live video access, all 78 enabled phone captures and a physical Safari and Android journey. Rehearse key rotation and gated media deletion.

**Acceptance** — All isolation and dispatch invariants pass. Dashboard and drill-down agree to the cent. No unresolved critical or high-impact defects. Record the measured recovery time and data gap.

**Exit gate** — Before opening the pilot, verify support, privacy, backup and channel gates. Before expanding, collect two weeks of results and a signed keep, change or stop decision.

**Rollback** — Close intake for affected clients, pause new sends and automations, preserve inbound suppression and offer scoped exports. Return to assisted operation.

### P09 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P09 — Client reporting and closed pilot. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Give the client a trustworthy answer to which leads became appointments and won work. Prove an agency can repeat the setup and operate it safely.
Prerequisites — P08, V02. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Use Inflect visx chart hosts and table drill-downs. Replace hardcoded currency formatters. Read P03 history, P04 touches, P05 replies and P06 attendance.
P09.A Define metrics — Publish a metric dictionary with denominators, event times, reporting timezone, exclusions and late-event policy. Build a rebuildable daily projection with freshness markers. Separate sourced pipeline, won value and cash. Track render success, ingest failure, time to approval, usage by unit and campaign-linked outcomes. Do not mix provider cost, invoiced amount and attributed sales. Use MW01 goals, MR01 costs and MA01 eligibility reasons. Distinguish sourced from influenced bookings and task completion from business results.
Proof — The reference fixture reconciles from event IDs to dashboard. Duplicate events leave results unchanged and late events repair affected days. Two assisting touches cannot double a booking. Unknown spend cannot yield a zero cost per booking.
P09.B Report by scope — Ship client funnel, response time, stage age, booked versus attended and revenue by currency. Add agency portfolio summaries for explicitly granted clients. Drill down to permitted rows and export through a separate capability.
Proof — A client manager sees only its workspace. A rep with dashboard access and no export grant cannot download the backing rows. Changing filters updates drill-down and totals together.
P09.C Run the pilot — Create onboarding checklist, provider readiness and privacy review, release flags, support process and weekly scorecard. Target two consenting agencies with two clients each. Start on synthetic data and stage opt-in live use only after data-handling and channel review. Rehearse the brief, staffing, ledger, proof and 100-person journey fixtures in marketing-design.md for two isolated clients.
Proof — Record actual baseline and outcomes separately. Each agency can onboard a second workspace, recover a failed action, export permitted data and leave. Reconcile all 100 candidates, 75 eligible simulated deliveries and the funding balance before live approval.
P09.H Harden before live use — Exercise a backup restore in isolation, client offboarding, deletion replay, access revocation, inbox outage, workload skew and a late correction. Run the entire golden journey with both themes and keyboard. Measure p95 with representative fixtures. Require both provider canary receipts before live video access, all 78 enabled phone captures and a physical Safari and Android journey. Rehearse key rotation and gated media deletion.
Proof — All isolation and dispatch invariants pass. Dashboard and drill-down agree to the cent. No unresolved critical or high-impact defects. Record the measured recovery time and data gap.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Before opening the pilot, verify support, privacy, backup and channel gates. Before expanding, collect two weeks of results and a signed keep, change or stop decision.
Recovery to demonstrate — Close intake for affected clients, pause new sends and automations, preserve inbound suppression and offer scoped exports. Return to assisted operation.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P09.md. Keep personal data and secrets out of it.
```

## P10 • Migration and integration API

Bring a client across from HighLevel with a traceable reconciliation report. Allow agency integrations without giving them a staff login.

**Lead** — Integrations\
**Depends on** — P09\
**Estimate** — 4–7 engineer-weeks\
**Reuse** — Use the REA evidence and official HighLevel documentation. Reuse P02 staging and P05 receipt handling. Treat unsupported workflow definitions as manual rebuilds.

### P10.A • Map the source

Inventory authorized exports by location, scopes and date range. Map custom fields, pipelines, stages, users, contacts, associations, deals and activities. Define handling for attachments, consent evidence, unmapped history and deleted records. Keep connector secrets isolated.

**Acceptance** — An export-only fixture and an API fixture produce the same canonical IDs. Missing scope, ambiguous identity or absent proof routes to review.

### P10.B • Rehearse cutover

Run a read-only extraction into staging with per-resource cursors, backoff, overlap and source ID keys. Compare counts and amounts by stage and currency. Review deltas, freeze legacy writes, reconcile a final pass and switch writers once.

**Acceptance** — Restart halfway through a page without duplicates. Every source row has a disposition. One system owns outgoing messages at a time. Neither schedules nor consent are silently imported.

### P10.C • Publish a narrow API

Expose versioned contacts, opportunities and event subscriptions with per-workspace grants, field filtering, keyset cursors, idempotent writes and quotas. Document webhook verification, event IDs, retry timing, test delivery and revocation. Add typed creative-job read events and draft creation only. Exclude secrets, media URLs and implicit spend authorization.

**Acceptance** — A restricted app reads only its allowed fields. A duplicate write returns the same result. A revoked subscription stops even for queued deliveries.

### P10.H • Hardening • Harden the bridge

Test a repeated cursor, rate limits, renamed fields, archived stages, token expiry, import-time opt-out, reordered webhooks and partial downtime. Disable workflows during historical ingest. Dry-run rollback including writes made after cutover.

**Acceptance** — Counts, field samples and amount reconciliation pass with zero unexplained differences. Never silently drop a page or enable marketing. All manual gaps have an owner.

**Exit gate** — Sign off a synthetic migration and a client-reviewed dry run before production cutover. Publish the exact supported scope and exception report.

**Rollback** — Disable new writes and delivery, preserve deltas, reconcile changes back to the original system with owner review, then restore a single writer.

### P10 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P10 — Migration and integration API. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Bring a client across from HighLevel with a traceable reconciliation report. Allow agency integrations without giving them a staff login.
Prerequisites — P09. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Use the REA evidence and official HighLevel documentation. Reuse P02 staging and P05 receipt handling. Treat unsupported workflow definitions as manual rebuilds.
P10.A Map the source — Inventory authorized exports by location, scopes and date range. Map custom fields, pipelines, stages, users, contacts, associations, deals and activities. Define handling for attachments, consent evidence, unmapped history and deleted records. Keep connector secrets isolated.
Proof — An export-only fixture and an API fixture produce the same canonical IDs. Missing scope, ambiguous identity or absent proof routes to review.
P10.B Rehearse cutover — Run a read-only extraction into staging with per-resource cursors, backoff, overlap and source ID keys. Compare counts and amounts by stage and currency. Review deltas, freeze legacy writes, reconcile a final pass and switch writers once.
Proof — Restart halfway through a page without duplicates. Every source row has a disposition. One system owns outgoing messages at a time. Neither schedules nor consent are silently imported.
P10.C Publish a narrow API — Expose versioned contacts, opportunities and event subscriptions with per-workspace grants, field filtering, keyset cursors, idempotent writes and quotas. Document webhook verification, event IDs, retry timing, test delivery and revocation. Add typed creative-job read events and draft creation only. Exclude secrets, media URLs and implicit spend authorization.
Proof — A restricted app reads only its allowed fields. A duplicate write returns the same result. A revoked subscription stops even for queued deliveries.
P10.H Harden the bridge — Test a repeated cursor, rate limits, renamed fields, archived stages, token expiry, import-time opt-out, reordered webhooks and partial downtime. Disable workflows during historical ingest. Dry-run rollback including writes made after cutover.
Proof — Counts, field samples and amount reconciliation pass with zero unexplained differences. Never silently drop a page or enable marketing. All manual gaps have an owner.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Sign off a synthetic migration and a client-reviewed dry run before production cutover. Publish the exact supported scope and exception report.
Recovery to demonstrate — Disable new writes and delivery, preserve deltas, reconcile changes back to the original system with owner review, then restore a single writer.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P10.md. Keep personal data and secrets out of it.
```

## P11 • Bulk campaigns, experiments and reviews

Let an agency launch one measurable campaign per client with a landing page, approved audience and neutral post-service review request.

**Lead** — Growth\
**Depends on** — P09\
**Estimate** — 4–6 engineer-weeks\
**Reuse** — Extend P04 hosted forms, P05 delivery, P07 execution and P08 templates. Use current Inflect layout primitives. Defer a general-purpose website builder.

### P11.A • Compose the campaign

Build a constrained page using approved blocks, brand variables, a form and booking CTA. Version copy and links. Attach tracking parameters, preview on mobile and check required notices. Keep tracking conditional on privacy choices. Select only V02 assets with matching client, current approval, purpose and unexpired rights. Attach a published derivative by revocable ID with a text fallback. Extend the existing MW01 campaign. Pin the MR01 approved use for this channel.

**Acceptance** — A published page points to the correct workspace and form version. Denied tracking still permits form submission. No arbitrary scripts enter the page. A private email grant cannot authorize a public page.

### P11.B • Review and send

Build a segment from P02 filters, preview exclusions and cost, freeze audience IDs and require an independent approver above an agreed threshold. Queue batches through the existing policy check with per-client budgets and a pause control. Recheck asset rights and publication state before each batch. Halt use if approval is withdrawn. Reuse MA01 audience definitions and P05 frequency claims. Allow two independently approved variants with deterministic assignment, a fixed metric and a holdout.

**Acceptance** — A new contact after freeze is excluded. A later opt-out is suppressed at dispatch. Deduplicate overlapping lists by contact point and purpose. Retries preserve assignment. The holdout receives no campaign send and a changed variant requires fresh approval.

### P11.C • Close the loop

Publish outcome reports for delivery, reply, booking and win. After completion, offer the same review option to all eligible customers independent of sentiment. Provide cooldown, reply queue and provider-specific enablement. Report variant and holdout denominators, observation windows and insufficient evidence explicitly.

**Acceptance** — No repeat request during cooldown. Negative feedback receives the same review link. Reports separate missing tracking from zero conversions. An underpowered comparison never selects an automatic winner.

### P11.H • Hardening • Harden volume sending

Load-test 10k synthetic recipients with pauses, quota exhaustion, bounce spikes, unsubscribe storm and worker restart. Revalidate sender verification, required identification and cancellation rules. Check inbox replies stay responsive.

**Acceptance** — No duplicate accepted deliveries. Excluded counts explain the full audience. Provider threshold breach pauses only the affected scope. No requests to real recipients in CI.

**Exit gate** — Approve a sandbox campaign whose totals reconcile from eligible audience through outcomes. Require new approval for content or audience changes.

**Rollback** — Pause batches, unpublish pages to a safe fallback and cancel unclaimed intents. Preserve suppressions and reconcile in-flight deliveries.

### P11 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P11 — Bulk campaigns, experiments and reviews. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Let an agency launch one measurable campaign per client with a landing page, approved audience and neutral post-service review request.
Prerequisites — P09. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Extend P04 hosted forms, P05 delivery, P07 execution and P08 templates. Use current Inflect layout primitives. Defer a general-purpose website builder.
P11.A Compose the campaign — Build a constrained page using approved blocks, brand variables, a form and booking CTA. Version copy and links. Attach tracking parameters, preview on mobile and check required notices. Keep tracking conditional on privacy choices. Select only V02 assets with matching client, current approval, purpose and unexpired rights. Attach a published derivative by revocable ID with a text fallback. Extend the existing MW01 campaign. Pin the MR01 approved use for this channel.
Proof — A published page points to the correct workspace and form version. Denied tracking still permits form submission. No arbitrary scripts enter the page. A private email grant cannot authorize a public page.
P11.B Review and send — Build a segment from P02 filters, preview exclusions and cost, freeze audience IDs and require an independent approver above an agreed threshold. Queue batches through the existing policy check with per-client budgets and a pause control. Recheck asset rights and publication state before each batch. Halt use if approval is withdrawn. Reuse MA01 audience definitions and P05 frequency claims. Allow two independently approved variants with deterministic assignment, a fixed metric and a holdout.
Proof — A new contact after freeze is excluded. A later opt-out is suppressed at dispatch. Deduplicate overlapping lists by contact point and purpose. Retries preserve assignment. The holdout receives no campaign send and a changed variant requires fresh approval.
P11.C Close the loop — Publish outcome reports for delivery, reply, booking and win. After completion, offer the same review option to all eligible customers independent of sentiment. Provide cooldown, reply queue and provider-specific enablement. Report variant and holdout denominators, observation windows and insufficient evidence explicitly.
Proof — No repeat request during cooldown. Negative feedback receives the same review link. Reports separate missing tracking from zero conversions. An underpowered comparison never selects an automatic winner.
P11.H Harden volume sending — Load-test 10k synthetic recipients with pauses, quota exhaustion, bounce spikes, unsubscribe storm and worker restart. Revalidate sender verification, required identification and cancellation rules. Check inbox replies stay responsive.
Proof — No duplicate accepted deliveries. Excluded counts explain the full audience. Provider threshold breach pauses only the affected scope. No requests to real recipients in CI.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Approve a sandbox campaign whose totals reconcile from eligible audience through outcomes. Require new approval for content or audience changes.
Recovery to demonstrate — Pause batches, unpublish pages to a safe fallback and cancel unclaimed intents. Preserve suppressions and reconcile in-flight deliveries.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P11.md. Keep personal data and secrets out of it.
```

## P12 • Quotes, invoices and collection

Enable a client to convert a won opportunity to a quote or invoice and see paid, outstanding and refunded amounts without conflating them with agency billing.

**Lead** — Commerce\
**Depends on** — P09\
**Estimate** — 4–7 engineer-weeks\
**Reuse** — Use Inflect money formatting after locale tests and the common event ledger. Start with one hosted payment provider and a separate merchant binding per client.

### P12.A • Quote and invoice

Store products, immutable line items, discounts, rounding policy, currency, tax inputs and due dates. Snapshot accepted quote terms. Design draft, issued, void and credit states with client-scoped numbering and audit.

**Acceptance** — Editing a product does not change an issued invoice. Rounding is deterministic for zero, two and three decimal currencies. Local invoicing rules are a launch dependency.

### P12.B • Collect through a provider

Create one hosted checkout per payment intent tied to the correct workspace merchant. Verify signed events, deduplicate receipts and record allocations, partial payments, failures, chargebacks and refunds. Never store card data.

**Acceptance** — A success redirect alone changes no balance. A duplicate paid webhook produces one ledger entry. A payment with the wrong merchant or currency is quarantined.

### P12.C • Reconcile balances

Build outstanding and settlement reports, links to the deal and a discrepancy queue. Send receipt or overdue reminders via P05 where permitted. Export an accounting-ready file with explicit timezone and currency.

**Acceptance** — A partial refund reduces net collections while leaving won value unchanged. A daily provider replay repairs a missing receipt without a second charge.

### P12.H • Hardening • Harden monetary state

Test out-of-order events, simultaneous payment attempts, expired checkout, refund after settlement, partial outage and replay from the first ledger entry. Review provider permissions and local fiscal requirements before enabling live checkout.

**Acceptance** — No negative unpaid amount without explicit credit. All transactions trace to one merchant and currency. The fixture ledger reconciles exactly.

**Exit gate** — Finance can explain invoice, net paid, credit and open balance for each test case. Obtain market-specific tax and document review before issuing live invoices.

**Rollback** — Stop new checkout and invoice issuance. Continue event reconciliation. Reverse financial mistakes with reviewed ledger entries and retain the original audit trail.

### P12 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P12 — Quotes, invoices and collection. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Enable a client to convert a won opportunity to a quote or invoice and see paid, outstanding and refunded amounts without conflating them with agency billing.
Prerequisites — P09. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Use Inflect money formatting after locale tests and the common event ledger. Start with one hosted payment provider and a separate merchant binding per client.
P12.A Quote and invoice — Store products, immutable line items, discounts, rounding policy, currency, tax inputs and due dates. Snapshot accepted quote terms. Design draft, issued, void and credit states with client-scoped numbering and audit.
Proof — Editing a product does not change an issued invoice. Rounding is deterministic for zero, two and three decimal currencies. Local invoicing rules are a launch dependency.
P12.B Collect through a provider — Create one hosted checkout per payment intent tied to the correct workspace merchant. Verify signed events, deduplicate receipts and record allocations, partial payments, failures, chargebacks and refunds. Never store card data.
Proof — A success redirect alone changes no balance. A duplicate paid webhook produces one ledger entry. A payment with the wrong merchant or currency is quarantined.
P12.C Reconcile balances — Build outstanding and settlement reports, links to the deal and a discrepancy queue. Send receipt or overdue reminders via P05 where permitted. Export an accounting-ready file with explicit timezone and currency.
Proof — A partial refund reduces net collections while leaving won value unchanged. A daily provider replay repairs a missing receipt without a second charge.
P12.H Harden monetary state — Test out-of-order events, simultaneous payment attempts, expired checkout, refund after settlement, partial outage and replay from the first ledger entry. Review provider permissions and local fiscal requirements before enabling live checkout.
Proof — No negative unpaid amount without explicit credit. All transactions trace to one merchant and currency. The fixture ledger reconciles exactly.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Finance can explain invoice, net paid, credit and open balance for each test case. Obtain market-specific tax and document review before issuing live invoices.
Recovery to demonstrate — Stop new checkout and invoice issuance. Continue event reconciliation. Reverse financial mistakes with reviewed ledger entries and retain the original audit trail.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P12.md. Keep personal data and secrets out of it.
```

## P13 • Agency plans and white label

Allow agencies to sell a plan, provision a branded workspace, meter usage and suspend service without losing client data. This can ship independently of client invoices.

**Lead** — Agency platform + finance\
**Depends on** — P08, P09\
**Estimate** — 4–7 engineer-weeks\
**Reuse** — Reuse P01 entitlements and P08 deployment journal. Scope Inflect tokens to brand slots and retain accessible defaults. Keep agency subscription billing separate from each client’s merchant.

### P13.A • Define the subscription

Model platform-to-agency and optional agency-to-client contracts, feature ceilings, seats, trial, grace, suspended and cancelled states. Use a provider sandbox and one idempotent provisioning saga per subscription.

**Acceptance** — A duplicated checkout never creates a second workspace. A downgrade stops newly disallowed actions without deleting records. Role grants never exceed the subscribed ceiling.

### P13.B • Meter usage

Record immutable usage by workspace and provider receipt with tariff version, currency, included allowance and cap. Show a preview bill and adjustments. Reconcile platform cost and client charge separately before enabling rebilling. Keep Higgsfield USD, Scenario units and Runway credits separate. Import V01 reconciled receipts. Rebill only on terms permitting it and never bill clients twice for their own provider accounts. Separate subscription usage from MR01 client campaign balances.

**Acceptance** — Retries do not double count. A mid-cycle price change retains prior rates and late receipts appear as adjustments. A hard cap prevents new billable work. A budget transfer never creates a billable unit.

### P13.C • Bind the brand

Configure logo, accessible color pair, verified custom domain, expiring domain claim and certificate status. Use verified host mapping for login, invite and email links. Provide a platform fallback and a documented offboarding path.

**Acceptance** — A domain can belong to only one active workspace or authorized agency brand. Invalid contrast falls back. Removing a binding invalidates cached routes.

### P13.H • Hardening • Harden the lifecycle

Rehearse failed payment, reinstate, conflicting domain claims, stale branded caches, failed provisioning and concurrent quota reservations. Verify billing admins cannot see contact data by default. Keep offboarding export and suppression available.

**Acceptance** — No double charge, cross-brand response or privilege expansion. A failed provision can resume or compensate with a complete journal.

**Exit gate** — Demonstrate subscribe, provision, activate, meter, downgrade, export and cancel for two brands with separate balances and one reconciled sandbox statement each.

**Rollback** — Pause new provisioning and rebilling, route affected tenants to verified platform hosts, keep the last reconciled service state and investigate disputed usage.

### P13 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P13 — Agency plans and white label. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Allow agencies to sell a plan, provision a branded workspace, meter usage and suspend service without losing client data. This can ship independently of client invoices.
Prerequisites — P08, P09. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Reuse P01 entitlements and P08 deployment journal. Scope Inflect tokens to brand slots and retain accessible defaults. Keep agency subscription billing separate from each client’s merchant.
P13.A Define the subscription — Model platform-to-agency and optional agency-to-client contracts, feature ceilings, seats, trial, grace, suspended and cancelled states. Use a provider sandbox and one idempotent provisioning saga per subscription.
Proof — A duplicated checkout never creates a second workspace. A downgrade stops newly disallowed actions without deleting records. Role grants never exceed the subscribed ceiling.
P13.B Meter usage — Record immutable usage by workspace and provider receipt with tariff version, currency, included allowance and cap. Show a preview bill and adjustments. Reconcile platform cost and client charge separately before enabling rebilling. Keep Higgsfield USD, Scenario units and Runway credits separate. Import V01 reconciled receipts. Rebill only on terms permitting it and never bill clients twice for their own provider accounts. Separate subscription usage from MR01 client campaign balances.
Proof — Retries do not double count. A mid-cycle price change retains prior rates and late receipts appear as adjustments. A hard cap prevents new billable work. A budget transfer never creates a billable unit.
P13.C Bind the brand — Configure logo, accessible color pair, verified custom domain, expiring domain claim and certificate status. Use verified host mapping for login, invite and email links. Provide a platform fallback and a documented offboarding path.
Proof — A domain can belong to only one active workspace or authorized agency brand. Invalid contrast falls back. Removing a binding invalidates cached routes.
P13.H Harden the lifecycle — Rehearse failed payment, reinstate, conflicting domain claims, stale branded caches, failed provisioning and concurrent quota reservations. Verify billing admins cannot see contact data by default. Keep offboarding export and suppression available.
Proof — No double charge, cross-brand response or privilege expansion. A failed provision can resume or compensate with a complete journal.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Demonstrate subscribe, provision, activate, meter, downgrade, export and cancel for two brands with separate balances and one reconciled sandbox statement each.
Recovery to demonstrate — Pause new provisioning and rebilling, route affected tenants to verified platform hosts, keep the last reconciled service state and investigate disputed usage.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P13.md. Keep personal data and secrets out of it.
```

## P14 • Production readiness and rollout

Move from a supervised pilot to a repeatable paid release. Explicitly exclude anything that has not passed its own gate.

**Lead** — Reliability + product\
**Depends on** — P09, P13 and all enabled modules\
**Estimate** — 3–5 engineer-weeks\
**Reuse** — Promote P01 CI checks and P09 drills to release requirements. Reuse proven Inflect audit and tenant tests where their assumptions match the CRM.

### P14.A • Prepare operations

Define service indicators, dashboards, on-call ownership, release flags, support access, redacted tracing, provider budgets and separate workspace limits. Publish customer incident, deletion, retention, data location and subprocessor procedures.

**Acceptance** — Every critical alert links to an exercised runbook. Every enabled channel and market has a named operational and policy owner.

### P14.B • Exercise recovery

Use expand-and-contract migrations, encrypted backups and point-in-time restore in isolation. Reapply tombstones and suppression records before resuming jobs. Run an offboarding export and retention cleanup, including derived data, files and search indexes. Rebuild capacity, funding, proof, segment and score projections with outreach and reservations paused.

**Acceptance** — Document measured recovery point and time, restored data reconciliation and evidence that old sends never replay. Demonstrate fallback to the previous compatible build. Reapply revocations before restoring workers and reconcile outstanding holds without replaying sends.

### P14.C • Release in cohorts

Use internal, one agency, 10%, 50%, then all eligible agencies. Separate code rollout from feature activation. Hold each external cohort through a full business day and check isolation, queue lag, error budget, support load and reconciliation.

**Acceptance** — A release owner records pass or halt with metrics at every step. An unready optional module stays off and is absent from plans and public claims.

### P14.H • Hardening • Harden the release

Simulate provider outage plus worker restart during peak load, interrupted migration, revoked support access and a scoped data incident. Review accessibility across critical paths, production dependencies, notices and independent security findings. Restore workspace keys, verify suppressed sends and dormant paid intents, repeat all mobile checks, and prove that denominator, inventory and RLS guard regressions block release.

**Acceptance** — No open critical or high-impact defect. Rollback drill meets recovery targets. No cross-client exposure, duplicate send or ledger mismatch. Stop automatically on correctness violations.

**Exit gate** — Release owner, operations, privacy and finance approve the enabled module list, measured targets and rollback evidence. Retain release manifest and incident contacts.

**Rollback** — Stop cohort expansion, disable affected writes and consumers, restore the compatible application version and reconcile durable queues before gradual reactivation.

### P14 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P14 — Production readiness and rollout. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Move from a supervised pilot to a repeatable paid release. Explicitly exclude anything that has not passed its own gate.
Prerequisites — P09, P13 and all enabled modules. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Promote P01 CI checks and P09 drills to release requirements. Reuse proven Inflect audit and tenant tests where their assumptions match the CRM.
P14.A Prepare operations — Define service indicators, dashboards, on-call ownership, release flags, support access, redacted tracing, provider budgets and separate workspace limits. Publish customer incident, deletion, retention, data location and subprocessor procedures.
Proof — Every critical alert links to an exercised runbook. Every enabled channel and market has a named operational and policy owner.
P14.B Exercise recovery — Use expand-and-contract migrations, encrypted backups and point-in-time restore in isolation. Reapply tombstones and suppression records before resuming jobs. Run an offboarding export and retention cleanup, including derived data, files and search indexes. Rebuild capacity, funding, proof, segment and score projections with outreach and reservations paused.
Proof — Document measured recovery point and time, restored data reconciliation and evidence that old sends never replay. Demonstrate fallback to the previous compatible build. Reapply revocations before restoring workers and reconcile outstanding holds without replaying sends.
P14.C Release in cohorts — Use internal, one agency, 10%, 50%, then all eligible agencies. Separate code rollout from feature activation. Hold each external cohort through a full business day and check isolation, queue lag, error budget, support load and reconciliation.
Proof — A release owner records pass or halt with metrics at every step. An unready optional module stays off and is absent from plans and public claims.
P14.H Harden the release — Simulate provider outage plus worker restart during peak load, interrupted migration, revoked support access and a scoped data incident. Review accessibility across critical paths, production dependencies, notices and independent security findings. Restore workspace keys, verify suppressed sends and dormant paid intents, repeat all mobile checks, and prove that denominator, inventory and RLS guard regressions block release.
Proof — No open critical or high-impact defect. Rollback drill meets recovery targets. No cross-client exposure, duplicate send or ledger mismatch. Stop automatically on correctness violations.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Release owner, operations, privacy and finance approve the enabled module list, measured targets and rollback evidence. Retain release manifest and incident contacts.
Recovery to demonstrate — Stop cohort expansion, disable affected writes and consumers, restore the compatible application version and reconcile durable queues before gradual reactivation.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P14.md. Keep personal data and secrets out of it.
```

## P15 • Optional inbox AI assistance

Reduce time spent reading a thread and drafting replies. Keep the rep in control and measure whether drafts actually save time.

**Lead** — Product + applied AI\
**Depends on** — P14\
**Estimate** — 3–5 engineer-weeks\
**Reuse** — Adapt Inflect external-write modes, approvals and audit receipts. Use only scope-filtered CRM reads and the existing draft composer. Defer voice bots and autonomous outbound.

### P15.A • Assemble approved context

Require workspace opt-in and an approved model agreement. Select permitted messages, timeline and approved snippets at request time. Minimize personal data, cite source IDs, set retention limits and invalidate on revocation.

**Acceptance** — A rep without note access receives no private note in model input, output or citations. A disconnected provider leaves the manual inbox unaffected.

### P15.B • Draft with review

Show a cited summary and suggested reply with edit, reject and accept-to-draft. Never grant the model a send tool. Require an authenticated human to submit through P05 with the latest policy checks.

**Acceptance** — Missing evidence triggers abstention. A price or promise requires a source. Accepting a suggestion alone creates no send and no other CRM mutation.

### P15.C • Evaluate the feature

Create at least 100 synthetic cases across supported languages, conflicting facts, withdrawals and misleading inbound instructions. Compare task time and factual errors with manual work. Track rejection, edit distance, cost per approved draft and latency.

**Acceptance** — Store model and prompt versions, evaluation rubric and redacted results. Propose a 20% median time saving with no increase in material errors before wider rollout.

### P15.H • Hardening • Harden assisted work

Test revoked access mid-request, data deletion, adversarial message content, missing citations, model outage, excessive cost and repeated acceptance. Ensure audit logs never include full raw prompts by default.

**Acceptance** — Zero cross-client disclosures or autonomous effects in the suite. All unsupported material claims are blocked or flagged for explicit review. Budget cutoff and manual fallback work.

**Exit gate** — Enable only for consenting workspaces after privacy review, zero critical failures and a measured benefit against baseline. Otherwise leave off.

**Rollback** — Disable generation, revoke the provider binding and purge transient context according to policy. Preserve human-approved business records and minimal audit receipts.

### P15 implementation prompt

```text
Work in the groovy.one repository. Read its contributor instructions, inspect current code and tests, then consult ROADMAP.md, architecture.md, data-protection.md, mobile-quality.md, video.md, marketing-design.md and marketing-research.md under docs/agency-crm/. Use packages/ui, docs/inflect and the sources pinned in docs/agency-crm/inflect.md. Run mock provider and storage contracts from tools/contract-lab.
Assignment P15 — Optional inbox AI assistance. Deliver A, B and C in order, then H. Make each a reviewable change.
Outcome — Reduce time spent reading a thread and drafting replies. Keep the rep in control and measure whether drafts actually save time.
Prerequisites — P14. Check their contracts first. Record gaps and use a local stub for any unavailable integration.
Reuse — Adapt Inflect external-write modes, approvals and audit receipts. Use only scope-filtered CRM reads and the existing draft composer. Defer voice bots and autonomous outbound.
P15.A Assemble approved context — Require workspace opt-in and an approved model agreement. Select permitted messages, timeline and approved snippets at request time. Minimize personal data, cite source IDs, set retention limits and invalidate on revocation.
Proof — A rep without note access receives no private note in model input, output or citations. A disconnected provider leaves the manual inbox unaffected.
P15.B Draft with review — Show a cited summary and suggested reply with edit, reject and accept-to-draft. Never grant the model a send tool. Require an authenticated human to submit through P05 with the latest policy checks.
Proof — Missing evidence triggers abstention. A price or promise requires a source. Accepting a suggestion alone creates no send and no other CRM mutation.
P15.C Evaluate the feature — Create at least 100 synthetic cases across supported languages, conflicting facts, withdrawals and misleading inbound instructions. Compare task time and factual errors with manual work. Track rejection, edit distance, cost per approved draft and latency.
Proof — Store model and prompt versions, evaluation rubric and redacted results. Propose a 20% median time saving with no increase in material errors before wider rollout.
P15.H Harden assisted work — Test revoked access mid-request, data deletion, adversarial message content, missing citations, model outage, excessive cost and repeated acceptance. Ensure audit logs never include full raw prompts by default.
Proof — Zero cross-client disclosures or autonomous effects in the suite. All unsupported material claims are blocked or flagged for explicit review. Budget cutoff and manual fallback work.
Use current @inflect/ui subpaths and semantic tokens for UI. Require workspace, role and field authorization in the service and worker. Exercise allowed and denied paths with synthetic clients Alpha and Beta. For changed storage apply Inflect-style scoped transactions, forced RLS, composite references and workspace encryption. Register new phone states and test the coverage ratchets. Keep transports simulated, including quotes and renders. Do not send live messages, charge customers, publish remotely or change production.
Phase gate — Enable only for consenting workspaces after privacy review, zero critical failures and a measured benefit against baseline. Otherwise leave off.
Recovery to demonstrate — Disable generation, revoke the provider binding and purge transient context according to policy. Preserve human-approved business records and minimal audit receipts.
Return changed files, migration and rollback notes, test commands and actual results, unresolved decisions and a pass or hold verdict for this assignment. Record evidence under docs/verification/P15.md. Keep personal data and secrets out of it.
```
