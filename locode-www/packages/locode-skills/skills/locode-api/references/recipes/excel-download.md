# Excel Download Recipe

Use this when a Gateway API should download an Excel file from query results or prepared data.

## Default Pattern

Prefer `excel-out` for business exports because it supports user-facing Chinese headers and field
mapping.

Flow:

```text
start -> sql-query -> excel-out -> end(file)
```

Required node config:

- `sql-query`: query all rows to export; do not enable paging for the export API.
- `excel-out.data`: `{ "__type__": "variable", "value": "node_query" }`.
- `excel-out.optType`: `blank`.
- `excel-out.fileName`: raw string or template string such as `空白证入库查询_${__request_params.exportDate}`.
- `excel-out.columnFieldMap`: plain object where keys are Excel headers and values are camelCase
  fields from the upstream dataset, for example `{ "入库时间": "gmtCreate", "证件类型": "blankCertTypeName" }`.
- `end.resultType`: `file`.
- `end.returnData`: `{ "__type__": "variable", "value": "node_excel" }`.

Required edges:

```json
[
  {
    "source": "node_start",
    "sourceHandle": "request",
    "target": "node_query",
    "targetHandle": "params"
  },
  {
    "source": "node_query",
    "sourceHandle": "rows",
    "target": "node_excel",
    "targetHandle": "data"
  },
  { "source": "node_excel", "sourceHandle": "file", "target": "node_end", "targetHandle": "result" }
]
```

Backend output is `.xlsx`. Do not force `.xls` in generated file names.

## Large SQL Export

For very large exports where user-facing headers are not required, `sql-query` can write the query
result directly to an offline file:

- `sql-query.offlineFile: true`
- `sql-query.offlineFileFormat: "excel"`
- `end.resultType: "file"`
- `end.returnData` references the `sql-query` node id.

This mode streams the SQL result to a temporary `.xlsx` file and uses converted field names as
headers. Do not combine it with paging.

## Anti-Patterns

- Do not return Excel data with `end.resultType: "data"` or `raw`; use `file`.
- Do not write `end.returnData.value` as `node_excel.file`; use the node id `node_excel`.
- Do not create front-end data-uri Excel downloads when a Gateway download API is requested.
- Do not use `columnFieldMap` snake_case values after `sql-query`; downstream fields are camelCase.
