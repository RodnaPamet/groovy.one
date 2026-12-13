# Product and engineering decisions

## What the agency buys

The first product combines **campaign work, resource planning, on-demand video and automated lead follow-up** for agencies that manage appointment-driven businesses. An operator sets up a pipeline, form, inbox, calendar and follow-up once. A client sees which enquiries were answered, which became appointments and which generated revenue. The next client gets the same service with its own data, domain, staff and outbound approvals. An operator can also brief, price and order a short product clip, review it and deliver an approved version to that client. The proposed vertical for fixtures is home services. Confirm the actual vertical and market in P00.

The [marketing pilot](marketing-design.md) connects one brief, one funding plan and an approved video to a consent-checked email journey. Use [the eight-product comparison](marketing-research.md) to decide what to borrow and what to defer. Keep sales activities, creative approvals and outbound permissions separate.

The first useful release can run beside an existing website and billing system. The highest-value differentiator to test is **a safe, reviewable update across many clients**. Time the second setup, then measure how often later updates need manual repair. A beautiful empty pipeline cannot answer either question.

| Source signal | Design choice | When to revisit |
|---|---|---|
| HighLevel distinguishes agency permissions, locations and snapshot operations. | Separate portfolio access from reading client records. Copy versioned definitions and expose conflicts. | If one client must span several locations with common customers, introduce an explicitly authorized parent reporting scope before shared identity. |
| HubSpot supports multiple identifiers and directional associations. HighLevel documents ordered upsert matching. | Prefer exact source identity. Quarantine contradictory matches. Map roles to relationship edges. | Introduce custom objects only after three pilot cases fail typed fields plus associations. |
| Pipedrive emphasizes next activity. | Default rep home to overdue, today and missing next steps. Keep the board as a second view. | If the daily queue sees little use, inspect shadow spreadsheets and assignment rules before adding dashboards. |
| Twenty exposes workflow versions and execution state. HighLevel allows separate runs per opportunity. | A run is a durable record with a subject, trigger and immutable version. Ship a linear editor before a canvas. | Add visual branching when pilot recipes require complex parallel paths. |
| Two RodnaPamet apps already share UI history. | Mirror current Inflect once. Adapt the useful Islestone logic behind CRM contracts. | Move to a published private package when multiple release trains can test version upgrades reliably. |

## Screens to build first

| Surface | Desktop interaction | Small screen and failure behavior |
|---|---|---|
| Agency / Clients | Portfolio with setup state, last successful sync, alerts, assigned staff and template revision. Explicit **Enter workspace** action. | Searchable list, persistent workspace label, no contact previews. Losing access exits the client. |
| Workspace / Today | Assigned conversations and next tasks, ordered by response deadline. One action to reply, schedule or reassign. | One queue at a time. Preserve position after a detail view. Show stale status during reconnect. |
| Contacts | Inflect DataTable with saved filters, owner, company, status, next step and bulk actions. Detail sheet has timeline, deals and channel eligibility. | Cards, full-height sheet, focus restoration, conflict comparison and explicit empty, loading, forbidden and retry states. |
| Opportunities | Shared board/list query, expected version on move, keyboard menu and next-action badge. | Stage selector, Move menu and undo via a new authorized transition. A stale card shows the newer version. |
| Inbox and bookings | Queue → thread → contact context. Visible sender and eligibility above composer. Team week view and link preview. | One pane, back navigation and timezone always visible. No automatic resend on lost connectivity. |
| Marketing work | Request queue, workload calendar and blocked deliverables. | Brief sheet, effort cards and reschedule action. |
| Campaign and audience | Compare budgets and proofs, preview membership and inspect journey reasons. | Switch proof versions, review one decision and read the step timeline. |
| Automation and templates | Draft → simulate → approve → publish. Side-by-side local and incoming values. Click a trace to see why a step was skipped. | Read run history and pause safely. Use an explicit review step for fleet changes. |
| Creative Studio | Select one connected provider, compose an approved product brief, authorize cost, track progress and review a specific video revision. | Use six resumable screens. Disable duplicate confirmation, preserve aspect ratio and renew only authorized playback. |
| Reports and billing | Filtered KPI, comparison chart and drill-down use the same authorized query. Separate client receipts from subscription cost. | Accessible data tables below charts. Show currency, freshness and a permission-aware export action. |

