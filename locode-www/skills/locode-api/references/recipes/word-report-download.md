# Word Report Download Recipe

Use this when a Gateway API should download a Word formatted document, such as a certificate
application form or printable approval form.

## Default Pattern

The backend `report` node uses a `.docx` Freemarker template and a data object to generate a file.
Return that file through the final `end` node.

Flow:

```text
start -> sql-query/detail nodes -> native data shaping if needed -> report -> end(file)
```

Required node config:

- `report.data`: object data for the template, usually
  `{ "__type__": "variable", "value": "report_data" }` for a native shaped object.
- `report.templateFile`: uploaded Word template reference. Use one of:
  - `{ "__type__": "fileId", "value": "<fileId>" }`
  - `{ "__type__": "filePath", "value": "<applicationId>:blank-cert/templates/空白证书申领表.docx" }`
  - `{ "__type__": "variable", "value": "node_template" }`
- `report.fileName`: raw or template string without `.docx`, for example
  `空白证书申领表_${__request_params.applyId}`.
- `report.toPdf`: `false` unless the user explicitly asks for PDF.
- `end.resultType`: `file`.
- `end.returnData`: `{ "__type__": "variable", "value": "node_report" }`.

Required edges:

```json
[
  {
    "source": "node_query",
    "sourceHandle": "rows",
    "target": "node_report",
    "targetHandle": "data"
  },
  {
    "source": "node_report",
    "sourceHandle": "file",
    "target": "node_end",
    "targetHandle": "result"
  }
]
```

The edge example connects an object-producing `sql-query` directly to
`node_report.data`. When using `sql-query`, set `firstRowAsObject: true` for single-record report
headers and bind `report.data` to that actual node ID. For assembled text, detail arrays, totals or
mixed main/detail data, use native SQL or `map` / `define-data` / `assignment` and its real ports.
Use supported Script when native assembly is unsuitable; verify its actual runtime contract.

## Template Data

Freemarker placeholders in the Word template must match camelCase backend fields. SQL query result
columns are consumed as camelCase after the backend conversion, so `APPLY_ORGANIZATION` becomes
`applyOrganization` and `BLANK_CERT_TYPE` becomes `blankCertType`.

For main/detail forms, assemble a single object through native data shaping:

```json
{
  "applyOrganization": "江苏省商务厅",
  "contactPersonnel": "张凯",
  "details": [{ "blankCertTypeName": "外资批准证", "applyNum": 2 }],
  "detailText": "外资批准证 2 份"
}
```

The `report` node receives that object through `report.data`.

## Backend Behavior

- `templateFile` is resolved by `OptNodeParamUtil.getFileParam`. It may be a file id, application
  file path, or variable that resolves to a file dataset.
- `fileName` is suffixed by the backend: `.docx` when `toPdf=false`, `.pdf` when `toPdf=true`.
- The generated file is stored in the report node dataset, so `end.returnData` must reference the
  report node id.

## Anti-Patterns

- Do not generate Word files in front-end JavaScript when a Gateway API download is requested.
- Do not return a `report` node with `end.resultType: "data"` or `raw`; use `file`.
- Do not write `end.returnData.value` as `node_report.file`; use `node_report`.
- Do not include `.doc`, `.docx`, or `.pdf` in `report.fileName`; the backend appends it.
- Do not leave `report.templateFile` blank or use a template path that has not been uploaded to the
  application file library.
