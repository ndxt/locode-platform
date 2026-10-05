# Workflow Instance Graph

Use this reference when creating, reviewing, or modifying workflow instance graph, runtime
progress, logs, context, and node operation behavior. This is runtime workflow management behavior,
not a design-time `.flow.json` workflow definition.

## Source Landmarks

- `packages/editor-plugins/workflow/src/plugin.tsx`: registers `workflow.instance` and instance inspector tabs.
- `packages/editor-plugins/workflow/src/instance/InstanceGraphView.tsx`: workbench view for a runtime instance graph.
- `packages/editor-plugins/workflow/src/instance/InstanceEditor.tsx`: exported embeddable read-only instance editor.
- `packages/editor-plugins/workflow/src/instance/InstanceCanvas.tsx`: read-only React Flow canvas, zoom, pan, focus, and image export.
- `packages/editor-plugins/workflow/src/instance/InstanceNode.tsx`: runtime node rendering and progress badge.
- `packages/editor-plugins/workflow/src/instance/InstanceEdge.tsx`: runtime edge rendering and executed edge style.
- `packages/editor-plugins/workflow/src/instance/instance-runtime.ts`: graph/result normalization and runtime state mapping.
- `packages/editor-plugins/workflow/src/instance/InstanceOutlinePanel.tsx`: instance node outline and node operations.
- `packages/editor-plugins/workflow/src/instance/InstanceConfigPanel.tsx`: instance detail, state, timer, and export operations.
- `packages/editor-plugins/workflow/src/instance/InstanceContextPanel.tsx`: instance roles and variables.
- `packages/editor-plugins/workflow/src/components/FlowLogsPanel.tsx`: flow, warning, node, and user logs.
- `apps/locode-shell/src/locode/flow-instance-resources.ts`: host command to backend endpoint mappings.

## Workbench Entry

Open the built-in graph view with `workbench.openView`:

```ts
commandAccess.execute('workbench.openView', {
  viewId: 'workflow.instance',
  label: `「实例」${flowOptName}`,
  instanceId: `flow:${flowCode}:${flowInstId}`,
  params: {
    flowCode,
    flowInstId,
    flowName: flowOptName,
  },
});
```

- `flowInstId` is required. Missing `flowInstId` renders `请通过 flowInstId 指定流程实例代码`.
- `flowCode` is optional for loading, but should be provided when known to improve fallback document identity.
- `flowName` is used for tab label, fallback document name, and export file naming.

## Graph Load And Refresh

Initial graph load calls `locode.flow.getInstanceGraph`:

```json
{
  "flowInstId": "inst-001",
  "flowCode": "leave-approval"
}
```

Refresh after the graph is already loaded calls the same command with `runtimeOnly: true`:

```json
{
  "flowInstId": "inst-001",
  "flowCode": "leave-approval",
  "runtimeOnly": true
}
```

Runtime-only refresh updates instance detail, node runtime state, edge runtime state, and progress
records without reloading the design-time flow definition.

## Graph Result Shape

`FlowInstanceGraphResult` accepts these fields:

```json
{
  "flowInstId": "inst-001",
  "flowCode": "leave-approval",
  "flow": {
    "id": "leave-approval",
    "name": "请假审批流程",
    "type": "workflow-flow",
    "attrs": { "flowName": "请假审批流程" },
    "nodes": [
      { "id": "node-start", "type": "start", "x": 160, "y": 120, "properties": {} },
      {
        "id": "node-approve",
        "type": "commonly",
        "x": 360,
        "y": 120,
        "properties": { "nodeName": "部门审批", "nodeType": "C" }
      }
    ],
    "edges": [
      {
        "id": "edge-start-approve",
        "startNodeId": "node-start",
        "endNodeId": "node-approve",
        "type": "customLine",
        "properties": { "transName": "提交" }
      }
    ]
  },
  "flowInst": {
    "flowInstId": "inst-001",
    "flowCode": "leave-approval",
    "flowOptName": "张三请假审批",
    "instState": "N",
    "timerStatus": "T"
  },
  "viewFlowInst": {
    "nodes": [{ "id": "node-approve", "inststate": "N", "instcount": 1 }],
    "steps": [{ "id": "edge-start-approve", "inststate": "1" }]
  },
  "nodeRecords": [
    {
      "flowInstId": "inst-001",
      "nodeInstId": "node-inst-001",
      "nodeId": "node-approve",
      "nodeName": "部门审批",
      "nodeState": "N",
      "userCode": "lisi",
      "userName": "李四",
      "runToken": "main"
    }
  ],
  "nodeViews": [],
  "stageList": []
}
```

Normalization rules from `instance-runtime.ts`:

- If `result.flow` exists, it is converted with `backendFormatToFlowDocument`; otherwise the fallback document is normalized.
- `viewFlowInst.nodes` contributes node runtime state and instance count.
- `viewFlowInst.steps` contributes edge runtime state.
- `nodes`, `nodeRecords`, and `nodeViews` are merged into records grouped by `nodeId`.
- Records accept camelCase, upper snake case, and lower snake case keys, such as `nodeId`, `NODE_ID`, or `node_id`.

## Runtime State Mapping

