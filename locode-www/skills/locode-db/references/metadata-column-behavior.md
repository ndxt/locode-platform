# Metadata Column Behavior

Use this reference for behavior configuration on fields that already exist in published/synced
metadata. Structural draft edits remain the job of `db_save_draft_table_columns`.

## Read, Validate, Preview, Confirm

1. Read the target with `db_read_context` and an exact `resourceId` plus one of
   `tableId`/`tableName`/`tableKey`.
2. For dictionary references, call `mcp__locode_dictionary__list`, then
   `mcp__locode_dictionary__read` with the exact `catalogCode`. The server applies the authenticated
   application tenant; do not supply or invent another tenant. If the catalog is missing, use the
   `locode` Skill's `references/dictionary-writes.md` workflow to preview and confirm creation plus
   application association, then read it back before configuring the metadata reference.
3. Call `mcp__locode_db__update_metadata_columns` with one table selector and flat
   `updates[]`. Omit `confirmWrite` for the default preview.
4. Review each column's `before`, merged payload, and field-level `diff`. A `null` after value is an
   intentional clear and must remain visible in the diff.
5. After the user accepts the preview and the `locode` plus `locode-db` Skills are ready, repeat the
   same call with `confirmWrite: true`.
6. Inspect the returned `after` values. On partial failure, use `completedCount`, `failureTarget`,
   and the recovered `after` rows; do not assume an automatic rollback.

```json
{
  "tableId": "metadata-table-id",
  "updates": [
    { "columnName": "ID", "autoCreateRule": "U", "autoCreateCondition": "N" },
    {
      "columnName": "STATUS",
      "referenceType": "1",
      "referenceData": "orderStatus",
      "fieldLabelName": "订单状态"
    }
  ]
}
```

## Allowlist

Each update requires `columnName` plus one or more of:

- Generation: `autoCreateRule`, `autoCreateCondition`, `autoCreateParam`.
- Reference: `referenceType`, `referenceData`.
- Validation/desensitization: `checkRuleId`, `checkRuleParams`, `sensitiveType`.
- Runtime/display behavior: `lazyFetch`, `mandatory`, `columnComment`, `fieldLabelName`.

Identity and physical structure fields are forbidden. In particular, never attempt to write
`tableId`, another `columnName`, `columnType`, `fieldType`, length, scale, primary-key state, or
column order through this tool.

## Generation Rules

| Rule | Meaning               | Local precondition                                |
| ---- | --------------------- | ------------------------------------------------- |
| `N`  | none                  | clear stale parameter when appropriate            |
| `C`  | constant              | non-empty `autoCreateParam`                       |
| `F`  | expression            | non-empty backend expression in `autoCreateParam` |
| `U`  | UUID                  | string field, length at least 32                  |
| `S`  | database sequence     | non-empty sequence name in `autoCreateParam`      |
| `A`  | database-generated ID | real physical auto-increment primary-key column   |
| `O`  | child-row order       | ordering field in a composite primary key         |
| `W`  | Snowflake ID          | backend-defined destination validation            |

`autoCreateCondition: "N"` means generate when empty; `"A"` means always generate.

## Reference Rules

| `referenceType` | Meaning                                            | `referenceData`                                |
| --------------- | -------------------------------------------------- | ---------------------------------------------- |
| `0`             | none                                               | clear it                                       |
| `1`             | dictionary/system catalog or explicit JSON mapping | catalog code, `userCode`, `unitCode`, or JSON  |
| `2`             | JSON value mapping                                 | strict JSON object keyed by stored value codes |
| `3`             | SQL mapping                                        | SQL text                                       |
| `4`             | compound dictionary                                | compound catalog/config                        |

For simple type-1 dictionary, `userCode`, and `unitCode`, metadata list/detail responses retain the
stored code and add read-only `${propertyName}Desc`. Page forms and searches submit the code;
tables and details display `reference.displayPropertyName`, normally the `Desc` property. Type-1
and type-4 JSON mappings do not assume one `Desc` field; honor explicit output properties instead.
A non-JSON type-4 compound catalog retains `kind: "compound-dictionary"` but also derives
`${propertyName}Desc`; do not infer an ordinary `DictionaryPicker` from it.

Type-2 keys are stored value codes, including numeric strings, decimal strings and punctuation
such as `"0"`, `"0.25"` and `"A-B"`; preserve them exactly. They are not derived property names or
dictionary catalog codes. Type-2 derives only `${propertyName}Desc` and checks that output for
physical-field collisions. Its `referenceData` must be a strict JSON object, not an array, null
or malformed JSON. Type-1/type-4 JSON mappings instead use explicit derived property names as
keys and accessible dictionary catalog codes as values; their existing constraints still apply.

Dictionary validation must be tenant-aware. `userCode` and `unitCode` are platform system catalogs;
ordinary catalog codes must be readable through the authenticated dictionary detail endpoint.
