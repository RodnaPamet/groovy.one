# P01.C • Workspace navigation

## Using two clients

With the sample portfolio enabled, open Forma Studio and choose **Contacts**. Bookmark `/?workspace=studio&view=contacts`. In another tab, open Harbor Dental. The browser title shows the client, agency and page. Confirm the client in [Quick find](../screens/navigation-desktop.png), the contact editor, team and support sheets, job retries and [provider setup](../screens/navigation-phone.png).

Selecting a client opens its overview. Back, Forward and reload restore an authorized page after a fresh session and CRM read. Browser history can retain workspace IDs and titles. Use separate browser profiles on shared computers.

## State and access

| State | Scope and lifetime |
|---|---|
| Workspace and page | Each tab has its own URL. An ambiguous or unavailable workspace shows the access screen. Unknown, repeated or unauthorized views resolve to the overview. The server verifies grants on each protected operation. |
| CRM snapshot | In memory for one account and workspace. The browser checks the workspace ID, agency ID and role before rendering a response. Switching clients invalidates pending reads and writes and remounts the client UI. |
| Searches, filters, open sheets and unsaved drafts | In memory. Save edits before switching clients. A history traversal or reload discards these values. |
| Sidebar | The Inflect shell stores a collapse flag per user ID and workspace ID. It ignores the old shared flag. |
| Theme and account changes | Theme remains a device preference. A random storage event value triggers a fresh session check in other tabs when the account changes. |

Aborting a request stops the browser from applying the result. A write may already have committed. Reopen the original workspace and check the record or job before retrying. The prototype has no offline CRM cache, upload store or download links. Those features need their own tenant isolation checks before rollout.

## Verification and rollback

Run `npm run build` then `npm run test:e2e` with Chromium and a disposable test directory. The [navigation tests](../../tests/e2e/navigation.spec.ts) delay a real response after decoding, navigate Back while it is pending and release it after the first client returns. They also check a mismatched client response, ambiguous links, phone drafts and the other tab's filter. The [permissions test](../../tests/e2e/permissions.spec.ts) checks that a viewer entering a Team link issues no team request and that revocation takes effect on the next protected operation.

No migration or key change is needed. Roll back the web build and reopen the workspace without the optional `view` parameter. Older versions ignore the scoped sidebar keys.
