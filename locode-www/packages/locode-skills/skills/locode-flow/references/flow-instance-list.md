# Workflow Instance List

Use this reference when creating, reviewing, or modifying workflow instance list behavior.
This is runtime workflow management behavior, not a standalone `.flow.json` workflow definition.

## Source Landmarks

- `packages/editor-plugins/workflow/src/components/FlowManagementPanel.tsx`: opens the list view from the workflow tree.
- `packages/editor-plugins/workflow/src/instance/InstanceListView.tsx`: renders filters, table, create modal, and row operations.
- `packages/editor-plugins/workflow/src/flow-host-adapter.ts`: owns `FLOW_HOST_COMMAND_IDS`.
- `packages/editor-plugins/workflow/src/types.ts`: owns instance list payload/result types.
- `apps/locode-shell/src/locode/flow-instance-resources.ts`: maps host commands to Locode backend endpoints.

## Workbench Entry

Open the built-in instance list with `workbench.openView`, not by generating a page table:

```ts
commandAccess.execute('workbench.openView', {
  viewId: 'workflow.instances',
  label: `「${flowName}」流程实例`,
  instanceId: `flow:${flowCode}`,
  params: {
    flowCode,
    flowName,
  },
});
```

- `flowCode` is required. If it is missing, `InstanceListView` renders an empty-state message.
- `flowName` is used as the list title context and as the default value when creating an instance.
- The workflow management panel opens this view from the `流程实例` action on each `.flow` tree item.

## Query Model

The list view calls `FLOW_HOST_COMMAND_IDS.listInstances` with `FlowInstanceListQuery`:

```json
{
  "applicationId": "app-001",
  "flowCode": "leave-approval",
  "flowInstId": "inst-001",
  "flowOptName": "张三请假审批",
  "instState": "N",
  "userCode": "zhangsan",
  "pageNo": 1,
  "pageSize": 20
}
```

The command returns `FlowInstanceListResult`:

```json
{
  "rows": [
    {
      "flowInstId": "inst-001",
      "flowCode": "leave-approval",
      "flowOptName": "张三请假审批",
      "flowOptTag": "LEAVE-001",
      "instState": "N",
      "userCode": "zhangsan",
      "unitCode": "dept-hr",
      "timerStatus": "T",
      "createTime": "2026-01-01T09:00:00+08:00"
    }
  ],
  "total": 1,
  "pageNo": 1,
  "pageSize": 20
}
```

## Filters And Table

The built-in filters are:

- `flowInstId`: instance number text filter.
- `flowOptName`: instance name text filter.
- `instState`: state select.
- `userCode`: starter select, loaded from `listUsers`.

The built-in table columns are:

- `flowInstId`: 实例号.
- `flowOptName`: 实例名称; clicking opens the instance graph.
- `flowOptTag`: 业务号.
- `instState`: 状态.
- `userCode`: 发起人.
- `unitCode`: 机构.
- `timerStatus`: 计时状态.
- `warningTime`, `pauseTime`, `deadlineTime`, `createTime`: runtime time fields.

Instance states shown by the list:

- `N`: 正常.
- `C`: 完成.
- `P`: 暂停/挂起.
- `F`: 强制结束.

Timer states shown by the list:

- `F`: 不计时.
- `T`: 计时中.
- `P`: 计时暂停.
- `W`: 已预警.
- `E`: 已逾期处理.
- `N`: 未开始.
- `S`: 同步节点.

## Create Instance

The `新建` modal calls these commands before saving:

- `listVariables`: available flow variables.
- `listStages`: available flow stages.
- `listRoles`: required runtime work-team roles.
- `listOrganizes`: optional organization roles.
- `listUsers`: starter and role user options.
- `listUnits`: unit tree options.

The create payload is `FlowInstanceCreateInput`:

```json
{
  "flowCode": "leave-approval",
  "flowName": "请假审批流程",
  "flowOptName": "张三请假审批",
  "flowOptTag": "LEAVE-001",
  "userCode": "zhangsan",
  "unitCode": "dept-hr",
  "variables": {
    "days": "3"
  },
  "stages": {},
  "flowRoleUsers": {
    "dept-approver": "lisi"
  },
  "flowOrganizes": {}
}
```

Create rules:

- `flowOptName`, `flowOptTag`, `userCode`, and `unitCode` are required by the modal.
- Every configured role from `listRoles` must have a selected user in `flowRoleUsers`.
- `variables`, `stages`, `flowRoleUsers`, and `flowOrganizes` should be objects, even when empty.

## Row And Toolbar Operations

Row operations use `flowInstId`:

- `suspendInstance`: visible for normal (`N`) instances.
- `activateInstance`: visible for paused (`P`) instances.
- `stopInstance`: visible for normal (`N`) instances.
- `restartInstance`: visible for forcibly ended (`F`) instances.
- `deleteInstance`: available for rows with a valid `flowInstId`.
- `deleteInstances`: toolbar batch delete with `{ flowInstIds: string[] }`.

Clicking the instance name opens the instance graph:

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

## Host Command Map

Use these host commands from workflow UI code:

- `locode.flow.getModuleContext`: returns `applicationId`, `topUnit`, `userCode`, and module context.
- `locode.flow.listInstances`: paged instance query.
- `locode.flow.createInstance`: creates a runtime instance.
- `locode.flow.deleteInstance` / `locode.flow.deleteInstances`: deletes one or more instances.
- `locode.flow.suspendInstance` / `locode.flow.activateInstance`: pause and wake an instance.
- `locode.flow.stopInstance` / `locode.flow.restartInstance`: force-stop and restart an instance.
- `locode.flow.updateInstance`: currently used by instance configuration for timer pause/resume.
- `locode.flow.listUsers` / `locode.flow.listUnits`: user and unit lookup options.
- `locode.flow.listVariables`, `listStages`, `listRoles`, `listOrganizes`: create-instance parameter sources.

In `locode-shell`, these map to backend resources:

- `listInstances`: `GET /flow/manager` with query payload.
- `createInstance`: `POST /flow/engine/createInstance`.
- `deleteInstance`: `DELETE /flow/manager/instance/{flowInstId}`.
- `suspendInstance`: `POST /flow/manager/instance/{flowInstId}/suspend`.
- `activateInstance`: `POST /flow/manager/instance/{flowInstId}/activate`.
- `stopInstance`: `POST /flow/manager/instance/{flowInstId}/stop`.
- `restartInstance`: `POST /flow/manager/instance/{flowInstId}/restart`.
- `updateInstance` timer pause: `POST /flow/manager/instance/{flowInstId}/timer/suspend`.
- `updateInstance` timer resume: `POST /flow/manager/instance/{flowInstId}/timer/activate`.

## Rules

- Use `workflow.instances` for the built-in process instance list.
- Do not create a `.flow.json`, `.page.json`, or `.menu.json` only to expose the built-in instance list.
- Do not call backend endpoints directly from workflow plugin components; call host commands.
- Keep `applicationId` in list queries when available from `getModuleContext`.
- Use `flowCode` from the owning workflow file/tree node, not from the visible label.
- Refresh the list after create/delete/suspend/activate/stop/restart operations.
