# Metadata Reference Fields

Read this when DB metadata exposes reference behavior or a field means a dictionary, platform
person or organization. The response label is presentation data; the stored/request value remains
the code. Platform identities use `UserPicker` / `UnitPicker`, not free-text person inputs or
locally maintained user/organization option tables.

## Normalized Contract

`reference.kind` is one of `none`, `dictionary`, `user`, `unit`, `json`, `sql`, or
`compound-dictionary`.

| Kind                  | Form/search control                                  | Stored value          | Default display property                  |
| --------------------- | ---------------------------------------------------- | --------------------- | ----------------------------------------- |
| `dictionary`          | `DictionaryPicker`                                   | dictionary `dataCode` | `${propertyName}Desc`                     |
| `user`                | `UserPicker`                                         | `userCode`            | `${propertyName}Desc`                     |
| `unit`                | `UnitPicker`                                         | `unitCode`            | `${propertyName}Desc`                     |
| `json`                | explicit/custom `Select` only when options are known | configured code       | explicit mapping outputs                  |
| `sql`                 | explicit/custom control                              | configured code       | `${propertyName}Desc` unless overridden   |
| `compound-dictionary` | explicit/custom multi-value control                  | configured value      | mapping outputs, or `*Desc` for a catalog |

Always prefer `reference.displayPropertyName` over the default. Type-1/type-4 JSON mappings do not
invent one `Desc` property. A non-JSON type-4 catalog can expose `${propertyName}Desc`, while its
kind remains `compound-dictionary`; therefore it still requires an explicit/custom page control
instead of automatic `DictionaryPicker` inference.

## Four Picker Contracts

- `DictionaryPicker` requires `props.catalogCode` and stores `dataCode`/`dataCode[]`.
- `UserPicker` stores `userCode`/`userCode[]`.
- `UnitPicker` stores `unitCode`/`unitCode[]`.
- `UnitUserPicker` is only for an explicitly requested organization-person picker. `unitCode` is
  optional; the selected value remains `userCode`/`userCode[]`.

All four accept `keyword`, `pageNo`, and `pageSize`. `unitCode`, `includeSubUnits`, `formula`,
`formulaCode`, and `calcParams` belong only to `UserPicker`, `UnitPicker`, and `UnitUserPicker`;
they are not `DictionaryPicker` props. `topUnit` is legacy/cache compatibility, not a tenant
selector; the authenticated server context owns tenant isolation. Use `formula`, not
`permissionExpression`.

## Page Binding Rules

For a field `status` with `displayPropertyName: "statusDesc"`:

```json
{
  "component": "Form.Item",
  "props": { "name": "status", "label": "状态" },
  "children": [
    {
      "component": "DictionaryPicker",
      "props": { "catalogCode": "orderStatus", "allowClear": true }
    }
  ]
}
```

Forms and search filters submit `status`. A list column uses
`{ "dataIndex": "statusDesc", "key": "status" }`; `handleTableChange` maps
`sorter.columnKey || sorter.field` so backend sorting still receives `status`. Details read
`state.detail.statusDesc`. Save/update bodies never submit the read-only `statusDesc` property.
