# Locode API Patterns

Use this reference when choosing query, detail, save, or delete behavior.

## Query API

Use for list pages.

- Method: `GET`.
- Path: `/<business>/list`.
- Read pagination from `request.query.current` and `request.query.pageSize`.
- Read filters from `request.query`.
- Return:

```json
{
  "objList": [],
  "pageDesc": {
    "current": 1,
    "pageSize": 20,
    "total": 0
  }
}
```

## Detail API

Use for form edit mode and detail pages.

- Method: `GET`.
- Path: `/<business>/detail`.
- Read `id` from `request.query.id`.
- Return one object.

## Save API

Use for add/edit form submit.

- Method: `POST`.
- Path: `/<business>/save`.
- Read values from `request.body`.
- If `body.id` exists, treat as update; otherwise create a new id or let persistence assign one.
- Return saved object or `{ success: true, data: saved }`.

## Delete API

Use for row delete or batch delete.

- Method: `POST`.
- Path: `/<business>/delete`.
- Read `request.body.id` or `request.body.ids`.
- Return delete metadata such as `{ success: true, deletedCount, deletedIds }`.

## Anti-Patterns

- Do not use `GET` for save or delete mutations.
- Do not omit the `end` node.
- Do not leave an edge pointing to a missing node.
- Do not use unstable random ids for API document ids because pages reference them.
