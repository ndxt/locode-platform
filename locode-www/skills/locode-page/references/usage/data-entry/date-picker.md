# DatePicker — Usage

## Date Values

- Use `utils.dayjs()` for default or echoed DatePicker values in expressions.
- Do not generate bare `dayjs()`; the page runtime exposes date helpers under `utils`.
- Before submitting DatePicker values to Gateway APIs, format them to the SQL/API contract string.
  Raw Dayjs values serialize to ISO timestamps such as `2026-06-18T07:21:47.586Z`, which do not
  match SQL such as `TO_DATE(:date, 'YYYY-MM-DD')`.

Gateway action `data` binding (format must follow the selected API contract):

```json
{
  "data": "{{ (function() { var values = Object.assign({}, params.values || {}); var d = values.receiveDate; values.receiveDate = d && typeof d.format === 'function' ? d.format('YYYY-MM-DD') : (d ? String(d).slice(0, 10) : d); return values; })() }}"
}
```
