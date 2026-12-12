# Inflect UI in Groovy.one

Groovy.one uses the complete private `@inflect/ui` workspace from [Inflect Compliance 3.514.0](https://github.com/RodnaPamet/inflect-compliance/tree/beaa06b9b3ed97319fdea1e137ef02837e1a4f92). The owner authorized copying the UI. [LICENSE](LICENSE), [LICENSING.md](LICENSING.md) and [NOTICE](NOTICE) are unchanged upstream records. They describe the donor and its dependencies. The package remains private and declares BUSL-1.1.

## What is here

The [inventory](ui.lock.json) records the source revision, file paths and SHA-256 digests. A different source path appears under `upstream`. Where an adaptation changes bytes, `upstreamSha256` preserves the digest of the original and `adaptation` explains the edit. The `omitted` object records each excluded host file. Counts refer to files, including hooks, types and re-export modules. They do not measure screen completion.

| Upstream area | Included | Omitted | Boundary |
|---|---:|---:|---|
| `packages/ui` | 232 | 0 | All files unchanged, including 226 TS/TSX files, documentation, package metadata, compiler settings and the token contract |
| `src/components/ui` | 175 | 26 | Tables and cards, form controls, mobile overlays, date pickers, filters, charts, upload UI, rich text, trees and dashboard widgets |
| `src/components/layout` | 17 | 15 | App frame, mobile drawer, page and entity layouts, menus, breadcrumb and navigation primitives |
| `src/lib/hooks` | 8 | 7 | Shortcut and keyboard handling, URL filters, hydration, form validation, navigation guards |
| Additional integration files | 17 | — | Two filter components, five presentation helpers, TanStack declaration, preference keys, CSS and configuration, English labels and upstream legal records |

Of the 200 host TS/TSX files, 182 preserve the original bytes and 18 have small adaptations. The 48 host omissions include three host tests. The host inventory covers TS/TSX in the three directories listed above. The broader Inflect application has its own API, navigation and business rules.

### How to use the components

- Import package symbols by subpath, for example `@inflect/ui/components/ui/button`. The workspace root intentionally exports no symbols. Place app-specific components outside `packages/ui`.
- Mount `NextIntlClientProvider`, `KeyboardShortcutProvider` and `TooltipProvider`. [English strings](../../src/messages/en.json) include the 267 labels used by this port, including dynamic calendar presets, file types and record navigation. Add CRM feature copy separately. The date range presets use UTC boundaries. Pass the user’s timezone and locale into any reporting layer that interprets dates.
- Compose [AppShellFrame](../../src/components/layout/AppShellFrame.tsx) with CRM-defined `sidebar`, `topChrome` and `mobileNav` slots. [MobileNavDrawer](../../src/components/layout/MobileNavDrawer.tsx) owns the phone sheet and focus return. Use [ListPageShell](../../src/components/layout/ListPageShell.tsx) and [DataTable](../../src/components/ui/table/data-table.tsx) for long lists. Choose stable row IDs and test keyboard, touch and phone card actions. Supply explicit workspace-local back links to page headers.
- Use the actual [host palette](../../src/styles/tokens.css) and [global styles](../../src/app/globals.css). Both light and dark palettes define the 47 variables in the package contract. Inter Variable loads locally through Fontsource. The desktop shell constrains document scrolling, so long work areas need a dedicated scroll container.
- Import the relocated [FilterToolbar](../../src/components/ui/filter/FilterToolbar.tsx) and [FilterBar](../../src/components/ui/filter/FilterBar.tsx) directly. Keep contact details out of query strings and browser preferences. Scope view preferences to the active user and workspace. Persist private or shared saved filters behind server permissions.
- Treat rendered controls as presentation. Enforce grants and consent server-side. Sanitize rich HTML before storage and rendering, verify all uploads, and use locale-aware money formatting for CRM reports. The source chart formatter assumes USD unless configured. Use only a single accounting currency per series.

### What remains outside the port

The exact path and reason for each omission are in [ui.lock.json](ui.lock.json). Build CRM navigation, identity switching, session management, notifications, user selection and calendar data against Groovy.one contracts. The host date controls and chart renderers are available independently. Leave the compliance framework builders, evidence gallery, risk charts, traceability graph, brand assets and edition checks upstream. Revisit the dashboard widget picker only after the CRM defines its own widget schema. Keep browser-stored filter presets out until their storage and authorization model is agreed. Test runtime behavior in the CRM at phone and desktop sizes.

## Verification and updates

Run from the Groovy.one root with the locked dependencies installed.

```sh
node scripts/check-inflect-ui.mjs
npm run typecheck:ui
npm run typecheck
npm run build
npm run test:e2e
```

The first command works offline with Node. It checks all 449 recorded local files and rejects added package files. Build caches and installed dependencies are ignored. It permits independent CRM files outside the package. Changes to the lock itself require review.

For an upstream comparison, set `INFLECT_CHECKOUT` to a separate clean checkout at the pinned revision and run the following command.

```sh
node scripts/check-inflect-ui.mjs --upstream "$INFLECT_CHECKOUT"
```

The optional comparison also verifies the upstream revision, source hashes and host inventory. It reads the checkout without copying, executing or publishing upstream code.

1. For a proposed upgrade, compare the pinned revision with a reviewed upstream commit in the separate checkout. Record changed and removed paths and classify new ones. The comparison command reports drift until the updated inventory and source agree.
2. Mirror the new neutral workspace exactly. Reapply only the documented host adaptations after reviewing each source diff. Preserve local fonts, CRM record nouns and preference namespacing. Recheck third-party notices, the 47-variable contract, message keys, peer versions, ESM test transforms and the TanStack metadata augmentation.
3. Edit the revision and inventory in the same change. Record the lowercase hex SHA-256 of each file’s raw bytes, using `sha256sum` or Node’s crypto library. For adapted files record both source and local hashes. Review the reasons for any new omissions. Avoid automatically accepting unreviewed digest changes.
4. Run both verification commands and the application checks. Compare rendered screens in both themes at phone and desktop widths. Confirm focus restoration, safe-area padding, menu labels, loading states, long text and failed submissions.
5. Roll back by restoring the last reviewed package, host files, inventory and dependency lock together. This update should require no changes to CRM storage or customer data.
