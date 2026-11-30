# Gateway Value Expressions

Use this before writing any Gateway node config value that accepts typed values such as
`constant`, `template`, `variable`, `fileId`, `filePath`, or `leftValue`.

This reference is the minimum layer. For nested JSON templates, loop templates, dynamic keys,
`variable-template`, `json-string-template`, or `list-as-map`, read `expression-templates.md`.
For function details, read `recipes/expression-functions.md`; read
`expression-function-catalog.md` only for full function coverage.

## Value Kinds

| Kind         | JSON shape                                        | Backend behavior                                                               | Use for                                              |
| ------------ | ------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------- |
| raw constant | `"abc"`, `20`, `true`, `{...}`                    | Literal value; objects/arrays are recursively inspected for typed child values | Fixed config                                         |
| `template`   | `{ "__type__": "template", "value": ... }`        | Runs backend `JSONTransformer`                                                 | Computed scalar, string interpolation, JSON template |
| `variable`   | `{ "__type__": "variable", "value": "expr" }`     | Evaluates the whole expression and returns the original value/type             | Object, array, number, boolean, node output          |
| `fileId`     | `{ "__type__": "fileId", "value": "..." }`        | File id template resolved by file-specific backend accessor                    | Uploaded file by id                                  |
| `filePath`   | `{ "__type__": "filePath", "value": "..." }`      | File path template resolved by file-specific backend accessor                  | Uploaded file by library/path                        |
| `leftValue`  | `{ "__type__": "leftValue", "value": "varName" }` | Assignment target, read through `getLeftValue(...)`                            | Assignment/append targets                            |

Typed values use the exact JSON keys `__type__` and `value`, including in `end.config.returnData`.
A key such as `"__type__ "` is not recognized as the discriminator and can leave the wrapper as
literal data. Correct the selected draft explicitly and revalidate; do not silently trim or
normalize stored keys.

Do not write `{ "__type__": "constant" }`; constants are stored directly.
Do not write `{ "__type__": "function", "value": "currentTimestamp()" }`; the backend returns
that object literally. Evaluate functions with `variable.value` or a `template.value` expression
starting with `=`. SQL timestamp parameters must receive the evaluated date/time value, not JSON.

## Template String Modes

For `template.value` when it is a string, the first character controls the mode:

| Form                         | Result                                                         |
| ---------------------------- | -------------------------------------------------------------- |
| `=expr`                      | Evaluate `expr` and return the original calculated type        |
| `${expr}` inside normal text | Substitute into a string; final result is a string             |
| `#jsonPath`                  | Extract JSONPath and return the extracted value/type           |
| `@text`                      | Return literal `text` without expression handling              |
| plain text                   | Return plain text after `${...}` replacement                   |
| empty string                 | Becomes `null`; object fields are removed, array items skipped |

Critical examples from backend tests:

```json
{
  "literalText": { "__type__": "template", "value": "price * quantity" },
  "stringTotal": { "__type__": "template", "value": "${price * quantity}" },
  "numberTotal": { "__type__": "template", "value": "=price * quantity" },
  "users": { "__type__": "template", "value": "=userList" },
  "name": { "__type__": "template", "value": "#$.user.name" }
}
```

With `price=12.5`, `quantity=4`, and `user.name=Alice`:

- `literalText` is the string `price * quantity`.
- `stringTotal` is the string `50.0`.
- `numberTotal` is numeric `50.0`.
- `users` is the original array/list value.
- `name` is `Alice`.

Use `=expr` or `variable` whenever the receiving node needs a real number, boolean, object, or
array. Use `${expr}` only when the receiving node expects text.

## Variable Values

`variable.value` is a complete backend expression, not a string template:

```json
{ "__type__": "variable", "value": "__request_body.userCode" }
{ "__type__": "variable", "value": "node_query" }
{ "__type__": "variable", "value": "price * quantity" }
```

Use `variable` for whole node outputs, request/body objects, arrays, and direct values that must
preserve their type. It is equivalent to `template` with `=expr` at backend level, but some editor
contracts restrict allowed kinds.

Important Gateway restrictions:

- `sql-query.config.queryParams` uses raw constants or `template` only. Do not use `variable`
  there even if backend can evaluate it; the editor mapTable contract exposes `constant|template`.
- `sql-run.config.runParams` direct request/body field bindings should use `variable`, not
  `template`, especially for arrays such as `__request_body.userCodes`.

## Context Roots

Use these backend roots:

