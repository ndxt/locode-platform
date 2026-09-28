# 返回结果 — Usage

## File Return

- For generated file downloads set `config.resultType` to `file`.
- `config.returnData` must be a variable reference to the file-producing node id only, for example
  `{ "__type__": "variable", "value": "node_excel" }`.
- Do not write `node_excel.file`; the edge handle carries the file value, while `returnData` points
  at the backend dataset variable name.
