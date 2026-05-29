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

## Rules

- Prefer fixed or allowlisted sort fields.
- Use metadata `propertyName` for `sort` when sorting by one metadata property.
- Use `orderBy` only for trusted fixed SQL fragments; do not pass raw request text into `orderBy`.
