# Metadata Reference Fields In APIs

Use this for metadata query response shaping, map/append derivation, and Swagger generation.

## Query And Swagger Contract

- Type-1 simple dictionary, `userCode`, and `unitCode` references keep the stored code property and
  expose a read-only label at `reference.displayPropertyName`, normally `${propertyName}Desc`.
- Type-2 JSON and type-3 SQL references default to `${propertyName}Desc` unless normalized metadata
  names another display property.
- Type-1/type-4 JSON object mappings expose their valid configured output keys. Do not additionally
  invent `${propertyName}Desc` for those mappings. A non-JSON type-4 compound catalog exposes the
  runtime-compatible read-only `${propertyName}Desc` property.
- Derived properties are response-only: Swagger marks them `readOnly: true`; request schemas,
  insert-required fields, metadata update data, and page save bodies contain the code only.
- Keep primary-key text exact. Long HTTP fields can be safe JSON numbers or canonical decimal
  strings; do not coerce a returned string to `Number` or infer an integer-only HTTP response
  schema from metadata `long`. Follow [the canonical contract](api-contract-metadata.md) for
  wire representation and typed bounds.

## Explicit Map/Append Translation

When metadata does not already derive the label, `map` and `append` `fieldMap` expressions can call:

```json
{
  "statusDesc": {
    "__type__": "template",
    "value": "=dict(\"orderStatus\", status)"
  },
  "creatorName": {
    "__type__": "template",
    "value": "=dict(\"userCode\", creatorCode)"
  },
  "unitName": {
    "__type__": "template",
    "value": "=dict(\"unitCode\", unitCode)"
  }
}
```

`dict(catalogCode, value)` has two required arguments. It uses the authenticated tenant and request
language from runtime context; do not accept a client `topUnit` to switch tenants. Verify ordinary
catalogs with `mcp__locode_dictionary__list` and `mcp__locode_dictionary__read` before generation.
