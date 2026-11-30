# Metadata Query Base

Use this before generating or reviewing a metadata `query` node.

## Capability

Metadata query works like object query over Locode metadata tables. It supports:

- Single object query with `queryType: "get"`.
- List query with `queryType: "list"`.
- Cascade object query through metadata table relationships when `withChildrenDeep` is set.

## Filter Key Format

For `queryType: "list"`, `queryParams` keys are implicit filters by metadata `propertyName`:

```text
[(pretreat,pretreat)][g<group>_]propertyName[_suffix]
```

- `propertyName` is required and must match a metadata property on the main table.
- Default filter is equality. If value is a list/collection, default filter is `in`.
- Filter suffix is three characters, including `_`.
- Group prefix is `g` plus a number or letter and `_`. Conditions in the same group are joined with
  `or`; different groups are joined with `and`.
- Pretreat labels are wrapped in `(...)`; multiple labels are separated by commas.

## Filter Suffixes

| Suffix | Meaning                 |
| ------ | ----------------------- |
| `_gt`  | `>`                     |
| `_ge`  | `>=`                    |
| `_lt`  | `<`                     |
| `_le`  | `<=`                    |
| `_ne`  | `<>`                    |
| `_nv`  | `is null`               |
| `_nn`  | `is not null`           |
| `_in`  | `in`                    |
| `_ni`  | `not in`                |
| `_lk`  | `like`                  |
| `_nk`  | `not like`              |
| `_ft`  | MySQL full-text `match` |
| `_eq`  | `=`                     |

Use `_lk`, not `_like`.

## Backend Boundary

- `queryType: "list"`: `queryParams` is a filter map. This is the only metadata query mode that
  uses suffixes and pretreat labels, such as `(like)userName_lk` or `status_eq`.
- `queryType: "get"`: `queryParams` is a primary key map, using raw metadata `propertyName`
  fields such as `userCode`; use `id` only when the metadata key is named `id`. Never use list
  filter suffixes such as `id_eq` or `userCode_eq`. This mode does not select the HTTP method.
  Explicit mappings may read `__request_body`, prior node datasets or URL params. The producer
  must run before a query that reads its dataset.
- `isAppendRequestParams: true` merges only `__request_params` into the query parameter map; it
  does not read request body or prior datasets. For a standard detail GET with matching URL key
  names, it can replace duplicate explicit mappings. Otherwise retain `queryParams` and choose
  append behavior according to the intended sources, including `false` for body-only lookups.
- Metadata `update` node `data`: backend treats it as object data for `new` / `update` / `merge` /
  `updateWithVersion`, and as a primary key map for `delete` / `softDelete`. Always use raw
  metadata `propertyName` fields; never use list-filter suffix keys in `update.data`.

## Pretreat Labels

| Label          | Meaning                                                        |
| -------------- | -------------------------------------------------------------- |
| `like`         | Replace leading, trailing, and middle spaces with `%`.         |
| `startWith`    | Append `%`.                                                    |
| `endWith`      | Prefix `%`.                                                    |
| `date`         | Convert to date.                                               |
| `dateTime`     | Convert to datetime.                                           |
| `nextDay`      | Convert to next day zero time.                                 |
| `nextMonth`    | Convert to next month first day zero time.                     |
| `nextYear`     | Convert to next year first day zero time.                      |
| `nextWeek`     | Convert to next Monday zero time.                              |
| `truncDay`     | Convert to current day zero time.                              |
| `truncMonth`   | Convert to current month first day zero time.                  |
| `truncYear`    | Convert to current year first day zero time.                   |
| `truncWeek`    | Convert to current Monday zero time.                           |
| `dateStr`      | Convert date to string.                                        |
| `datetimeStr`  | Convert datetime to string.                                    |
| `digit`        | Remove non-digit characters.                                   |
| `upperCase`    | Convert string to upper case.                                  |
| `lowerCase`    | Convert string to lower case.                                  |
| `number`       | Convert to number.                                             |
| `integer`      | Convert to integer.                                            |
| `long`         | Convert to long.                                               |
| `float`        | Convert to float.                                              |
| `string`       | Convert to string.                                             |
| `quotaStr`     | Convert string to quoted parameter.                            |
| `columnToName` | Convert column name to lower camel case.                       |
| `nameToColumn` | Convert lower camel case to underscore column name.            |
| `splitForIn`   | Convert comma-separated string to array.                       |
| `loop`         | Loop statement replacement; uncommon.                          |
| `loopWithOr`   | Loop and join with `or`; useful for complex `in` alternatives. |
| `inplace`      | Inline replacement, used for clauses such as `order by`.       |
| `escapeHtml`   | Remove HTML tags from parameter.                               |

## Examples

| Query                               | Key                                                                          |
| ----------------------------------- | ---------------------------------------------------------------------------- |
| Name is not null                    | `name_nn`                                                                    |
| Name is null                        | `name_nv`                                                                    |
| Name in comma-separated values      | `(splitForIn)name_in`                                                        |
| Name fuzzy query                    | `(like)name_lk`                                                              |
| Record date greater than datetime   | `(dateTime)recordDate_gt`                                                    |
| Record date less than next day      | `(nextDay)recordDate_lt`                                                     |
| Grouped name/login fuzzy conditions | `(like)g0_name_lk`, `g0_name_nn`, `(like)g1_loginName_lk`, `g1_loginName_nn` |

Sorting should use the node's independent `sort` + `order` fields (`asc`/`desc`). Use metadata
`propertyName` for `sort`, not the physical column name. Unless the user explicitly asks for fixed
sorting, generate `sort/order` as template defaults: read `__request_params.sort` and
`__request_params.order` first, then fall back to the chosen default field and direction when blank.
`orderBy` is still supported as an advanced trusted fixed SQL fragment inside `queryParams`; never
bind raw request text into `orderBy`.
