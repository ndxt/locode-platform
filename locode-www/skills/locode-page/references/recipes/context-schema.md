# Context Schema Recipe

Use this when generated pages need better editor diagnostics, logic-flow variable
options, cross-file type checking, or when auditing/repairing existing page input contracts.

## Existing-page input audit and repair

For requested page batches, read the real page documents and their bound APIs, then call
`artifact_validate` with the batch. Review `contractAudit` separately from structural `ok`: it
reports missing page inputs, unread declarations and unverified prefill bindings. A clean static
report is not runtime proof. Preserve each page's IDs, component structure, business operations
and working state/props/event flow.

Derive useful create/search inputs and edit/detail keys from the actual form and API. Declare
their descriptions, types and requiredness in native `paramsSchema`; keep defaults in `params`.
Detail keys are required; shared create/edit pages keep keys optional for creation. Never add
page extProps or embed business records. Read `references/page-schema.md` (relative to the skill
root) for the actual
initialization path: host params -> initialization action -> page state -> component props.
Keep the existing named Form/onFinish path. Do not add a second component-owned business store,
direct DOM prefill or a watcher that overwrites user edits when params/options change.

Use the active workspace save or external stage/commit channel and relevant diagnostics. Obtain
independent native readback when requested or needed; publish/run only within the task scope. Verify visible controls and normal request payloads
with both parameterized and ordinary opening, rerenders and asynchronous dictionaries.
Initialization never saves business data. Report fields that cannot be mapped from available
evidence; declaring parameter metadata does not prove prefill.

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