Use the local Inflect primitives, real semantic tokens, focus treatment and compact density. Preserve light and dark themes. Translate via next-intl, use locale-aware money and time, and test long names and narrow screens. Keep workspace identity visible even on branded domains. Test focus order, 200% zoom, keyboard alternatives, reduced motion and screen-reader status announcements against WCAG 2.2 AA.

## Foundation requirements

Adopt Inflect’s application boundaries and follow [the data protection guide](data-protection.md), [mobile and CI plan](mobile-quality.md) and [video and connection design](video.md). Map one Inflect tenant to one client workspace. Use app.tenant_id consistently even if a CRM table calls its column workspace_id. A separate agency membership does not set client scope. Include every protected column, key version, integration receipt and asset derivative in the same migration and audit inventory.

The F01, V01, V02, MW01, MR01 and MA01 work is required for the proposed pilot. Validate the three provider presets independently and avoid cross-provider fallback. Email and calendar adapters must share the same integration registry, credential and incident controls. Each UI change needs a phone journey and each server change must preserve the tested population and enforced floors.

## Proposed implementation

Use a **modular monolith** with one deployment for the Next.js app and a separate worker process sharing TypeScript use cases. Start with Node 24, React 19, Next 16, Tailwind 4, Postgres, Prisma, object storage and a PostgreSQL-backed durable queue. This keeps the UI and tenant patterns close to the source systems. Avoid introducing a second source of truth for dispatch. Adopt a dedicated workflow engine only if long waits, concurrency and operator repair outgrow the persisted step model. A managed identity provider should supply MFA and session revocation.

| Boundary | Records and invariant | First emitted facts |
|---|---|---|
| Agency control | Agency, workspace, plan, subscription, assignment and provenance. Client data never hangs directly from an agency-wide contact ID. | workspace.created, assignment.revoked |
| MW01 work | A workspace campaign connects one goal to brief revisions, planned work, dependencies and allocations. | brief.accepted, allocation.changed |
| MR01 funding and use | A plan funds holds and settlements. Creative use requires a separate versioned grant. | transfer.approved, usage.revoked |
| MA01 automation | A published segment and score policy reference authorized inputs. Enrollment uses P07 and delivery uses P05. | member.qualified, handoff.created |
| CRM | Contact, contact point, company, relationship, custom definition, value, import row and alias. Uniqueness for external identities includes workspace, provider, source location, kind and source ID. | contact.created, contact.merged |
| Acquisition and sales | Form version, submission, touch, pipeline, stage, opportunity, stage visit, task. One intent can open a deal even if the person exists. | inquiry.accepted, opportunity.stage_entered, opportunity.won |
| Communications | Conversation, message, receipt, consent event, suppression, send intent. Destination and purpose are distinct from contact identity. | reply.received, preference.changed, send.blocked |
| Booking | Resource, schedule, hold, reservation and provider link. Prevent overlapping active buffered intervals per resource. | appointment.booked, appointment.moved, appointment.attended |
| Automation | Definition, immutable version, enrollment, step, due timer, lease and effect receipt. A subject can be a deal, booking or contact. | run.started, step.skipped, run.stopped |
| Creative | Connection revision, brief, quote, hold, render, output, asset version and review. One job per intended variation. An approved render budget never grants distribution rights. | render.submitted, asset.quarantined, asset.approved |
| Distribution | Template release, asset logical key, deployment, destination binding, base hash and compensation journal. | configuration.applied, configuration.conflicted |
| Finance and analysis | Event projections, invoice, payment allocation, credit, subscription and usage. Distinct currencies and distinct merchant accounts. | payment.settled, refund.succeeded, usage.recorded |

