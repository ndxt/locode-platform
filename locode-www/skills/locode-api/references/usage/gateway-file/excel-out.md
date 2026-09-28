# Excel 输出 — Usage

## Download Usage

- `excel-out` writes a `FileDataSet`; to download it from a Gateway API, connect
  `excel-out.file -> end.result` and set `end.config.resultType` to `file`.
- For normal business exports use `optType: "blank"` and a plain object `columnFieldMap` whose keys
  are Excel headers and values are upstream camelCase fields.
- Backend output is `.xlsx`; do not force `.xls` in generated file names.
