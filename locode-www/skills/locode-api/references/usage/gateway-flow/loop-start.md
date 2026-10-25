# 开始循环 — Usage

## Execution graph and current item

Use a forward graph: `prepare → loop-start → body → loop-end → after`. The engine executes
the body for each configured iteration, then follows the `loop-end` exit once. Do not add a backedge from
`loop-end` or a body node to `loop-start`; that is not how another iteration is requested.
Do not wire the post-loop work directly from `loop-start`, or use an `end` node as a loop boundary.

The incoming `items` connection establishes execution order and accepts the preceding node's actual
value shape. It does not implicitly choose the collection or bounds: `forEach` / `traverseTree` read
`loopObject`; `range` reads `rangeBegin`, `rangeEnd` and `rangeStep`.

For `forEach`, every iteration replaces the dataset named by the actual `loop-start` node ID
with the current item. If that ID is `node_each`, read `bizModel.getDataSet('node_each')` in a
script or use the typed variable path `node_each.flowInstId` for that item's known field.
The `item` port is only a connection identity: it does not create `node_each.item`, an `items`
wrapper, or an automatic `index` field. The range value is likewise stored under the loop node ID.

Read the collection from the actual prior dataset. A loop does not fetch more query pages:
iterate the selected bounded page, or explicitly implement the required pagination outside it.
Keep a finite `maxLoopTimes`; this is an execution guard, not permission to silently truncate
the input or retry failed business operations.

## Dynamic numeric range

`rangeBegin`, `rangeEnd` and `rangeStep` accept numeric constants, typed templates or typed variables.
They are read as integers when the loop starts, after the preceding nodes have run. For a preceding
count node whose actual dataset is `{pageCount: 3}`, this configuration visits pages `1, 2, 3`:

```json
{
  "cycleType": "range",
  "rangeBegin": 1,
  "rangeEnd": { "__type__": "template", "value": "=count.pageCount + 1" },
  "rangeStep": 1,
  "maxLoopTimes": 100
}
```

The end is exclusive: `range(0, 3, 1)` visits `0, 1, 2`; equal begin/end runs no body. Each current
integer is stored directly under the actual loop node ID. For a loop named `each_page`, a later
query can use `{"__type__":"template","value":"=each_page"}` as its page number; there is no
`each_page.index` wrapper. A finite range controls pages only when the body explicitly queries one
page in each iteration.

Give an explicit nonzero step with the intended direction. A zero step becomes `1` or `-1` according
to the bounds. A step pointing away from the end becomes the corresponding `1` or `-1`, rather than
preserving its magnitude.

## Empty input and nested loops

An empty `forEach` input skips all body nodes and reaches `after` once. Initialize any result
collection before the loop so that the empty case returns an empty collection. A body dataset may
not exist when no item was processed; do not read it as the aggregate result.

Nested loops need distinct start/end node IDs and correctly nested boundaries. When each outer
item needs its own inner collection, initialize that collection inside the outer body before the
inner loop. To preserve grouping, wrap the outer item's identity and completed inner collection
in a result object, then append that object to a separate outer collection. Appending the inner
array directly concatenates its records; it does not preserve a group for the outer item.
Do not reuse the same accumulator for both levels or reset the outer accumulator on every item.

For explicit result collection, read the linked
[loop-end usage](skill://locode-api/references/usage/gateway-flow/loop-end.md).
