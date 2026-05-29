# Metadata Query List Sort

Use this when a list API needs fixed or allowlisted ordering.

## Fixed Sort Fragment

```json
{
  "queryParams": {
    "sort": {
      "__type__": "constant",
      "value": "createTime"
    },
    "order": {
      "__type__": "constant",
      "value": "desc"
    }
  }
}
```

## Custom Order Fragment

```json
{
  "queryParams": {
    "orderBy": {
      "__type__": "constant",
      "value": "create_time desc"
    }
  }
}
```

## Request-Bound Sort Fragment

Use this only when the page or caller constrains `sort` and `order` to a trusted allowlist.

```json
{
  "queryParams": {
    "sort": {
      "__type__": "template",
      "value": "${__request_params.sort}"
    },
    "order": {
      "__type__": "template",
      "value": "${__request_params.order}"
    }
  }
}
```

## Rules

- Prefer fixed or allowlisted sort fields.
- Use metadata `propertyName` for `sort` when sorting by one metadata property.
- Request-bound `sort/order` is allowed only when the caller constrains values before sending them.
- Use `orderBy` only for trusted fixed SQL fragments; do not pass raw request text into `orderBy`.