**Request path.** Resolve the active workspace from authenticated membership. Validate route, domain and workspace agree. Apply feature ceiling, membership, action, row and field rules. Begin a transaction with restricted role and local context. Use composite references including workspace ID. Record mutation, redacted audit and outbox atomically. Use a separate administrative path for explicit, short-lived, approved support. Agency portfolio metrics use an authorized union over assigned workspaces. Never accept scope from an arbitrary request body.

| Role | Default grant | Off by default |
|---|---|---|
| Agency owner | Plans, workspace creation, brand and assignment management | Client record content, sends, export |
| Agency operator | Setup and deployment to assigned clients | Client secrets, finance and unassigned clients |
| Client manager | Client pipeline, roster, reports and workflow review | Agency billing, raw exports, cross-client access |
| Rep | Assigned records, own tasks and permitted replies | Bulk sends, schema changes, deployment |
| Analyst | Approved aggregate metrics | Raw personal details and row export |
| Job principal | Named command in one workspace at a time, revalidated on wake | Interactive access or global reads |

**Event path.** Use an envelope with event ID, workspace, aggregate ID and revision, schema version, actor, correlation, causation, occurred time and recorded time. Emit minimal payloads and load authorized detail on demand. Deduplicate internal deliveries by consumer and event ID. Deduplicate external receipts by provider account, external event ID and type where required. Bound concurrency per client and provide fair scheduling. Retry transient errors with backoff and jitter, isolate permanent failures, and make replay observable. Separate user-visible history from the restricted audit log.

**Effect path.** Use a unique logical effect key including workspace, business action, subject and revision. Recheck approval, recipient, local send window, sender health, current consent and budget immediately before handing work to the provider. Acknowledge that an opt-out cannot recall a send already accepted. Serialize dispatch decisions with committed suppressions, pass provider idempotency keys when supported and reconcile ambiguous results before retry. Use a dry-run transport by default. Keep STOP and inbound processing available during a freeze.

**Update path.** Compare base, desired and local asset hashes. If desired equals local, do nothing. If local equals base, update. If desired equals base, keep the local override. If both changed differently, require a choice. Additions use logical keys and remapped references. Deletion of a referenced stage requires migration or archival. Never overwrite client content on rollback. Test a new manifest twice, then change one field independently on both sides.

## Pilot scorecard

These are proposed targets. They have not been measured on a running CRM. Freeze the population, reporting window and excluded test traffic before the pilot. Review weekly with agency owners.

| Decision | Metric and starting threshold | If missed |
|---|---|---|
| Is setup repeatable? | Second client from template to successful test lead within 30 minutes per pilot, excluding external sender verification. Track total elapsed separately. | Record the slowest manual binding and fix it before adding templates. |
| Are enquiries actionable? | At least 95% of eligible business-hour submissions assigned within 60 seconds. Count unresolved roster failures in the denominator. | Repair routing and expose unassigned backlog. |
| Are reps responding? | Median first human response during staffed hours under 15 minutes. Track p90, unanswered fraction and age separately. | Review staffing and queue order. Never count bots as humans. |
| Are bookings improving? | Compare unique accepted inquiries with a confirmed booking within 7 days to the prior baseline using mature cohorts. Report attended / elapsed appointments separately. | Inspect form source, no-shows and missing events before claiming uplift. |
| Is creative production dependable? | Reconcile every hold by provider and unit. Target zero duplicated jobs and unauthorized playback. Track p50 and p95 from accepted to private preview and separate provider and ingest time. | Freeze paid submits on cost drift and resume ingestion by existing job ID. |
| Can clients trust reporting? | All fixture counts and money reconcile by currency. Attribute one primary source per inquiry at creation and show later touches separately. | Hide stale or invalid totals and rebuild from the event ledger. |
| Can an agency explain its campaign? | Reconcile every hold, accepted use and recipient disposition. Report blocked work, time to approval, bookings and missing spend separately. | Pause new launches when an unexplained difference appears. |
| Is the service safe? | Zero cross-client data, unauthorized dispatches, duplicated accepted effects and unexplained money discrepancies. | Halt affected rollout immediately and reconcile. |

