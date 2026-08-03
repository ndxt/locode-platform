# Metadata Query List Sort

Use this when a list API needs ordering.

## Default Request Sort Fragment

Use this by default when the user does not explicitly require fixed sorting. Request params can
override the defaults; blank request params fall back to the chosen metadata `propertyName` and
direction.

```json
{
  "sort": {
    "__type__": "template",
    "value": "=if(__request_params.sort == null || __request_params.sort == '', 'addTime', __request_params.sort)"
  },
  "order": {
    "__type__": "template",
    "value": "=if(__request_params.order == null || __request_params.order == '', 'desc', __request_params.order)"
  }
}
```

Replace `addTime` / `desc` with the default field and direction for the current table.

## Fixed Sort Fragment

Use this only when the user explicitly says sorting must be fixed or the API must not accept
request-bound sorting.

```json
{
  "sort": "createTime",
  "order": "desc"
}
```

## Custom Order Fragment

```json
{
  "queryParams": {
    "orderBy": "create_time desc"
  }
}
```

## Request-Bound Sort Fragment

Use this only when the page or caller constrains `sort` and `order` to a trusted allowlist and
missing request params should mean no explicit sort. In normal list APIs, prefer the default request
sort fragment above.

```json
{
  "sort": {
    "__type__": "template",
    "value": "${__request_params.sort}"
  },
  "order": {
    "__type__": "template",
    "value": "${__request_params.order}"
  }
}
```

## Rules

- Unless the user explicitly asks for fixed sorting, generate request-with-default templates for
  `sort/order`, not constants.
- Use metadata `propertyName` for `sort` when sorting by one metadata property.
- Write `sort/order` in the node's independent fields, not in `queryParams`.
- Use `__request_params.sort` and `__request_params.order` as the request-side variable names.
- Fixed constants are valid only when the user says the sort is fixed.
- Use `orderBy` only inside `queryParams` for trusted fixed SQL fragments; do not pass raw request
  text into `orderBy`.
