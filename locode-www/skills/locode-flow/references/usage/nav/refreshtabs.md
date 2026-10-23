# Refresh open application tab data

Use `refreshTabs` after a successful business save. Read
[workspace tabs](skill://locode-page/references/workspace-tabs.md) for target selection and receiver
setup. This action schedules the receiver's explicit lifecycle.onRefresh; it does not reload a page.

`target` defaults to `opener`, or is `{ "key": "actual-business-tab-key" }` or
`{ "pageId": "resolved-real-page-id" }`. Expressions are resolved before matching. An opener is
an exact instance, key selects matching instances, and pageId explicitly selects all open instances
of that page. The target must already be open and declare a refresh handler. Hidden/dirty targets
wait until active/clean and repeated notifications coalesce. Missing or unsupported targets are
reported without opening a page. Query failures belong to the receiver, not the sender's saved write.

Keep callGateway validation/save failure branches intact; do not notify before the save succeeds.
Do not replace Model emit/callModuleMethod parent communication with a global event bus. With no
workspace adapter the action is a no-op. Ordinary old navigate calls remain current-page navigation.
