# Marketing automation, resources and work • product comparison

**Recommendation.** Give each client one campaign with a goal, a work plan, a funding limit, approved creative and audience rules. Let the agency trace a booked appointment to the work and spend behind it. A campaign manager should be able to answer three questions before launch. Who can finish the work? Which approved version can we afford to use? Who is still eligible to receive it?

[Roadmap](ROADMAP.md) · [Engineering contracts](marketing-design.md) · [REA evidence](marketing-evidence.json) · [Source register](#source-register)

## Where the products overlap

**●** indicates direct evidence in the reviewed materials. **◐** indicates a narrower or adjoining capability described below. A dash means the sample did not establish the capability. No scores are implied. Each row points to the owner of the proposed behavior in groovy.one. MAP means marketing automation platform, MRM means marketing resource management and MWM means marketing work management.

| Capability | Marketo | Klaviyo | HubSpot | Aprimo | Uptempo | IntelligenceBank | Wrike | Asana | Owner |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|---|
| Audience rules and segment membership | ● | ● | ● | — | — | — | — | — | MA01.A |
| Triggered nurture and branching | ● | ● | ● | — | — | — | — | — | P07, MA01.B |
| Lead qualification and CRM handoff | ● | ◐ | ● | — | ◐ | — | — | — | MA01.C |
| Marketing frequency limits | — | ● | — | — | — | — | — | — | P05.C, MA01.B |
| Message or creative experiments | ● | ● | ● | — | — | — | — | — | P11 |
| Campaign assets and performance | ● | ● | ● | ● | ◐ | ◐ | — | — | MW01.A, P09 |
| Structured work intake and routing | — | — | ◐ | ● | — | ● | ● | ● | MW01.A |
| Reusable workflows or templates | ● | ● | ● | ● | — | ● | ● | ● | MW01.B, P08 |
| Workload, effort and staffing | — | — | — | ● | — | — | ● | ● | MW01.C |
| Creative proofing and approvals | — | — | — | ● | — | ● | ● | — | V02, MR01.C |
| Digital asset management and brand controls | — | — | ◐ | ● | — | ● | ◐ | — | V02, MR01.C |
| Planning, budgets and costs | — | — | ◐ | ● | ● | — | ● | ● | MR01.A |
| Investment scenarios and reallocation | — | — | — | — | ● | — | ◐ | ◐ | MR01.B |
| Portfolio objectives and progress | — | — | ◐ | ◐ | ● | — | — | ● | MW01.A, P09 |
| Performance tied to pipeline or revenue | ● | ◐ | ● | — | ● | — | — | — | P09.A |

The same words can describe different jobs. A Marketo flow acts on a person. A Wrike workflow assigns work to a team. An IntelligenceBank approval controls an artifact. Uptempo reallocates a financial plan. Keep these decisions distinct even when they share an event, owner or deadline.

## Distinctive choices by product

The references in parentheses identify pages in the register below and the matching evidence index. Distinctive means useful for this decision, without assuming exclusivity or equal availability on all plans.

### Adobe Marketo Engage • separate qualification from scheduling

Smart Campaigns separate Smart List filters and triggers, Flow steps such as waits and choices, and Schedule recurrence (mk). Adobe describes cloning, updating scores, passing engagement context to sales and multi-touch reporting (mk2). The community client exposes smart campaign retrieval, request and Smart List lookup as different operations.

**Adopt** three explicit controls for who qualifies, what runs and when it may recur. Preview the reasons a contact would enter. Use P07 versions and MA01 re-entry rules. A second trigger during a wait must produce one explainable disposition. Defer enterprise account orchestration and causal attribution.

### Klaviyo • distinguish the original event from the current person

Flows branch on triggering event details or on recipient conditions. They support reminders for abandoned carts, experiments and cross-channel activity (kl). Dynamic segments refresh as profiles change (kl2). Smart Sending can skip marketing messages within a profile-specific time window (kl3). The client exposes flow actions, message IDs and segment membership. Behavioral segments and commerce performance inform prioritization without implying a CRM lead score.

**Adopt** an appointment equivalent of cart abandonment. Start with an unbooked enquiry, preserve the original service requested and check booking status again after the wait. Apply a shared contact-point frequency limit across campaigns. Show the difference between a frequency skip, a withdrawal and a completed booking. Defer catalog sync and predictive audiences.

### HubSpot Marketing Hub • connect assets, tracking and sales

The product puts audiences, campaigns, forms, nurture and reporting next to CRM data (hs). Campaigns associate assets, tasks, budget currency and tracking URLs (hs2). Scoring separates fit from engagement and provides decay, record testing and distribution previews (hs3). Workflow branches evaluate criteria when a record reaches them (hs4). The client includes forms, email revisions and A/B variations. A campaign budget field is only part of spend control.

**Adopt** a persistent campaign ID from intake through P04 source capture, P03 handoff and P09 outcomes. Show the score facts and sample distribution before activation. A campaign rename must preserve prior outcomes. Defer a general site builder.

### Aprimo • connect the request to governed creative

Aprimo connects digital asset management, content operations and marketing planning (ap). Its work tools combine intake, resource assignment, calendars, staged review, workload reporting and risk flags (ap2). The community SDK distinguishes project role members, annotations, document versions, renditions and download permissions.

**Adopt** one lineage from request to deliverable, proof, approved master and channel derivative. Attach feedback to an immutable version. A replacement render keeps history and reopens review. Integrate with the V02 library. Defer automated enterprise taxonomy and automatic content assessment.

### Uptempo • compare changes before moving money

Uptempo links objectives, activities, allocations, transfers, performance and finance systems. It presents scenarios and investment decisions alongside CRM and channel outcomes (up4). Budget owners can inspect the investment mix by objective and stage (up5). This evidence concerns planning and performance. It does not establish a transaction API, lead scoring or asset storage.

**Adopt** a read-only comparison of current plan and proposed transfer, then an independent approval against current balances. A reserved Runway cost reduces available funds immediately, even while the supplier result is unknown. Show booked outcomes and unknown costs separately. Defer ERP posting, marketing mix modeling and automatic reallocation.

### IntelligenceBank • make the approval specific

Brand portals and guidelines sit alongside asset management (ib). Workflows can require conditional or staged review of briefs, artwork and downloads, with a central approval queue, timestamps, delegation and reminders (ib3). Brand checks and side-by-side proofing help reviewers assess changes (ib4). The public UI package exposes selection callbacks. The product pages supply the evidence for approval behavior.

**Adopt** a queue showing version, purpose, channel, expiry, approver and decision history. Route a regulated claim to an additional reviewer. Test an expired right after approval and before dispatch. A manual policy checklist comes first. Defer automated legal conclusions.

### Wrike • make a request schedulable

Dynamic request forms route work. Blueprints generate recurring tasks and projects. Workload charts, dependencies, time tracking, planned versus actual cost, proofing and guest approvals support delivery (wr). The community SDK separates blueprint launch, task approval, dependencies and time logs. Staffing reallocation is narrower than a financial scenario.

**Adopt** conditional intake and a versioned work template with relative dates, dependencies and effort. A resubmission must return the original project. An already allocated editor should trigger a conflict before a deadline is promised. Defer full Gantt editing and vendor billing.

### Asana • connect goals to the work that advances them

Forms, task rules, shared work, staffing plans, time and budgets support execution (as). Goals link to subgoals, portfolios, projects and tasks, with progress reporting (as2). The client separates portfolio items, goal metrics and allocations. Workforce planning informs capacity scenarios.

**Adopt** a portfolio view over authorized clients. Track deliverables and business results separately. Completing every content task can coexist with zero bookings. A task visible in two permitted views contributes effort once. Defer generalized enterprise goal hierarchies.

## How to interpret the evidence

On 13 December 2026 the [REA workflow](rea.md) used `rea-agents@7.1.0` for two independent checks. The [index](marketing-evidence.json) stores URLs, SHA-256 digests, evidence IDs, text locators and selected function ranges. Provider descriptions can change and plans differ. These observations establish published behavior and client vocabulary. They do not verify paid entitlements, delivery semantics, API parity or migration support. No vendor login, private traffic, customer information or sending was involved.

1. For 19 public pages, retain the response bytes and extract text in document order from headings h1–h4, paragraphs, terms, definitions and list items. Remove scripts, style, SVG, noscript, page headers, navigation, footers and forms. Skip containers with nested paragraphs, list items or h2–h4. Collapse whitespace and escape the text into a local page. Use a disposable local Chromium page with no external loads. Run `rea list-browser-targets`, then `rea inspect-web-page <loopback> <target> --include-accessibility-text --detail complete --json`. Review the returned StaticText nodes against the originals. The IDs are local to each capture. Use the short locators and text digests for comparison. This is a reading of published claims, with no inference about hidden screens.
2. Fetch the seven pinned package archives. Verify the archive digests. Extract only regular JS, CJS, MJS and package.json files with safe paths and no install scripts. Apply [the static JavaScript procedure](rea.md#reproducing-the-analysis) with the recorded source paths. Across 18 selected files there were zero parse failures. Function entries are name, first line and last line. The Marketo, Aprimo and Wrike packages are community projects. IntelligenceBank supplies UI components. A wrapper alone cannot establish server enforcement. No relevant Uptempo SDK was established. Uptempo uses two page captures.


## Source register

| Product | Public pages inspected with REA | Static package selection |
|---|---|---|
| Marketo Engage | [mk](https://experienceleague.adobe.com/en/docs/marketo/using/product-docs/core-marketo-concepts/smart-campaigns/understanding-smart-campaigns) · [mk2](https://business.adobe.com/products/marketo) | [node-marketo-rest 0.12.2](https://www.npmjs.com/package/node-marketo-rest/v/0.12.2) |
| Klaviyo | [kl](https://www.klaviyo.com/features/flows) · [kl2](https://www.klaviyo.com/features/segmentation) · [kl3](https://help.klaviyo.com/hc/en-us/articles/115002779311) | [klaviyo-api 24.0.0](https://www.npmjs.com/package/klaviyo-api/v/24.0.0) |
| HubSpot Marketing Hub | [hs](https://www.hubspot.com/products/marketing) · [hs2](https://knowledge.hubspot.com/campaigns/create-campaigns) · [hs3](https://knowledge.hubspot.com/scoring/build-lead-scores) · [hs4](https://knowledge.hubspot.com/workflows/use-if-then-branches-in-workflows) | [@hubspot/api-client 14.1.3](https://www.npmjs.com/package/@hubspot/api-client/v/14.1.3) |
| Aprimo | [ap](https://www.aprimo.com/) · [ap2](https://www.aprimo.com/platform/productivity-management) | [aprimo-js 4.0.0](https://www.npmjs.com/package/aprimo-js/v/4.0.0) |
| Uptempo | [up4](https://www.uptempo.io/platform/) · [up5](https://www.uptempo.io/marketing-budget-owners/) | Public documentation only |
| IntelligenceBank | [ib](https://intelligencebank.com/) · [ib3](https://intelligencebank.com/features/approvals/) · [ib4](https://intelligencebank.com/platform/brand-compliance-software/) | [@intelligencebank/connectingib 6.0.0](https://www.npmjs.com/package/@intelligencebank/connectingib/v/6.0.0) |
| Wrike | [wr](https://www.wrike.com/features/) | [wrike-sdk 1.0.9](https://www.npmjs.com/package/wrike-sdk/v/1.0.9) |
| Asana | [as](https://asana.com/features) · [as2](https://asana.com/features/goals-reporting/goals) | [asana 3.4.0](https://www.npmjs.com/package/asana/v/3.4.0) |
