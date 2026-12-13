# Reverse Engineer Anything • SDK findings

The analysis uses [morluto/rea](https://github.com/morluto/rea/tree/4acbc17e9058441e635265adefe10b968f2d8fe8) for Reverse Engineer Anything. It follows [the JavaScript analysis workflow](https://github.com/morluto/rea/blob/4acbc17e9058441e635265adefe10b968f2d8fe8/.agents/skills/reverse-engineer-anything/SKILL.md) with the actual [rea-agents 7.1.0 CLI](https://www.npmjs.com/package/rea-agents/v/7.1.0) on two public distribution packages. The source repositories were inspected directly.

For the separate MAP, MRM and MWM investigation, see the [eight-product comparison](marketing-research.md) and [marketing evidence](marketing-evidence.json).

## What was measured

| Published client | Parsed selection | Coverage |
|---|---|---|
| [GoHighLevel API client 3.1.1](https://www.npmjs.com/package/@gohighlevel/api-client/v/3.1.1) | Locations, snapshots, contacts, opportunities, conversations, calendars, workflows, associations | 8 JavaScript files, 23,646 AST nodes, 0 parse failures, 201 other inventoried files outside scope |
| [Pipedrive 37.0.0](https://www.npmjs.com/package/pipedrive/v/37.0.0) | v2 persons, pipelines, activities and deals | 4 JavaScript files, 17,492 AST nodes, 0 parse failures, 3,957 other inventoried files outside scope |

REA returned derived static evidence. I extracted function names and line ranges from its semantic graphs, verified file hashes against the unpacked SDKs and inspected representative method parameters. [Evidence index](rea-evidence.json) contains both evidence IDs, archive hashes, coverage, limitations and the named function arrays in the order name, first line, last line. The index is a compact projection. It excludes the full graphs. Generated wrappers can repeat one logical operation. No vendor application was logged into or exercised, no customer traffic was collected and no SDK target was executed. These observations establish client capabilities only. Server behavior, entitlements and live export coverage require a sanctioned sandbox check.

## Findings that change the build

| Observed in the distributed JavaScript | Roadmap consequence | Discriminating test |
|---|---|---|
| HighLevel snapshots.js lines 17–36 and 66–109 expose a company-scoped list and status queries including a particular location. locations.js 361–380 covers local field definitions. | P08 needs a deployment journal per target. Keep a portable definition and a separate local binding. A successful fleet request alone cannot prove every client switched. | Deploy to two clients. Interrupt one, refresh the screen and recover just the pending target. |
| HighLevel contacts.js 42–61 checks location, number and email. upsertContact at 532–552 is a separate write. associations.js 17–61 deals in relationships. | P02 should preview identities and edges before writing. A lookup is insufficient as a lock. | Resolve split email and phone matches in review. Revalidate record versions at commit. |
| HighLevel opportunities.js 41–60 accepts location_id, pipeline_stage_id, status and startAfterId, whereas getPipelines at 90–109 uses locationId. Status has its own update at 187–207. | P03 and P10 need explicit per-operation field maps. Keep outcome separate from position, and give each resource its own cursor codec. | Import closed and open deals in the same stage. Resume after an interrupted page and reconcile both axes. |
| HighLevel calendars.js 337–356 lists slots for a calendar with time range, timezone and users. createAppointment at 165–185 is distinct. conversations.js 188–207, 357–377 and 457–476 separate unsubscribe status, sending and cancellation. | P05–P06 cannot treat availability or consent previews as permanent authorization. Reevaluate at commit and at dispatch. | Attempt a booking after the last slot is claimed. Withdraw consent while a reminder waits. |
| HighLevel workflows.js 17–36 reads workflows for a location. contacts.js 704–724 enrolls by contact and workflow IDs. These methods do not establish full graph portability. | P07 and P10 should inventory, map and rebuild unsupported steps with human sign-off. Avoid promising a one-click workflow clone. | Compare expected branches and wait times against three approved traces with outbound disabled. |
| Pipedrive v2 activities-api.js 129–197 accepts owner, deal, lead, person, organization, done and time filters. deals-api.js 311–382 and 579–656 distinguish archived and ordinary queries and expose cursors. | P03 needs a first-class activity linked to several entities. P10 should reconcile archives explicitly in future Pipedrive imports. | A completed task leaves the due queue but remains on both timelines. Confirm archived records have an explicit disposition. |

## Reproducing the analysis

Use a clean scratch directory, Node 24 and the pinned npm packages. Fetch the two named archives with npm pack and scripts disabled. Verify SHA-256 against the index before unpacking each into its own directory. Install the CLI locally with scripts disabled. For each artifact, pass the extracted package directory and repeat the source-path flag once per key in its named_functions map. The original source order was locations, snapshots, contacts, opportunities, conversations, calendars, workflows and associations for HighLevel, then persons, pipelines, activities and deals for Pipedrive.

```sh
npm install --ignore-scripts --no-audit --no-fund --save-exact rea-agents@7.1.0
npm pack --ignore-scripts @gohighlevel/api-client@3.1.1
npm pack --ignore-scripts pipedrive@37.0.0
```

Run the following Bash commands in the same scratch directory.

```bash
set -eu
sha256sum -c - <<EOF
86abed68eea9db7cc48fb12814e903ab5ad97cfc2abc018f72a9fe22b011d8e6  gohighlevel-api-client-3.1.1.tgz
e0bac68e3d21981ee33b217ffdaf99ec3530d1e1ae36ff18323cbde2aeb46d1e  pipedrive-37.0.0.tgz
EOF
for n in gohighlevel-api-client-3.1.1.tgz pipedrive-37.0.0.tgz; do mkdir "$n.dir"; tar -xzf "$n" -C "$n.dir"; done
h=$PWD/gohighlevel-api-client-3.1.1.tgz.dir/package
p=$PWD/pipedrive-37.0.0.tgz.dir/package
args=()
for f in locations snapshots contacts opportunities conversations calendars workflows associations; do args+=(--source-path "dist/lib/code/$f/$f.js"); done
node_modules/.bin/rea analyze-javascript-application "$h" "${args[@]}" --detail complete --json > ghl.json
args=()
for f in persons pipelines activities deals; do args+=(--source-path "dist/versions/v2/api/$f-api.js"); done
node_modules/.bin/rea analyze-javascript-application "$p" "${args[@]}" --detail complete --json > pd.json
```

Read normalized_result.semantic_graph.nodes, filter kind=function and compare the selected paths, names and line spans. Local paths and evidence identifiers may vary between runs. Keep incomplete coverage explicit. Never infer absence of a feature from this sample.
