# Metadata Query List Like

Use this when a list API needs fuzzy text search.

## Config Fragment

Start from `metadata-query-list.md`, then add one `queryParams` entry per fuzzy field.

```json
{
  "queryParams": {
    "(like)userName_lk": {
      "__type__": "template",
      "value": "${__request_params.userName}"
    }
  }
}
```

## Rules

- Use `(like)propertyName_lk`, not `propertyName_like`.
- The public request param remains semantic, such as `userName`.
- Do not use `isAppendRequestParams: true`; bind each fuzzy filter explicitly.
