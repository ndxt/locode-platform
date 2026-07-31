# Advanced Expression Templates

Read this only when a Gateway API needs nested JSON templates, dynamic object keys, looped
template output, or advanced `OptNodeParamUtil` value kinds.

For simple scalar values, read `value-expressions.md` instead.

## JSONTransformer Value Modes

Inside `template.value`, every nested string is processed by backend `JSONTransformer`:

```json
{
  "__type__": "template",
  "value": {
    "label": "user=${userName}, age=${age}",
    "total": "=price * quantity",
    "nameByPath": "#$.user.name",
    "literal": "@=not expression"
  }
}
```

Result behavior:

- `label` is a string.
- `total` is a number.
- `nameByPath` is the JSONPath result.
- `literal` is the literal string `=not expression`.

If a nested string becomes `null`, object fields are removed and array elements are skipped.
Backend tests confirm an empty string `""` becomes `null`.

## Recursive Objects and Arrays

Objects and arrays are transformed recursively:

```json
{
  "__type__": "template",
  "value": ["${userName}", "=age + 2", "", { "total": "=price * quantity", "city": "${city}" }]
}
```

The empty item is skipped. Use this pattern when a node accepts an object/array config and some
fields are computed.

## Dynamic Keys and Merge Keys

JSONTransformer supports key modifiers:

| Key form  | Behavior                                                                              |
| --------- | ------------------------------------------------------------------------------------- |
| plain key | Keep the key and transform the value                                                  |
| `=expr`   | Evaluate the expression and use the result as the output key                          |
| `@key`    | If value is an object, merge its fields into the current object; otherwise emit `key` |
| `#expr`   | Evaluate expression as a collection and loop each item                                |
| `$expr`   | Also enters collection loop in current backend; prefer `#expr`                        |

Example:

```json
{
  "=fieldName": "${userName}",
  "@merged": {
    "city": "${city}",
    "age": "=age"
  },
  "@literalKey": "@literalValue"
}
```

If `fieldName=displayName`, output contains `displayName`, `city`, `age`, and `literalKey`.

## Loop Templates

Use `#datasetExpression` as an object key to produce an array:

```json
{
  "#orders": {
    "line": "${__row_index + 1}/${__row_count}:${id}:${__.user.name}",
    "amount": "=amount"
  }
}
```

Rules:

- Current row fields should be referenced directly: `${id}`, `=amount`.
- Root data can be referenced with `__.` such as `${__.user.name}`.
- `__row_index` and `__row_count` refer to the current loop.
- If the loop value is `"."`, the current item is returned directly.

Avoid `${.id}` and `${..id}` in generated API JSON. Although the Java translator has internal
support for dot-prefixed lookups, current backend template tests show these forms are not reliable
through `${...}`. If parent-row data is required inside child rows, prepare it upstream or add a
dedicated backend test before using it.

## Nested Loops

Nested loops can read a child list from the current row:

```json
{
  "#orders": {
    "orderId": "${id}",
    "items": {
      "#items": {
        "sku": "${sku}",
        "index": "=__row_index",
        "count": "=__row_count"
      }
    }
  }
}
```

Use this for transforming object arrays returned by previous nodes. Keep the output shape small;
for complex business reshaping, prefer a `script` node.

## `variable-template`

`variable-template` first evaluates `value` as a whole expression, then transforms the returned
object with JSONTransformer:

```json
{
  "__type__": "variable-template",
  "value": "templateObject"
}
```

Use it only when the variable itself stores a template object such as:

```json
{
  "label": "user=${userName}",
  "total": "=price * quantity",
  "nested": { "city": "${city}" }
}
```

For normal node outputs, prefer `variable`.

## `json-string` and `json-string-template`

`json-string` parses a JSON string and returns it without template conversion:

```json
{ "__type__": "json-string", "value": "[{\"key\":\"value\"}]" }
```

`json-string-template` parses a JSON string and then transforms all nested values:

```json
{
  "__type__": "json-string-template",
  "value": "{\"name\":\"${userName}\",\"total\":\"=price * quantity\"}"
}
```

Use `json-string-template` only when a node contract forces a JSON string input. If the config can
accept an object directly, prefer `template.value` as an object for readability.

## `list-as-map`

`list-as-map` converts an array of `{ key, value/template }` items into a map:

```json
{
  "__type__": "list-as-map",
  "value": [
    { "key": "fieldA", "template": "name=${userName}" },
    { "key": "fieldB", "value": { "__type__": "variable", "value": "age + 1" } },
    { "key": "fieldC", "template": "=age", "value": "ignored" }
  ]
}
```

Rules:

- `template` has priority over `value`.
- `template` is processed by JSONTransformer.
- `value` is recursively processed by `OptNodeParamUtil`.
- Empty or missing `key` items are ignored.

The bundled validator treats `list-as-map` as a valid non-empty map source for map-like configs.

## Use In Gateway APIs

Prefer simple typed values unless the node truly needs a composed object:

- SQL query params: use raw constants or scalar `template` values; do not use `variable`.
- SQL run params: direct request/body fields use `variable`; computed params may use `template`.
- Report data, Excel data, file data: use `variable` for whole upstream node outputs.
- Complex request bodies for HTTP or external calls: use object `template` or `json-string-template`
  depending on the target node contract.
