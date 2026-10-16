# 结束循环 — Usage

## Boundary, not a result producer

`loop-end` marks the end of one loop body. The engine starts the next iteration itself; after
iteration finishes, it follows this node's forward exit once. Do not add an explicit backedge.
This node does not create a dataset with its own ID and does not automatically aggregate body
outputs. Its `output` port is a connection identity, not a returned value or a JSON wrapper.
Ordinary body nodes write their own datasets on each iteration; after the loop these hold the
last written values, not one result per item.

## Explicit collection with assignment

Use `assignment` to initialize an independent collection before `loop-start`, then append the
verified result inside the body before `loop-end`. The following are node `config` objects;
use distinct node IDs and the actual source dataset names in the saved Gateway graph.

Before the loop:

```json
{
  "targetData": { "__type__": "leftValue", "value": "collected" },
  "assignType": "assign",
  "data": []
}
```

Inside the body, after the node whose ID is `node_verify`:

```json
{
  "targetData": { "__type__": "leftValue", "value": "collected" },
  "assignType": "append",
  "data": { "__type__": "variable", "value": "node_verify" }
}
```

The graph is `init → loop-start → verify → append → loop-end → after`; `after` reads `collected`,
not the `loop-end` ID or a guessed `loop-end.output` field. `targetData` selects the actual
collection: `property` does not select an append destination. Append preserves the existing
assignment behavior for a single object or an array of records; do not assume every input type
is validated as a list. For two verified items, confirm the final collection contains both;
for zero items it must remain the initialized empty collection.

This collection pattern does not authorize writes, make external effects transactional, or
provide retries. Keep ordinary mutation nodes at `retryCount: 0` unless an independently reviewed
idempotency contract permits retry; an unknown external result must be read back by its original
identity before any repeat. Use the existing transaction and permission gates unchanged.
