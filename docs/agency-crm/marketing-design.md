# A campaign from brief to booking

[Product comparison](marketing-research.md) · [Roadmap and phase prompts](ROADMAP.md) · [Assignments](backlog.csv)

## First pilot

An agency plans a seasonal service offer for Alpha. The target is ten qualified bookings in a month. A producer requests a vertical clip and one email. The planner assigns production, reserves time and proposes a budget. A finance approver funds the work. The producer selects a Higgsfield, Scenario or Runway Gen-4.5 preset. A reviewer approves the exact derivative for email. A qualified enquiry enters a follow-up journey and books while the message waits. The client sees one booking, one canceled follow-up, actual creative cost and remaining budget. Beta can reuse a sanitized template after supplying its own settings.

Use **one campaign ID per workspace**. Labels, URLs and tracking codes can change. One campaign can have multiple deliverables and journeys. A project can finish before a launch. An asset can be reused only through a new scoped usage record. Separate the following decisions in the UI and in storage.

| Area | Authoritative state | Decision and boundary |
|---|---|---|
| MW01 work | Goal, campaign, brief revision, template version, work item, dependency, allocation and time entry | An accepted request authorizes planning. A work item references one P03 activity where sales follow-up is required. |
| MR01 funding | Plan revision, allocation, transfer and immutable postings by currency | A budget owner proposes and a distinct authorized approver commits. Only V01 can reserve a render and only P05 can dispatch a message. |
| V02 library and MR01 review | Master, derivative, proof version, review stage, usage grant and expiry | A reviewer can approve use within a purpose, channel, market and time range. Paid generation, download and publication each require their own permission. |
| MA01 audiences | Segment and score definitions, membership events, program version and eligibility decision | A marketer previews and a publisher activates a pinned version. P02 permission and suppression remain authoritative. |
| P07 and P05 delivery | Enrollment, wait, effect key, delivery intent and provider receipt | The worker checks current access, goal, consent, cap, rights and spend just before external delivery. P11 batches use this same decision path. |
| P09 outcomes | Rebuildable projections keyed by event and campaign | Count unique bookings separately from influenced touches. Preserve unknown tracking, canceled bookings and refunds as explicit states. |

## Three screens using the Inflect port

- **Work** opens a queue and calendar with requested, scheduled, blocked, in review and done views. A brief sheet shows a deadline in the client timezone, dependencies, owner, estimate and available hours. On a phone, use cards and a reschedule action with a keyboard alternative to dragging.
- **Campaign** opens the goal, due work, available budget, active versions and bookings. Use a compare sheet for transfers. The approvals inbox shows the last accepted proof beside the candidate, review comments and expiry. On a phone, switch versions at the same video timestamp and keep approve and return actions separate.
- **Audience & journey** shows entry criteria, original event versus current state, sample reasons, frequency policy and a chronological trace. On a phone, show steps as a list. A saved segment is a versioned team definition. Copy selected predicates from a P02 personal view only after checking field grants and confirming publication.

## Rules that keep the modules consistent

1. **Isolation.** Bind the actor, session, role, purpose and workspace in the transaction. Use forced row policies, composite foreign keys, encrypted briefs, private comments, decision reasons and audience inputs. Update both database inventories, rotate and restore new values. Use keyed equality indexes only on approved fields. A revoked field blocks dependent predicates, counts and exports. Workers receive scoped IDs and recheck grants. Apply suppression and erasure to derived membership and traces.
2. **Shared team capacity.** Keep client work private. A scheduler with an explicit agency staffing grant can see aggregate free minutes for assigned staff from a separate projection. Never return another client's tasks, names, rates or blocked intervals to client users. Enforce capacity atomically against the staff calendar, approved leave and concurrent allocations. Count a work item once across views. Show a generic conflict when availability cannot be disclosed.
3. **Money.** Within one workspace, period and currency, available equals approved allocation plus transfers in minus transfers out, outstanding holds and net settled cost. Record minor units, original currency and a unique business reference. Settling releases the corresponding hold and posts the actual in one transaction. Reconcile overruns as explicit variances and stop new spend. An unknown provider result keeps the hold. Forecast and scenario rows never authorize expenditure. Labor estimates remain separate from vendor cash. Never combine currencies without an approved exchange policy.
4. **Review and launch.** Bind a release to the hashes of copy, derivative, audience definition, policy and sender, plus the campaign revision. A changed input requires fresh review. Dynamic segment membership can change under the approved rule. P11 bulk releases additionally pin the frozen audience. A later opt-out always wins. Revoking a proof stops new use, queued effects and revocable links. Keep receipts for already accepted actions.
5. **Messaging.** Use a unique enrollment key per workspace, program version, subject and allowed entry period. Distinguish replay prevention from an atomic frequency claim shared across programs for the same workspace, contact point, channel and purpose. Check contact-level suppression as well. A shared switchboard never merges two people. A completed booking, reply or withdrawal stops pending nurture. Suppress uncertain outcomes until reconciliation. Pilot email only, with quiet hours in the recipient timezone and a hold if policy or timezone is unknown.
6. **Reporting.** Count one sourced campaign per enquiry by the first eligible tracked touch in the configured window. Other eligible campaigns receive an influenced touch only. Define the window before the pilot. Exclude synthetic traffic from live reports. Show completed deliverables, median approval time, committed and actual costs, eligible and skipped recipients by reason, unique bookings and won revenue. A missing cost or zero bookings makes cost per booking unavailable. Never describe attributed outcomes as causal lift.

## Acceptance rehearsal

| Synthetic action | Expected evidence |
|---|---|
| Accept a brief twice and request six hours from an editor with four hours free | One project, a visible capacity conflict and no leaked Beta work. Splitting work across days clears the conflict. |
| Allocate 1,000 units, hold 120 for a clip, then settle 90 twice | Available goes from 1,000 to 880 to 910 and stays there. A proposed transfer of 920 fails. Canceling a forecast leaves the ledger unchanged. |
| Approve proof 1, revise a disclaimer and replace it with proof 2 | Proof 1 stays in history. Proof 2 requires new review. A queued use of the revoked original is blocked. |
| Replay 100 distinct candidate contacts, with disjoint groups of 10 suppressed, 5 capped and 5 already booked | Exactly 80 simulated intents. Revoke consent for 3 and book 2 more before dispatch. Exactly 75 remain eligible. Retry every event and confirm one receipt per accepted intent. |
| Roll back a template after Beta has edited a deadline | Beta keeps the local edit, has no Alpha IDs or funds and cannot send with an unbound sender. A revoked operator loses direct and aggregate access. |

**Scope decisions.** Confirm the pilot market, sending policy, review thresholds, retention, working calendars, currency and finance owner at P00 review. Validate a single service-business journey before adding commerce events, additional channels, resource optimization or live accounting connectors. All tests use simulated transports. Existing production holds remain in force.
