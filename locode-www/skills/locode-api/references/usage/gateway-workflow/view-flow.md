# Workflow view — Usage

Use this reference when consuming a selected `view-flow` result. `nodeList` and
`lastUpdateNode` return a Java `List<NodeInstance>` directly; the `view` port adds no wrapper.
`nodeList` includes the instance's actual nodes, including completed and routing nodes, rather
than only pending human tasks. `lastUpdateNode` uses `lastUpdateTime` within `timeSpan`
(`"30m"` by default); absence from that window does not mean completion.

## Native node fields

| Field                                          | Meaning                                                                                                                                                     |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nodeInstId`                                   | Actual node-instance identity; distinct from the definition's `nodeId`.                                                                                     |
| `flowInstId`, `nodeId`                         | Owning instance and node-definition identities.                                                                                                             |
| `nodeName`                                     | Display name populated from the definition.                                                                                                                 |
| `nodeState`                                    | Workflow engine state, described below.                                                                                                                     |
| `userCode`                                     | Actual node operator identity when assigned; it can be unset.                                                                                               |
| `unitCode`, `roleType`, `roleCode`             | Node assignment context.                                                                                                                                    |
| `taskAssigned`                                 | Assignment category: `S` static single user, `T` multiple users, `P` first handler, `A` manual assignment, `D` dynamic resolution. This is not a user code. |
| `grantor`                                      | Delegating user identity; not a replacement for `userCode`.                                                                                                 |
| `createTime`, `lastUpdateTime`, `deadlineTime` | Native timestamps; `lastUpdateTime` controls the recent-update query.                                                                                       |
| `optParamsJson`                                | Optional page-binding payload and approval summary when present; not `optParams`.                                                                           |

Native `nodeState` codes are `N` normal, `W` waiting for a subprocess, `T` synchronization/waiting
for a message, `P` paused, `S` waiting for preceding nodes, `C` completed, `F` forcibly ended and
`B` rolled back. The engine's not-completed set is `N/W/T/P/S`; `C/F/B` are closed states.
These do not by themselves determine which rows an application's pending-task page displays.

These are native source fields and codes. An application projection may use its own field names
and states with an explicit mapping; it need not copy this schema or add every field. Do not
invent `nodeCode` or `flowCode` when absent from the returned node. Resolve needed definition
metadata from the actual definition or confirmed call context.

In a script, these rows remain Java objects: use actual getters such as `getNodeInstId()`,
`getNodeState()`, `getUserCode()` and `getOptParamsJson()`. Typed formulas use reflected field
paths instead. For complete versus incremental projection rules, consult the
[business-integration recipe](skill://locode-api/references/recipes/workflow-business-integration.md)
when that projection is required.
