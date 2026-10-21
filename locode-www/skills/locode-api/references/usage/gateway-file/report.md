# 报表 — Usage

## Download Usage

Use `report` for Word/formatted-document downloads. The node generates a file dataset, and the final
`end` node must return that dataset as a file:

```json
{
  "kind": "end",
  "config": {
    "resultType": "file",
    "returnData": { "__type__": "variable", "value": "node_report" }
  }
}
```

Required report config:

- `data`: object data for the Freemarker template. Use native SQL or `map` for source data and
  `define-data` to assemble a new main record, detail rows, totals and display text. Use
  `assignment` only to change another already existing dataset or its fields, never to initialize
  its own node dataset. Bind the actual result dataset ID. Report native capability gaps first;
  Script requires an explicit developer request.
- `templateFile`: uploaded `.docx` template reference. Supported value kinds are `fileId`,
  `filePath`, and `variable`. Use the actual file id or resource path returned by the upload/readback; never invent a template reference.
- `fileName`: output name without `.doc`, `.docx`, or `.pdf`; backend appends `.docx` when
  `toPdf=false` and `.pdf` when `toPdf=true`.
- `toPdf`: keep `false` unless the user explicitly requested PDF.

When `report` is connected to `end`, use `sourceHandle: "file"` and `targetHandle: "result"`.
`end.returnData.value` is the report node id, not `node_report.file`.

## Anti-Patterns

- Leaving `templateFile` blank.
- Binding array rows directly to `data` when the Word template expects one main object.
- Including a file extension in `fileName`.
- Returning the report node through `resultType: "data"` or front-end JavaScript download code.