- GET/DELETE request params: `__request_params`
- POST/PUT JSON body: `__request_body`
- POST/PUT file payload: `__request_file`
- Authenticated user supplied by the backend: `__session_user`
- Login record, when available: `__session_login`
- Target API metadata on a Gateway HTTP call: `__api_info.applicationId` and `__topUnit` (API tenant)
- Upstream node result: the node id, for example `node_query`

Session fields:

- Current user's display name: `__session_user.userName`
- Current user's code: `__session_user.userCode`
- `__session_login.topUnit` and `__session_login.applicationId` record where the user logged in.
  Use these fields only for login auditing. They may be empty or differ from the target of a later request.

DDE enforces the configured API permissions and data scope for the authenticated caller and the target API.
Do not add a Script or branch comparing login fields with the target tenant, application or user to grant or deny access.
A unit selected by the client is a business input. When acting in that unit is required, use the
backend-verified membership in the target tenant.

In JS `scriptText`, `__session_user` may be a Java `UserInfo` bean. Use a helper that supports
Java getters such as `getUserName()` / `getUserCode()`; do not rely only on
`sessionUser.userName`.

## Expression Syntax

Supported in `variable.value`, `template` `=expr`, and `${expr}`:

- Field paths: `__request_params.userName`, `__request_body.id`, `node_query.objList`
- For a field in an indexed row, use `${node_sql[0].code}` inside a formula.
  For example, a branch can compare `${node_sql[0].code} == 'A1'`.
  The wrapper also determines how a node parameter evaluates the path. With
  `node_sql = [{"code":"A1","name":"Sample"}]`, these two bindings both return `"A1"`:
  - `{ "__type__": "variable", "value": "${node_sql[0].code}" }`
  - `{ "__type__": "template", "value": "=${node_sql[0].code}" }` for a template-only field.
  A bare `variable.value` of `node_sql[0].code` can return the entire dataset because the
  formula lexer stops at the index. Omitting the leading `=` from the template selects text
  interpolation and can yield the serialized row. Use the formula bindings above for a scalar
  query parameter.
- Operators: `+`, `-`, `*`, `/`, `%`
- Comparisons: `>`, `>=`, `<`, `<=`, `==`, `!=`
- Boolean operators: `&&`, `||`, `!`
- Grouping: `( ... )`
- Conditional value: `if(condition, trueValue, falseValue)`
- Common functions: `isempty`, `isnotempty`, `nvl`, `count`, `toNumber`, `toString`, `toDate`

Do not use JavaScript syntax inside backend values:

- No `{{ ... }}` in Gateway API JSON values.
- No `request.query` or `request.body`; use `__request_params` / `__request_body`.
- No legacy `__session.*`; use `__session_user.*` / `__session_login.*`.
- No JavaScript fallback `a || b`; use `if(isempty(a), b, a)` or `nvl(a, b)`.
- No JavaScript ternary `condition ? a : b`; use `if(condition, a, b)`.

## File and Assignment Values

File nodes and report templates may use:

```json
{ "__type__": "fileId", "value": "FILE_ID" }
{ "__type__": "fileId", "value": "${__request_params.templateFileId}" }
{ "__type__": "filePath", "value": "APP1:templates/report.docx" }
{ "__type__": "variable", "value": "node_file" }
```

New static uploads and file selections default to `filePath` with the library-relative path,
for example `{ "__type__": "filePath", "value": "static/templates/report.docx" }`.
Upload through the current project's file library and copy the returned file information's `path`
exactly into `value`; do not append the file name again or convert the result to `fileId`.
The existing `defaultFolderPath` setter option is a subfolder below `static` (`templates` means
`static/templates`); an existing `static` prefix is not repeated. Explicit `fileId`, prefixed paths,
and runtime `variable` references remain distinct supported inputs.

Assignment targets use `leftValue` and must not point at stack/context roots beginning with `__`:

```json
{ "__type__": "leftValue", "value": "node_result" }
```

## Gateway Defaults

- Metadata query filters: prefer `template` unless the node contract needs a raw object/array.
- Metadata or SQL pagination defaults: use `=if(...)`, not `${...}`, so page numbers stay numeric.
- `end.config.returnData`: use `variable` for a whole upstream dataset, such as `node_query`;
  use an object `template` for a custom response shape. See the
  [end usage](usage/gateway-endpoints/end.md) for both forms and the invalid object-expression form.
- String labels or file names: use normal templates such as `订单-${__request_params.orderNo}`.
