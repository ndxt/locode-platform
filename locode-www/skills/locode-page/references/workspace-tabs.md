# Applications workspace tabs

Use this guide for application tabs, per-record titles, unsaved changes or notifying another open
page to refresh data. Read the actual application workspace summary from `context_get` when
available. Existing applications default to single-page mode; new declarations are optional.

## Application configuration

Configure the application's runtime settings in the existing application settings UI. The native
JSON container is `appSetUp.workspace`; this is not a new backend endpoint or database column.

```json
{
  "mode": "tabs",
  "restoreTabs": true,
  "menuOverrides": {
    "<actual-moduleId>": { "open": "reuse", "refresh": false }
  }
}
```

Missing mode means `single`. Menu open policies are `reuse` (default), `new`, and `current`.
Overrides use actual native module IDs, not page IDs, labels, paths or offline menu `openMode`.
`refresh: true` requests the target's declared data refresh when reusing it. A new instance runs
normal initialization. This setting applies to the desktop application framework. Direct page
entries and native mobile shells retain their existing navigation.

## Navigation and titles

Old `navigate` calls continue in the current tab. For a separate business instance, keep the actual
primary key in `query` and `params` and add navigation metadata:

```json
{
  "type": "navigate",
  "to": {
    "pageId": "<resolved-detail-page-id>",
    "query": { "contractCode": "{{ record.contractCode }}" },
    "params": { "contractCode": "{{ record.contractCode }}" },
    "workspace": {
      "target": "tab",
      "reuse": "match",
      "key": "{{ 'contract:' + record.contractCode }}",
      "title": "{{ '合同 ' + record.contractCode }}"
    }
  }
}
```

Replace illustrative IDs with resolved real IDs before saving. `target` is `current` or `tab`;
`reuse` is `match` or `never`. `refresh: true` requests data refresh on reuse. Workspace metadata
does not enter query, params, API payloads or share URLs. Browser new windows are a separate feature.
Same-page instances with different business parameters are independent. Changing filters, page
number or title does not create another instance. Reuse preserves the existing instance state.

Optional page-root metadata can update the title after loading and declare business dirty state:

```json
{
  "workspace": {
    "title": "{{ '合同 ' + (state.detail?.contractName || params.contractCode) }}",
    "dirty": "{{ state.hasChanges }}"
  }
}
```

Title priority is page expression, navigation title, menu label, page name, page ID. Declare dirty
only for unsaved business edits. Query/filter forms and programmatic loading are not edits. Clear
the dirty baseline only after successful save or explicit discard. Model children contribute their
dirty state to the owning tab. Do not retrofit every existing form or rewrite old pages in bulk.

## Data refresh notifications

A list opts in using an independent lifecycle; call its existing query, preserving filters,
pagination and sorting. Do not use a search/reset method that returns to page one.

```json
{
  "lifecycle": {
    "onMount": [{ "type": "callMethod", "name": "query" }],
    "onRefresh": [{ "type": "callMethod", "name": "query" }]
  }
}
```

After successful save, request refresh with one of these explicit selectors:

```json
{ "type": "refreshTabs", "target": "opener" }
```

```json
{ "type": "refreshTabs", "target": { "key": "contracts:list" } }
```

```json
{ "type": "refreshTabs", "target": { "pageId": "<resolved-list-page-id>" } }
```

Omitted target means the exact opener instance. Key selects matching business keys; pageId selects
all open instances of that page. It never guesses a parent from browser history. A reused tab keeps
its existing opener. Hidden targets coalesce notifications and query once when activated. An active
clean target queries immediately; dirty targets retain a pending notification until clean and active.
The notification waits only for scheduling. A missing or unsupported target does not reopen or
reload it, and target query failure does not turn the sender's successful save into a failed save.
Without a workspace host the action is a no-op. Do not use notifications to call arbitrary methods
in another tab or as an authorization boundary.

Refreshing data does not remount the page or run onLoad/onMount/onShow. The tab menu also provides
explicit page reload, which discards instance state after the unsaved check. Browser back retains
browser-history semantics and can activate another tab; it is not a close-tab command.

Modal/Drawer/Model retain their existing params, emit and callModuleMethod contracts. Embedded
save/cancel stays in the parent dialog. Keep the existing parent refresh path unless cross-tab
notification was requested. Browser refresh restores tab layout, not unsaved form drafts.

## Generator and acceptance

For a new template, optional `workspace: true` adds onRefresh to lists. An object can supply page
`title` and `dirty`; form `workspace.notifyOnSave` emits refreshTabs after a successful save. Omit
the option to preserve the generator's original output. Resolve real IDs and business dirty rules.

Verify in the application framework: two records with independent titles/inputs; filtered list at
page three; successful edit and repeated notifications; one query on returning with filters/page
and scroll retained; close cancellation; Model child protection; unsupported legacy target; browser
reload and separate browser tabs. Single-page test runners do not establish cross-tab acceptance.
