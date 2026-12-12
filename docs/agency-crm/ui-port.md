# UI01 • Complete the neutral Inflect UI

**Outcome.** A developer can assemble a list, workspace, detail editor, dashboard or wizard from the same primitives, interactions and tokens used in Inflect. The CRM owns its routes, data, permissions, terminology and actions. P00 supplies an English proof. UI01 finishes the reusable surface, including Bulgarian fixtures and accessibility checks. P01 attaches real access control. F01 exercises the same components with protected data and provider settings.

The [roadmap](ROADMAP.md) and [backlog](backlog.csv) assign 4–7 engineer-weeks including hardening. Review the estimate after UI01.A, especially if local equivalents lack rendered tests. Record results in `docs/verification/UI01.md` and link the tested revision. File counts here describe the upstream scope. See [local inventory](../inflect/) and [integrity manifest](../inflect/ui.lock.json) for what has been imported.

## UI01.A • Inventory and ownership

Baseline [Inflect Compliance beaa06b9](https://github.com/RodnaPamet/inflect-compliance/tree/beaa06b9b3ed97319fdea1e137ef02837e1a4f92). Count every tracked TypeScript and TSX path, including tests and aliases, once under its original path. This yields **488 candidates** across nine roots. This count includes nonvisual helpers, wrappers and domain modules requiring a decision. It does not imply 488 independent widgets.

| Upstream root | TS/TSX | Decision criteria |
|---|---:|---|
| [packages/ui](../../packages/ui) | 226 | Preserve all sources. The breakdown is 10 top-level primitives and helpers, 22 chart modules, 23 hook files including one test, 167 icon files, four library helpers and one empty root export. Use subpath imports. |
| `src/components/ui` | 201 | Include all neutral controls, data views and visualizations. Map re-exports to their package implementation. Extract visual parts of mixed domain widgets behind typed inputs. |
| `src/components/layout` | 32 | Include neutral sidebar, navigation, header, list, workspace, detail and mobile slot behavior. Inject route and user state. Replace product marks and app-specific connectors. |
| `src/lib/hooks` | 15 | Retain keyboard, focus, form, time, URL and scrolling behavior. Replace data and mutation hooks behind the CRM’s own APIs. Exclude domain-only calculations such as the risk matrix. |
| `src/components/filters` | 2 | Map FilterBar and FilterToolbar to the host filter directory. Verify URL synchronization, chip removal and reset. |
| `src/components/theme` | 3 | Map ThemeProvider, ThemeToggle and AppToaster to tested equivalents or host adapters with the CRM preference key. |
| `src/components/app-shell` | 1 | Adapt shortcut-help-overlay to show only enabled CRM shortcuts. |
| `src/components/nav` | 2 | Adapt BackAffordance and NavigationTracker to safe, workspace-local back destinations. |
| `src/components/command-palette` | 6 | Adapt CommandPaletteTopBarButton, command-palette-provider, command-palette and index. Replace use-entity-search and use-palette-commands with workspace-scoped command and search contracts. |

**Reconcile the initial port.** The package contains 232 tracked files in total, of which 226 are TS/TSX. For the three host roots in the integrity inventory, the initial selection includes 175 of 201 UI files, 17 of 32 layout files and 8 of 15 hook files. Review each of the 48 omissions, including three upstream tests. The two filters moved under `src/components/ui/filter`. Review the other 12 candidates from the four remaining roots against existing CRM equivalents. Resolve all 60 remaining decisions before claiming full coverage. These are counts of source paths. Re-test the imported paths too, because a hash match cannot establish rendered behavior.

Reproduce the denominator in a separate checkout of the pinned donor. Additional dependencies discovered by import tracing belong in an explicit supplement so new upstream releases cannot silently change the baseline.

```bash
git ls-tree -r --name-only beaa06b9b3ed97319fdea1e137ef02837e1a4f92 -- \
  packages/ui src/components/{ui,layout,filters,theme,app-shell,nav,command-palette} src/lib/hooks \
  | grep -E '\.tsx?$' | sort -u | wc -l
```

From the groovy.one root, run `node scripts/check-inflect-ui.mjs --upstream /path/to/inflect-checkout` against the pinned checkout. That verifier covers the package and tracked host selection. Account for the extra companion roots in the UI01 review as well.

For each source record its upstream path and digest, one decision, local implementation or exclusion reason, patch rationale, owner and test ID. Keep the donor path even when local paths change. Use **copy** for unchanged files, **adapt** for changed local implementations, **equivalent** for a proven alternative or thin re-export, and **excluded** only for justified non-neutral material. A planned adaptation stays open until it has proof. Include CSS, translations, font licenses, third-party notices, test assets and runtime dependencies in a companion review. Change the pin and inventory in the same review when upgrading.

### Review queue for the initial omissions

Use the per-file list in the integrity manifest. Each decision below is a recommended starting point. Verify neutral equivalents with fixtures before accepting a proposed exclusion.

| Group | Count | Review task |
|---|---:|---|
| Layout omissions | 15 | Exclude the donor audit mark. Match the other 14 files to neutral chrome, sidebar, menu, locale, session notice, calendar badge, notification and workspace slots with injected account data. |
| Domain-bound visual components | 11 | Review ComplianceStatusIndicator, EvidenceGallery, FrameworkBuilder, FrameworkMinimap, GraphExplorer, SankeyChart, NextBestActionCard, OnboardingTour, ai-assist-rail and the two risk charts. Retain neutral gallery, graph, tour and card behavior when separable. Exclude compliance rules and replace traceability datasets with typed fixtures. |
| Pickers, filter examples, presets and recommendation rules | 6 | Adapt WidgetPicker, entity-picker and user-combobox. Supply neutral examples, permission-filtered preset interfaces and a next-action slot. Keep donor APIs and recommendation logic out. |
| Product icons | 7 | Review six Dub icons and plan-feature-icons for rights and brand relevance. Use an existing licensed neutral glyph when applicable. |
| Colocated tests | 3 | Adapt use-autosave-fields, use-toast-with-undo and use-zod-form regressions. Confirm failed edits remain recoverable, undo runs once and validation focuses the field. |
| App-level hooks | 6 | Review the barrel and entity list behavior. Replace use-api, use-tenant-mutation and use-tenant-swr behind CRM contracts. Exclude the risk matrix configuration. |
| Companion directories | 12 | Use the theme, app-shell, nav and command palette decisions above. Confirm the search source and history cannot return another workspace’s data. |

## UI01.B • Completion by behavior

Use [the reuse analysis](inflect.md) for module paths and dependency details. Keep host adapters outside the source workspace. Where a component mixes visual behavior and compliance state, provide typed inputs and callbacks, then demonstrate the neutral case in fixtures before enabling CRM operations.

| Family | Required demonstration |
|---|---|
| Shell and navigation | One main landmark. Collapse and reopen the rail, navigate with the phone drawer, open a command by keyboard, dismiss help and return focus. Clear recents and back targets on workspace switch. |
| Forms and editing | Input, date, single and multiple choice, async search, rich text, file selection, invalid, dirty and disabled states. Announce errors and keep confirmation reachable above the keyboard. |
| Lists and entity detail | Table and cards share stable IDs, filtering and sort. Exercise virtualized and paginated lists, bulk selection, canceled loads, stale updates, overflow controls, detail return and empty results. |
| Overlays and feedback | Modal, popover, sheet, tooltip, toast and undo. Exercise nesting, Escape order, focus return, reduced motion and keyboard insets. |
| Analytics and dashboards | Show zero, empty and missing values separately. Render multiple charts together with distinct IDs, formatted units and tabular alternatives. Exercise keyboard access and resize behavior. |
| Theme and language | Check all 47 contract variables under both themes, correct text contrast, long English and Bulgarian labels, pluralization and locale-aware dates and amounts. Use synthetic customer names. |
| Helper modules | Typecheck public paths, exercise date and amount formatting, check every icon import, test cursor resets and unmount cleanup. Keep server state and user content outside browser preferences. |

**Exclusions.** Leave compliance framework construction, evidence and control workflows, risk rules, audit editions, donor company marks, billing entitlements and vendor-specific search endpoints in the donor. Extract reusable tree, gallery, diff, status and diagram presentation where it exists. Exclude live credentials, real records, donor telemetry, installation scripts and historical migrations. Business-specific adapters, such as a CRM deal mutation, follow the feature’s own phase. A whole module cannot be skipped solely because its donor route was compliance-specific.

## UI01.C • Input and theme matrix

Use the [mobile guide](mobile-quality.md) for exact phone profiles, floor values and failure categories. The English proof is the starting fixture. For UI01, verify both themes in both languages on desktop and add the three fixed phone profiles. Resize across 639, 640, 767 and 768 CSS px without reloading. Confirm one accessible representation of each row. Exercise a 34 px bottom inset, visible 44 px primary actions, 16 px coarse-pointer input text, keyboard navigation, reduced motion and screen-reader labels.

Start the port matrix with eight fixtures per profile. Use shell, phone drawer, populated list, selected list, invalid edit, nested overlay, filtered empty state and dashboard. **Eight states × three phone profiles = 24 mandatory captures** for UI01. Keep this component matrix separate from the 78 eventual product captures. Add rendered tests for all other in-scope behaviors. Report failed navigation or missing headings as missing evidence.

## UI01.H • Release gates

Run the following local checks from the project root after dependency installation. Use the project’s documented environment for browser tests. Passing these checks is a starting point for the evidence below.

```sh
node scripts/check-inflect-ui.mjs
npm run typecheck:ui
npm run typecheck
npm run build
npm run test:e2e
```

| Gate | Required proof | Negative control in an isolated test fixture |
|---|---|---|
| Provenance | 488 distinct decisions, 226 package TS/TSX files, zero unexplained differences, all neutral paths implemented or proven equivalent | Omit a host path or modify a pinned digest and verify failure. |
| Dependency boundary | No host import in the package, all external imports declared, one resolved version of each shared peer, both compilers and production CSS passing | Add a donor domain alias or remove a required class scan path. |
| Rendered coverage | Every high-risk interaction in the matrix has an executed assertion on behavior. Keep per-project counts of rendered tests, E2E specs and registered primitives at or above the prior accepted revision. | Skip the focus-return test or replace an accessible control with an inert element. |
| Phone evidence | 24 required captures, all seven fixed metrics at zero, no page overflow or missing states | Cover Save with an overlay and remove a capture separately. |
| Server coverage | Preserve the [Inflect percentage floors](mobile-quality.md) for every populated source group, including unimported production files. Count each expected coverage report exactly once. | Drop one report and empty one configured group in separate runs. |
| Recovery | Restore the previous package, host adapters, catalogs and lockfile together. Rebuild and replay the P00 proof. | Detect a host adapter built against an incompatible package. |

For each gate attach the tested revision, run command, expectations, observed results and unresolved gaps. Hold UI01 while neutral candidates remain deferred, tests are skipped, overrides lack review or protected behavior cannot be reproduced.
