# Mobile views and test coverage

**Start English checks in P00, prove the component library in UI01 and integrate the workspace flows in F01.** Add each new screen to the phone checks when it lands. A desktop approval flow can hide its final button under the keyboard on a phone. An implementation can meet every coverage percentage and still charge twice when someone taps twice. Test both outcomes directly.

## Verified Inflect behavior

The reference is [Inflect Compliance release 3.514.0](https://github.com/RodnaPamet/inflect-compliance/tree/beaa06b9b3ed97319fdea1e137ef02837e1a4f92). The counts below come from the source and GitHub Actions history. They describe the donor application.

### Responsive views

| Source | Behavior to preserve |
|---|---|
| [DataTable](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/src/components/ui/table/data-table.tsx#L683-L729) and [DataTableCards](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/src/components/ui/table/data-table-cards.tsx) | Below 768 CSS px, populated tables default to cards via `mobileFallback="card"`. Both renderers use one TanStack table instance. The first field becomes the title. Columns with `meta.cardAction` move into an overflow menu. The docked selection toolbar and infinite scroll remain available. Loading, error and empty states follow the table path. |
| [useIsBelowMd](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/packages/ui/src/components/ui/hooks/use-is-below-md.ts) and [useMediaQuery](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/packages/ui/src/components/ui/hooks/use-media-query.ts) | The card breakpoint is 768 px. The overlay hook calls a device mobile below 640 px. Both defer detection until mount to keep server and first client output consistent. At 640–767 px cards can coexist with desktop-style overlays. |
| [MobileNavDrawer](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/src/components/layout/MobileNavDrawer.tsx), [Sheet](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/src/components/ui/sheet.tsx), [Modal](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/src/components/ui/modal.tsx), [Popover](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/src/components/ui/popover.tsx) | Navigation opens from the side. The default responsive sheet moves to the bottom. Modal and eligible popover interactions use a mobile drawer. Retain the Vaul and Radix behavior, focus handling and safe-area padding. |
| [ScrollCueStrip](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/src/components/ui/scroll-cue-strip.tsx), [hit areas](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/packages/ui/src/components/ui/hit-area.ts), [touch CSS](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/src/app/globals.css#L665-L691) | Horizontal tabs signal hidden options. `TOUCH_HIT_AREA_CLASS` enlarges a small control’s tap area. Coarse-pointer text fields render at 16 px to avoid focus zoom on iOS. |

### Two phone test runs with different scopes

**Pull request and main.** The [mobile Playwright project](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/playwright.config.ts#L82-L100) uses Chromium with a touch profile. The [E2E job](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/.github/workflows/ci.yml#L2131-L2149) skips the merge group. The [fixed route file](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/tests/e2e/mobile-ratchet.ts) lists 21 seeded route or overlay entries and three entries needing dedicated records. The two configurations are 390 × 844 dark Bulgarian and 360 × 780 light Bulgarian. This makes 48 expected captures. `KNOWN_DEFECTS` is empty and `DRIFT_ALLOWANCE` is zero.

- [Four invariants](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/scripts/mobile-audit/measure.ts#L633-L659) require zero clipped controls, text inputs below 16 px, controls covered by overlays and overflowing tabs without a cue.
- [Seven counts](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/tests/e2e/mobile-ratchet.ts#L97-L117) track failing routes for `clipped`, `inputUnder16`, `overlayCoversControl`, `overlayCoversText`, `tabsNoCue`, `tapUnder24` and `englishLeaks`. Both route sets have a zero baseline in both configurations. [holdRatchet](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/tests/e2e/mobile-support.ts#L82-L108) checks equality. A fixed route must load to count.
- Journeys use [holdScreen and expectThumbSized](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/tests/e2e/mobile-journey-support.ts#L51-L84). The primary action must be in view and measure at least 44 px on its shorter side. The [safe-area test](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/tests/e2e/mobile-safe-area.spec.ts#L1-L54) forces a 34 px bottom inset and verifies that the browser applied it.

**Nightly.** A separate [workflow](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/.github/workflows/mobile-audit.yml) discovers page routes, resolves records and opens extra states. The three [audit profiles](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/scripts/mobile-audit/configs.ts) are 390 dark Bulgarian, 390 light English and 360 dark Bulgarian. [compareReports](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/scripts/mobile-audit/report.ts#L171-L204) compares common captures against the last successful run, counts missing captures separately and excludes console errors from regression counts. New pages enter the comparison on a later run.

The [11 December audit at f683cfe](https://github.com/RodnaPamet/inflect-compliance/issues/6295#issuecomment-7635887754) illustrates the difference. Pages with a target under 44 px rose from 64 to 65 in the English profile. Both Bulgarian profiles went from one to two pages with English interface text. A missing record prevented one page capture in each profile. These are historical observations from an earlier commit. The fixed-route zero targets cannot establish whole-product readiness.

### Three separate coverage controls

**1. Server percentages.** The following are the [enforced minimums](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/jest.thresholds.json). The older [RATCHET_FLOOR constants](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/tests/guards/coverage-ratchet.test.ts#L44-L176) provide a second, sometimes lower, minimum against edits to that file. The job’s “≥60%” label does not describe the individual checks.

| Source group | Branches | Functions | Lines | Statements |
|---|---:|---:|---:|---:|
| Use cases | 79% | 81% | 88% | 87% |
| Policies | 86% | 95% | 93% | 92% |
| Events | 75% | 60% | 78% | 77% |
| Library | 78% | 81% | 89% | 88% |
| Global remainder | 79% | 81% | 87% | 85% |

The [Jest scope](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/jest.config.js#L146-L168) includes TypeScript and TSX under `src/app-layer` and `src/lib`, excluding declarations, `types.ts` and colocated tests. Unimported production files remain in the denominator. The [merger](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/scripts/check-merged-coverage.ts) uses the longest matching path prefix. Global contains the remainder. UI components and route pages need separate behavior tests.

**2. Complete CI inputs.** [Seven test shards](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/.github/workflows/ci.yml#L707-L709), Ratchets and Flue supply nine Istanbul reports. The [merged job](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/.github/workflows/ci.yml#L1216-L1252) checks the expected count and rejects empty groups. A [workflow test](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/tests/guardrails/coverage-gate-population.test.ts) checks that the test producers still participate. The release commit skipped CI. Its [parent run](https://github.com/RodnaPamet/inflect-compliance/actions/runs/48962141447) passed E2E and coverage. Raw logs were unavailable, so exact measured percentages remain unverified.

**3. UI test inventory.** I ran [countCoverage and countCoverageAt](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/scripts/lib/coverage-floors.js) against the checkout and its commit. Both matched [the saved floors](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/tests/guards/coverage-floors.json) exactly. There are **750 rendered test files, 74 E2E spec files and 7 registered high-risk primitives**. These are file and registry counts. The [registry](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/tests/guards/behavioural-coverage-registry.test.ts) links a primitive to a rendered test. The [guard](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/tests/guards/rendered-coverage-floor.test.ts#L456-L538) compares counts with the floors and the first parent in CI. A deliberate removal requires a matching explicit floor reduction. The [release script](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/scripts/raise-coverage-floors.mjs) only raises counts.

## Proposed agency CRM implementation

### P00 • CI setup

1. **Start small.** Use one instrumented Jest run with unit, rendered and database-backed integration tests. Upload one `coverage-final.json`. With one producer, run `npx tsx scripts/check-merged-coverage.ts coverage-shards jest.thresholds.json 1`. Update the expected number from the actual job matrix whenever work is split. Adapt the upstream guard to the CRM job names. Register each nonempty group as it appears, using the percentages above as the proposed minimums. Fail if a configured group disappears.
2. **Protect the denominator.** Add a fixture for an unimported production file, a missing artifact and an empty group. Confirm each changes the result as expected. Check CLI globs, exclusions and the actual identities of contributing jobs. Run the gate for pull requests, merge candidates and main. Persist group totals and observed percentages with the tested SHA. Require an explicit diff for any weakening of a floor or scope.
3. **Set local inventory floors.** Start with the CRM’s real counts and update the donor’s hard-coded population checks. Keep separate counts of rendered files, E2E specs and registered primitives. Compare against the base commit and raise floors on release. Map every high-risk primitive to a specific rendered behavior. Fail if a test is missing or skipped. Avoid inheriting Inflect’s historic counts or Flue-specific project assumptions.
4. **Install phone checks.** Reuse [measurement logic](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/scripts/mobile-audit/measure.ts) and its [controlled defect fixtures](https://github.com/RodnaPamet/inflect-compliance/blob/beaa06b9b3ed97319fdea1e137ef02837e1a4f92/tests/e2e/mobile-measure.spec.ts). Replace compliance routes, labels, cookies, record resolvers and language exceptions. For the English prototype, use 390 × 844 dark, 360 × 780 light and 390 × 844 light profiles. At the localization gate in UI01, switch the first two to Bulgarian and retain the third in English. Use synthetic data for screenshots and traces. Report missing fixtures separately from rendering failures. A missing capture fails the fixed suite.

### UI01 • Full neutral UI port

Use the [UI scope and evidence checklist](ui-port.md) before adding real client access. Verify the complete neutral surface in isolation, record all upstream decisions, prove the phone and keyboard interactions, and check English and Bulgarian fixtures before closing UI01. A passing package hash check alone measures source integrity.

### F01 • Responsive foundation after P01

Set up one list implementation for contacts, opportunities and media jobs. Preserve the active client, filters, selected IDs, sort and pagination across rotation. Clear selection, drafts and cached previews on a client switch. At widths **639, 640, 767 and 768 px**, resize without reloading and assert the correct list and overlay combination, one accessible row per record, and no lost focus or duplicate submission.

Create the following fixed states as their features land. Test each in all three pull request profiles. Keep zero failures for the seven upstream counts, the four invariants and document-level horizontal scrolling. For a meaningful localized test, use Bulgarian controls with an English contact name, a long company name and an unbroken media filename. Exempt only known fixture content.

| Area | Fixed states to capture | End-to-end proof |
|---|---|---|
| Shell and people | Client switcher, contact cards, selected contacts, edit sheet | Select a second-page record, rotate, confirm the same selection, switch clients and verify zero retained selections or names. |
| Sales | Rep queue, deal detail, move menu | Move a deal without dragging. Verify one stage event after a double tap and a visible conflict after a concurrent edit. |
| Capture and inbox | Public form, validation errors, conversation, reply composer | Correct a rejected submission and send once. The keyboard must leave the reply action visible. Opt out before the next send and verify zero provider calls. |
| Booking and automation | Slot picker, booking confirmation, running workflow | Reserve a slot from two sessions. Confirm one booking. Cancel a waiting workflow and verify no later dispatch. |
| Client setup and reporting | Template preview, conflict review, report drill-down | Show a client-local override and preserve it on rollout. Drill into a total without exposing another client’s data. |
| V01 provider connections | Connection list, scope confirmation, revoked connection | Connect a simulated provider, disconnect it and verify an existing preview cannot start another paid job. No token or raw provider response appears in a trace. |
| V02 creative studio | Brief, quote, confirmation, progress, review, approval | Run the six-step acceptance test below using a deterministic provider stub. |

The full matrix is **26 states × 3 profiles = 78 captures** when all listed modules are enabled. Add a dedicated route or open-state identifier for each entry. Assert the expected tenant and page heading before measuring. A redirect to a perfectly laid-out sign-in page must fail. Use generated records for the current phase and maintain a separate list of planned states until their features exist.

### V01–V02 • Video generation on a phone

| Step | Required behavior | Failure test |
|---|---|---|
| Brief | Show client, approved text prompt, model, duration and aspect ratio. Keep draft history private to that client. | Rotate and reload. Restore the saved draft once. Switch clients and verify that no draft text, thumbnail or media URL remains. |
| Quote | Show rate, currency or credits, units, total, expiry and provider. Bind the quote to the precise brief revision. | Edit the approved prompt. Invalidate the previous quote and block confirmation. No render request may leave the service. |
| Confirm | Give the budget owner a visible 44 px confirmation control above the keyboard and safe area. | Double tap, disconnect and reopen the same local request. Expect one reservation and at most one provider job. Follow the provider-specific recovery rules below. |
| Progress | Display queued, running, failed, cancelled and ready states. Preserve job identity after a refresh. | Replay and reorder status events. The job stays terminal after completion. A failed job settles or releases its reservation under the declared billing policy. |
| Review | Fit 9:16 and 16:9 video without cropping. Provide controls, a poster, caption support and an accessible text alternative. | Expire the preview URL during playback. Reauthorize before refreshing it. A revoked reviewer receives no replacement URL. |
| Approve | Bind approval to the exact output version and client. Keep publication separate. | Replace the video while the review sheet stays open. Reject stale approval, display the new version and record no publication. Repeated approval of the same version produces one decision. |

**Provider-specific recovery.** In [Scenario](scenario.md), render HTTP 269 as a quote in compute units. After an uncertain submission, show a pending reconciliation state and disable repeat submission. In [Higgsfield](higgsfield.md), display the USD estimate and allow the worker to replay only the identical request with the same idempotency key. Acknowledge a cancellation request separately from its final outcome. Keep provider completion and private playback readiness distinct for all three providers. In [Runway](runway.md), test prompt changes after review, one-use approval, status recovery on a phone and an ambiguous submission with zero automatic retries.

For every step check the 34 px inset, keyboard operation, an explicit disabled state while a charge is pending, error recovery and a screen-reader announcement for meaningful job transitions. Keep CI independent of live provider charges. Log only synthetic job references and state transitions.

### MW01, MR01 and MA01 • Marketing operations

Add these states to the required capture manifest as the corresponding controls ship. Run the existing viewport, keyboard, accessibility and coverage checks on every state. Use [the same fixtures](marketing-design.md#acceptance-rehearsal) on desktop and phone.

| Phase | Phone journey | Required failure check |
|---|---|---|
| MW01 | Accept a conditional brief and split work across two days without dragging. | Another planner consumes the slot. Keep the draft, explain the conflict and hide other clients. |
| MR01 | Compare funding, review a proof at a fixed timestamp and return it for revision. | Expire the grant with the sheet open. The old action fails and remains disabled after reconnecting. |
| MA01 | Preview a segment, simulate a waiting step and inspect a canceled send. | Withdraw consent on a second device. The timeline shows the stop reason and offers no resend shortcut. |

### P09 • Pilot decision

Run all enabled fixed states and journeys. Run the whole-route audit nightly using the last successful reference, with zero missing captures for enabled routes. Check each newly discovered route immediately against the invariants. Also compare failures by route ID so fixing one screen cannot offset a regression on another.

Before accepting the pilot, repeat assignment, reply, booking, marketing work rescheduling, proof review, journey inspection and any enabled video approval on a physical iPhone using Safari and an Android phone using Chrome. Check soft keyboards, back navigation, rotation, safe areas and interrupted connectivity. Save the tested commit, browser and OS versions, fixture revision, capture inventory, failing route IDs, coverage totals, result of the duplicate-charge test and unresolved issues. Block pilot approval for any client data leak, duplicate charge, inaccessible primary action or missing evidence on an enabled journey.
