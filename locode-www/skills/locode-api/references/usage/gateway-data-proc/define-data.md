# 定义数据 — Usage

## Business Data Shaping

Use `define-data` to assemble a new data structure from the datasets already available in the
current BizModel. It can select, rename, calculate and combine fields from request context,
session context and prior node results; it is not limited to copying one input object. Prefer it
when creating a save payload, response object or intermediate structure, rather than using
`assignment` to initialize its own node output or adding a `script`.

For a leave request, combine the business fields in `__request_body` with the current user's
fields in `__session_user`:

```json
{
  "id": "save_payload",
  "kind": "define-data",
  "config": {
    "jsonValue": {
      "leaveType": "=__request_body.leaveType",
      "reason": "=__request_body.reason",
      "startDate": "=__request_body.startDate",
      "endDate": "=__request_body.endDate",
      "applicantCode": "=__session_user.userCode",
      "applicantName": "=__session_user.userName",
      "createdTime": "=currentTimestamp()"
    }
  }
}
```

`jsonValue` is a JSONTransformer template. Here its `=expr` strings evaluate to the actual
field values, keeping their types. The resulting dataset is stored under this node's id,
`save_payload`; downstream nodes read it with:

```json
{ "__type__": "variable", "value": "save_payload" }
```

Use the application's actual field names. The built-in current-user root is `__session_user`,
not `__session_data`; the latter is available only if the application explicitly supplies it.
There is no need to copy the whole session user object into a business record.

## Other shapes and sources

- A field may reference any available named dataset, for example
  `"departmentName": "=department_query.unitName"`. This does not execute that query: its result
  must already exist when this node runs.
- Nested objects and arrays are transformed recursively. JSONTransformer also supports `@key`
  to merge an object's fields into a new object, `#expr` to map a collection, and `=expr` keys
  for dynamic property names. For example, `"@body": "=__request_body"` expands the request
  object's fields instead of creating a `body` property. Choose expansion only when those are
  the intended output fields; explicit projection as above makes the resulting save format clear.
- In a loop, unqualified names first look in the current row. Use `__.datasetName.field` when
  the expression must read a named root dataset rather than a row field.
- The template can produce an object, array or scalar; the `output` port is therefore `any`.
  Choose the actual shape required by downstream config. An array may feed `forEach` with
  `loopObject` referring to this node; an object may provide query parameters, and a scalar may
  initialize a value used by later assignment. Port compatibility does not convert these shapes.

Read [expression templates](../../expression-templates.md) only when these advanced shapes are
needed. Connect `start.request` or the required prior node's output to this node's `input`;
the edge schedules execution, while `jsonValue` reads available context by name. For an initializer,
use `start → define-data → query/loop/body → end`. An isolated node does not execute, and a named
dataset reference does not schedule its producer. The assembled dataset is stored under this
node's own id; the node does not assign new fields back to the source datasets.

For a later change to that existing dataset, use `assignment` with `targetData` pointing to
`save_payload` or one of its fields, and keep the dependent execution path in order. Downstream
nodes continue to read `save_payload`, not the assignment node's id.