Node runtime states:

- Backend `N`, `W`, `T` map to `waiting`.
- Backend `S`, `P`, `B`, `F` map to `suspend`.
- Backend `C` maps to `complete`.
- Backend `0` and `-1` map to `ready`; backend `1` maps to `complete`.
- Unknown values map to `unknown`.

Node state labels shown by instance panels:

- `N`: 正常 / 办理中.
- `B`: 已退回.
- `C`: 完成.
- `F`: 被强制结束.
- `P`: 暂停.
- `W`: 等待子流程返回.
- `S`: 等待前置节点完成.
- `T`: 同步节点，等待消息触发.

Edge runtime states:

- `1`, `complete`, and `executed` map to `executed`.
- Other values map to `ready`.
- Executed edges render with the primary blue stroke.

Progress-enabled nodes are non-start, non-end, non-route nodes with runtime records or a state other
than `ready`.

## Canvas Behavior

- Instance graph canvas is read-only: nodes are not draggable and edges are not connectable.
- Clicking a node selects it and opens progress behavior when available.
- The canvas supports select/pan tools, spacebar pan, `V` select, `H` pan, zoom HUD, fit view, and focus selection.
- Download the loaded runtime graph from the instance page's `下载实例 JSON` button. This snapshot includes instance data and is separate from flow definition version import/export. Image export remains available through the canvas export callback.
- Runtime state is stored only in canvas node/edge `data.instance`, not persisted back into the `.flow.json` definition.

## Inspector And Side Panels

The workflow plugin reuses panel ids, switching to instance-specific behavior in instance mode:

- `flow.props`: renders `InstanceConfigPanel` for instance details, pause/wake, timer pause/resume, and force end.
- `instance.progress`: renders selected-node progress records.
- `flow.logs`: renders flow, warning, node, and user logs.
- `flow.context`: renders `InstanceContextPanel` for instance roles and variables.
- `flow.outline`: renders `InstanceOutlinePanel` for node instance outline and node operations.

## Instance Operations

Instance configuration commands:

- `suspendInstance`: pause instance.
- `activateInstance`: wake instance.
- `updateInstance` with `{ timerStatus: "P" }`: pause timer.
- `updateInstance` with `{ timerStatus: "T" }`: resume timer.
- `stopInstance`: force-end instance.

Instance context commands:

- `listInstanceRoles`: `GET /flow/engine/workTeam/{flowInstId}`.
- `createInstanceRole`: `POST /flow/engine/workTeam/single`.
- `deleteInstanceRole`: `DELETE /flow/engine/workTeam/{flowInstId}/{roleCode}` or `/{userCode}`.
- `listInstanceVariables`: `GET /flow/engine/flowVariables/{flowInstId}`.
- `saveInstanceVariable`: `POST /flow/engine/flowVariable`.
- `deleteInstanceVariable`: `DELETE /flow/engine/flowVariable`.

Node outline commands:

- `listInstanceNodes`: `GET /flow/manager/instance/{flowInstId}/nodeList`.
- `getNodeProgress`: loads node logs/progress for `{ flowInstId, nodeId, nodeInstId }`.
- `listInstanceNodeOperators`: `GET /flow/task/nodeOperators/{nodeInstId}` with `applicationId`.
- `updateInstanceNodeState`: `PUT /flow/manager/node/{nodeInstId}/state/{newState}`.
- `rollbackInstanceNode`: `POST /flow/engine/rollBackNode`.
- `resetInstanceNode`: `POST /flow/manager/node/{nodeInstId}/forceCommit`.
- `submitInstanceNode`: `POST /flow/engine/submitOpt`.
- `moveInstanceNodeTasks`: `POST /flow/task/moveSelectedUserTaskTo`.

Node operation rules:

- Active node records are records with `nodeState` equal to `N`.
- Active records expose rollback, move assignee, debug submit, and state update.
- Inactive records expose state update and reset/re-run.
- Every node operation requires `nodeInstId`.
- Task move requires `applicationId` and `toUser`; host code injects `applicationId` and `operatorUser` where available.
- Debug submit should send `variables`, `stages`, `flowRoleUsers`, and `flowOrganizes` as objects, even when empty.

## Logs

`FlowLogsPanel` uses these tabs and commands:

- 流程: `listFlowLogs` with `{ flowInstId }`.
- 预警: `listFlowWarnings` with `{ flowInstId }`.
- 节点: `listFlowNodeLogs` with `{ flowInstId, nodeInstId }`; requires a selected node with `nodeInstId`.
- 用户: `listFlowUserLogs` with `{ userCode, applicationId? }`; requires a selected node with `userCode`.

## Rules

- Use `workflow.instance` for runtime instance graph tabs.
- Do not save runtime graph state into a design-time `.flow.json` workflow definition.
- Do not create a page canvas or Gateway API only to display the built-in instance graph.
- Use host commands from `FLOW_HOST_COMMAND_IDS`; do not call Locode backend endpoints directly from workflow plugin UI code.
- Require `flowInstId` for graph loading, logs, and instance/node list requests.
- Require `nodeInstId` for node progress and node operations.
- Use `runtimeOnly: true` only for refresh after a full graph has already loaded.
