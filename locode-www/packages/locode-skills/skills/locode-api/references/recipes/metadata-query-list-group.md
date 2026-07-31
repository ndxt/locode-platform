# Metadata Query List Group

Use this when one keyword should match any of several fields.

## Config Fragment

```json
{
  "queryParams": {
    "(like)g0_userName_lk": {
      "__type__": "template",
      "value": "${__request_params.keyword}"
    },
    "(like)g0_loginName_lk": {
      "__type__": "template",
      "value": "${__request_params.keyword}"
    }
  }
}
```

## Rules

- Group prefix is `g` plus a number or letter and `_`, for example `g0_`.
- Conditions in the same group are joined by `or`; different groups are joined by `and`.
- Do not use grouped keys as public API params. Public params stay semantic, such as `keyword`.
