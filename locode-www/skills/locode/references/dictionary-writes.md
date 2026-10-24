# Application Dictionary Writes

Use this reference only when a live Locode application needs a new tenant dictionary or an
incremental change to one of its associated custom dictionaries.

Native administrative ranks/stations are different: the tenant's fixed RT/ST catalogs drive
workflow assignment. Use `locode-flow` and
`skill://locode-flow/references/approval-flow-patterns.md`, discover actual organization data,
and use `mcp__locode_flow__update_organization_dictionary` for an authorized entry change.
Do not create a custom D catalog to imitate those native directories or infer appointments
from dictionary entries.

## Preview, Confirm, Verify

1. Select the exact application and inspect existing catalogs with
   `mcp__locode_dictionary__list`. Read an exact existing catalog before proposing an update.
2. Call `mcp__locode_dictionary__create` or `mcp__locode_dictionary__update` without
   `confirmWrite`. Review the derived tenant, normalized payload, entry diff, and application
   association plan.
3. Satisfy the real session Skill gate before confirmation. An external stdio MCP session must call
   `skill_read` for `locode`; an embedded Agent must load `locode` through its Skill provider.
   Native installation or `skill_list` alone does not satisfy this gate.
4. Confirm only the reviewed operation. Repeat the same call with `confirmWrite: true`; never add
   `topUnit`, `catalogStyle`, `dataStyle`, audit fields, or a different application association.
5. Check `association.associated` or `association.alreadyAssociated` in the create result, then read
   the catalog again. Use the application's dictionary page or association API for the independent
   application-link check before using its code in metadata, APIs, or pages. `dictionary_list`
   proves tenant catalog visibility, not application association.

Create associates the new catalog to the selected application as a writable dictionary resource.
If catalog creation succeeds but association fails, preserve the catalog, report the partial
result, and never delete the created catalog as an automatic rollback. After permissions are
corrected, repeat the exact same create preview and confirmed call. The idempotent retry skips
catalog creation and completes only the missing application association.

## Minimal Calls

Preview a list dictionary, then repeat the identical input with `confirmWrite: true` only after
review and Skill readiness:

```json
{
  "applicationId": "APP_ID",
  "catalogCode": "ORDER_STATUS",
  "catalogName": "Order status",
  "catalogType": "L",
  "entries": [
    { "dataCode": "P", "dataValue": "Pending", "dataOrder": 1 },
    { "dataCode": "D", "dataValue": "Done", "dataOrder": 2 }
  ]
}
```

Preview a tree dictionary with real parent links in the same way:

```json
{
  "applicationId": "APP_ID",
  "catalogCode": "REGION_TREE",
  "catalogName": "Region tree",
  "catalogType": "T",
  "entries": [
    { "dataCode": "ROOT", "dataValue": "All regions", "dataOrder": 1 },
    {
      "dataCode": "EAST",
      "dataValue": "East",
      "parentCode": "ROOT",
      "extraCode": "E",
      "dataOrder": 2
    }
  ]
}
```

Preview an incremental update. Omitted entries remain unchanged; disabling is explicit:

```json
{
  "applicationId": "APP_ID",
  "catalogCode": "ORDER_STATUS",
  "entries": [
    { "dataCode": "P", "dataValue": "Awaiting review" },
    { "dataCode": "D", "dataStatus": "F" }
  ]
}
```

## Incremental Update Contract

- `entries` is an upsert list keyed by `dataCode`. Omitted existing entries stay unchanged.
- Do not use update to delete, clear, or rename entry codes. Use `dataStatus: "F"` when the business
  intent is to stop offering an existing value.
- Existing catalog identity, tenant, and style are immutable. A non-empty catalog does not switch
  between list and tree form through ordinary update.
- Review all tree parents after merging. Every `parentCode` must exist in the final catalog, and
  self-parenting or cycles are invalid.
- A catalog can be shared by applications. Treat the preview as a tenant resource change even
  though the tool is invoked from one application.

## Follow-on Metadata Binding

After confirmed create/update and readback, use `locode-db` for metadata references. Preview
`mcp__locode_db__update_metadata_columns`, confirm only after both `locode` and `locode-db` are
loaded, then re-read DB context before generating dependent APIs or pages. Stored values remain
codes; display labels use the normalized read-only `Desc` property.
