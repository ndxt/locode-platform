# 结束循环 — Usage

## Boundary, not a result producer

`loop-end` marks the end of one loop body. The engine starts the next iteration itself; after
iteration finishes, it follows this node's forward exit once. Do not add an explicit backedge.
This node does not create a dataset with its own ID and does not automatically aggregate body
outputs. Its `output` port is a connection identity, not a returned value or a JSON wrapper.
Ordinary body nodes write their own datasets on each iteration; after the loop these hold the
last written values, not one result per item.

## Initialize with define-data, collect with assignment

Use `define-data` to create the collection before `loop-start`, then use an `assignment` inside
the body to append each verified result to that existing collection. The assignment must have
its own distinct node ID, such as `append_verified`; its target is the earlier `collected`
dataset, never itself.

Before the loop, create this node:

```json
{
  "id": "collected",
  "kind": "define-data",
  "config": {
    "jsonValue": []
  }
}
```

Inside the body, after `node_verify`, the `append_verified` assignment uses this config:

```json
{
  "targetData": { "__type__": "leftValue", "value": "collected" },
  "assignType": "append",
  "data": { "__type__": "variable", "value": "node_verify" }
}
```

For an API whose source rows come from a query, keep the serial path
`start → define-data(collected) → source-query → loop-start → verify → assignment(append_verified) → loop-end → after`.
Connect `start.request` to the initializer's `input`. Its `output` can connect to the query's `params`; keep that
query's actual parameter bindings. Connect the query's `rows` (SQL) or `result` (metadata query)
to the loop's `items`, and set `loopObject` to the real source rows, not the empty accumulator.
When `define-data` itself creates the source array, connect its `output` directly to
`loop-start.items` and set `loopObject` to that source dataset. An empty accumulator is not the
source collection. Do not add a query solely as a connection adapter.

`after` reads `collected`, not the assignment or `loop-end` ID or a guessed `loop-end.output`
field. `targetData` selects the actual collection: `property` does not select an append
destination. Assignment's `append` mode keeps its existing behavior for a single object or an
array of records; do not assume every input type is validated as a list. For two verified items,
confirm the final collection contains both; for zero items it remains the initialized empty
collection.

This collection pattern does not authorize writes, make external effects transactional, or
provide retries. Keep ordinary mutation nodes at `retryCount: 0` unless an independently reviewed
idempotency contract permits retry; an unknown external result must be read back by its original
identity before any repeat. Use the existing transaction and permission gates unchanged.