For a starting capacity test, seed 100 workspaces, 50k contacts in each of two busy clients, 10k active deals in one, 20 concurrent users and a 10k-recipient fake campaign. Measure on documented staging hardware for 30 minutes including a 5-minute warmup. Provisional p95 server targets on the measured window are 500 ms for the first 50 contacts and 800 ms for a deal move, plus p95 under 60 s for due internal jobs. Report sample size and avoid mixing provider latency into DB timing. Test a quiet client during the campaign.

Before live data, set region, legal basis, applicable channel rules, sender registration, retention schedules, data processing terms, incident owner, backup policy and offboarding procedure. For the pilot, propose recovery point within 15 minutes and restore within 4 hours. Test encrypted backup restoration without live outbound credentials. Apply deletion and suppression journals through the cutover point before reconnecting. These are engineering goals, not certifications.

## Worked acceptance example • two clients, one template

Use this as the first end-to-end fixture. All IDs are synthetic. Freeze the clock at 16 February 2027, 12:00 UTC. Report in Europe/Sofia. Both days in the example are on standard time. Alpha and Beta belong to one agency. Gamma belongs to a second agency and must never appear in the first agency’s results. Grant the operator configuration rights to Alpha and Beta and a separate reporting grant to Alpha only.

| UTC time | Input | Expected result |
|---|---|---|
| 1 Feb, 07:00 | In Alpha, inquiry I1 from paid search arrives for source contact C1, then the identical submission is redelivered. | One contact, one submission, deal D1 for EUR 500, one assigned first task. A separate fake email grant is recorded. |
| 1 Feb, 07:02 | A new inbound thread for C1 starts. Automatic acknowledgement at 07:03. Customer repeats the question at 07:07. Rep replies at 07:14. | One waiting interval. First human response takes 12 minutes. Automated acknowledgement does not reset or stop this timer. |
| 1 Feb, 07:20 | Book D1 for 3 Feb, then move it to 4 Feb. Deliver the prior reminder timer after the move. | One current appointment and one obsolete reminder suppressed. The pending inquiry follow-up stops. |
| 1 Feb, 09:00 | I2 arrives from a referral for the same source contact C1 and opens D2 worth EUR 200. No booking follows. | Still one contact. Two distinct enquiries and deal histories. C1’s first touch is paid search, latest touch is referral. D2 has its own next task. |
| 1 Feb, 10:00 | I3 arrives for C2 via organic search, opens D3 worth EUR 300 and books a visit for 5 Feb. C2 opts out before a queued promotional email dispatch. | Two contacts and three deals. The pending promotion is blocked and the decision is logged. |
| 4–5 Feb | Attend D1 and win it. Mark D3 no-show and then lost. Keep D2 open. | Two elapsed appointments, one attended. One won, one lost, one open. A no-show is an appointment outcome independent of the later loss. |
| 6 Feb | Apply the Alpha setup to an empty Beta twice. Modify a stage label locally, then push a different upstream label. | Single copy of each reusable asset. One conflict for review. Beta holds no Alpha records or contact permissions. Its channels remain off. |
| 7 Feb | After P12 only, settle EUR 100 on D1. Receive a successful EUR 20 refund twice with the same event ID and a failed EUR 30 refund. | Net received EUR 80, exactly two successful monetary postings. Won value stays EUR 500. |

**Expected Alpha report.** For the 1 February inquiry cohort at the frozen clock there are 3 accepted enquiries from 2 people. Booking conversion is 2/3 (66.7%), attendance is 1/2 (50%), closed-deal win rate is 1/2 (50%) and enquiry-to-win is 1/3 (33.3%). Open pipeline is EUR 200. Paid search receives EUR 500 won value based on the inquiry’s source. Do not assign the win to C1’s later referral. Only one inbound conversation qualifies for the response metric. A dashboard before P12 should omit collected cash entirely.

**Expected isolation.** The operator sees two setup statuses, only Alpha in the reporting scope and no raw contacts without a separate grant. Beta’s manager sees zero contacts and zero deals, with undefined ratios shown as an em dash. A manager with both workspaces explicitly authorized still sees two independent client totals. Replay the entire receipt stream using the same event IDs, rebuild projections and compare counts, amounts and visibility. Results must remain identical.
