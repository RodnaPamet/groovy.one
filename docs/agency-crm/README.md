# groovy.one planning guide

Start with the [roadmap](ROADMAP.md) and [implementation backlog](backlog.csv). Each of the 23 phases has three build assignments and one hardening assignment. The backlog includes a separate agent prompt, acceptance criteria and recovery steps for each of the 92 assignments. Phase IDs stay stable across releases. Read the dependency column before selecting work.

| Decision | Reference |
|---|---|
| What should an agency operator, sales rep and client see? | [Architecture and pilot fixtures](architecture.md), [HighLevel](highlevel.md), [HubSpot, Pipedrive and Twenty](peers.md) |
| How should an agency plan, fund and automate a campaign? | [Eight-product capability matrix](marketing-research.md), [REA source index](marketing-evidence.json), [campaign design and pilot](marketing-design.md) |
| What can we reuse and what remains? | [UI01 port checklist](ui-port.md), [source inventory](../inflect/), [Inflect](inflect.md), [Islestone](islestone.md) |
| What prevents cross-client access and data loss? | [Data protection and recovery](data-protection.md), [mobile and test coverage](mobile-quality.md) |
| How can a client request and approve a video? | [Studio flow](video.md), [Higgsfield](higgsfield.md), [Scenario](scenario.md), [Runway Gen-4.5](runway.md), [offline tests](../../tools/contract-lab/README.md) |
| What do public SDKs actually expose? | [Reverse Engineer Anything analysis](rea.md), [evidence index](rea-evidence.json) |

**Marketing sequence.** After P04, build MW01 work planning. MR01 joins that work with V02 creative review and funding. MA01 uses those controls with P07 workflows. P08 packages inactive definitions and P09 measures outcomes. P11 extends this pilot to frozen bulk audiences, controlled experiments and reviews.

**Current boundary.** Plans describe target behavior. The first prototype uses English fixtures. Full component coverage, dual-language checks and production readiness require the corresponding phase evidence. The offline lab exercises selected contracts against test doubles. Its passing tests do not establish live API account access, authorization to spend or successful generation.
