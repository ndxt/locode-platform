# Metadata Query List Range

Use this when a list API needs date or number ranges.

## Date Range Fragment

```json
{
  "queryParams": {
    "(dateTime)recordDate_ge": {
      "__type__": "template",
      "value": "${__request_params.startDate}"
    },
    "(nextDay)recordDate_lt": {
      "__type__": "template",
      "value": "${__request_params.endDate}"
    }
  }
}
```

## Number Range Fragment

```json
{
  "queryParams": {
    "(number)amount_ge": {
      "__type__": "template",
      "value": "${__request_params.minAmount}"
    },
    "(number)amount_le": {
      "__type__": "template",
      "value": "${__request_params.maxAmount}"
    }
  }
}
```

## Rules

- Use `_ge/_le/_gt/_lt` suffixes.
- Use date pretreat labels such as `dateTime`, `nextDay`, `truncDay`, or numeric labels such as
  `number`, `integer`, and `long`.
- Keep public params semantic, such as `startDate` and `endDate`.
