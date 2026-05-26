# Context Schema Recipe

Use this when generated pages need better editor diagnostics, logic-flow variable
options, or cross-file type checking.

## Params

`params` stores runtime defaults. `paramsSchema` stores types and descriptions.

```json
{
  "params": {
    "id": ""
  },
  "paramsSchema": {
    "id": { "kind": "string", "description": "记录ID" }
  }
}
```

## State fields

Keep `type` and `default` for runtime defaults. Add `schema` when the field has
important nested structure.

```json
{
  "detail": {
    "type": "object",
    "default": {},
    "schema": {
      "kind": "object",
      "properties": {
        "id": { "kind": "string" },
        "name": { "kind": "string" }
      },
      "allowUnknownChildren": true
    }
  }
}
```

## Method params and return

Use `paramSchema` for non-trivial method inputs such as table rows or form values.

```json
{
  "handleEditRow": {
    "params": ["record"],
    "paramSchema": {
      "record": {
        "kind": "object",
        "description": "Table row record",
        "allowUnknownChildren": true
      }
    },
    "returnSchema": { "kind": "void" },
    "body": []
  }
}
```

## Rules

- Do not put `{ "type": "string" }` objects inside `params` to describe a parameter.
- Use `paramsSchema` for page input types.
- Use `method.paramSchema` when the method is called from Table render or Form events.
- Let Gateway schema inference describe `callGateway.onSuccess.response` when the API document exists.
