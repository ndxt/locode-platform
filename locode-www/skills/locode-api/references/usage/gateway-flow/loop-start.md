# 开始循环 — Usage

## Execution graph and current item

Use a forward graph: `prepare → loop-start → body → loop-end → after`. The engine executes
the body for each input value, then follows the `loop-end` exit once. Do not add a backedge from
`loop-end` or a body node to `loop-start`; that is not how another iteration is requested.
Do not wire the post-loop work directly from `loop-start`, or use an `end` node as a loop boundary.

For `forEach`, every iteration replaces the dataset named by the actual `loop-start` node ID
with the current item. If that ID is `node_each`, read `bizModel.getDataSet('node_each')` in a
script or use the typed variable path `node_each.flowInstId` for that item's known field.
The `item` port is only a connection identity: it does not create `node_each.item`, an `items`
wrapper, or an automatic `index` field. The range value is likewise stored under the loop node ID.

Read the collection from the actual prior dataset. A loop does not fetch more query pages:
iterate the selected bounded page, or explicitly implement the required pagination outside it.
Keep a finite `maxLoopTimes`; this is an execution guard, not permission to silently truncate
the input or retry failed business operations.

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
