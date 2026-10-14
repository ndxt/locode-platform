# 工作流算子参数

所属领域：workflow。更新日期：2026-10-14；代码核验：当期Java/Gateway入口。保留原指南调用表和示例，已删旧Facade叙述。现行真源为代码四源，完整定义见各Operation javadoc与Gateway fixture。

补充：viewFlow支持lastUpdateNode/timeSpan，flowQuery/flowStats统一过滤白名单，taskList有主体租户强制守卫。状态修改须经当前状态机。审批submit还支持approvalResult/approvalOpinion/nextApprover，见approval.md。=expr内直接写变量，不额外嵌套${}。


在 OptFlow（API接口逻辑编排）中，工作流相关组件允许研发人员在业务操作流中直接调用工作流引擎的能力，包括创建流程实例、提交节点、查询待办、管理流程状态等。这些组件是连接"业务数据处理"与"流程审批流转"的桥梁。

本章详细说明每个工作流组件的 callParams 参数、运行时行为和配置示例。所有组件的实现代码位于：

```
locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/
```

组件通过 `AWorkflowOperationRegister` 在启动时注册到 OptFlow 引擎，共注册了 **9 个节点类型**：

| 节点类型 | 注册名 | 实现类 | 返回数据 |
|----------|--------|--------|----------|
| createFlow | createFlow | CreateFlowOperation | 是 |
| submitFlow | submitFlow | SubmitFlowOperation | 是 |
| taskList | taskList | TaskListOperation | 是 |
| taskManager | taskManager | TaskManagerOperation | 否 |
| flowRuntime | flowRuntime | FlowRuntimeOperation | 否 |
| flowStatus | flowStatus | FlowStatusOperation | 否 |
| flowDispatch | flowDispatch | FlowDispatchOperation | 是(addPreNode) |
| flowScript | flowScript | FlowScriptOperation | 是 |
| viewFlow | viewFlow | ViewFlowOperation | 是 |

> 注意：`flowScript` 和 `viewFlow` 两个节点在 AI 提示文件 `optNodeList.json` 中未列出，但代码中已实现并注册。

---

## 5.5.1 createFlow -- 创建流程实例

根据流程定义创建一个新的工作流实例，将业务数据与流程绑定。创建成功后，流程实例对象（FlowInstance）将存储到当前节点的数据集中。

### callParams

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| flowCode | String | **是** | 流程定义代码，对应 FlowDefine 中的 flowCode |
| flowOptId | String | **是** | 业务主键，用于关联业务数据 |
| userCode | String | **是** | 创建人用户代码 |
| flowOptName | String | 否 | 业务名称，显示在待办列表中 |
| flowOptTag | String | 否 | 业务标签，用于按业务查询流程实例 |
| unitCode | String | 否 | 业务所属机构代码 |
| variables | list-as-map | 否 | 流程节点变量（节点上下文），key=变量名, value=变量值 |
| globalVariables | list-as-map | 否 | 流程全局变量，key=变量名, value=变量值 |
| workTeam | list-as-map | 否 | 办件角色分配，key=角色代码(roleCode), value=用户代码（可以是数组） |
| flowOrganize | list-as-map | 否 | 流程机构分配，key=机构角色代码, value=机构代码（可以是数组） |
| optParams | list-as-map | 否 | 其他操作参数，通过 `loadFromMap()` 加载到 CreateFlowOptions |

### 示例

```json
{
  "id": "createFlow_001",
  "type": "createFlow",
  "name": "发起请假审批",
  "callParams": {
    "flowCode": {
      "__type__": "template",
      "value": "${flowCode}"
    },
    "flowOptId": {
      "__type__": "template",
      "value": "${leaveId}"
    },
    "userCode": {
      "__type__": "template",
      "value": "=__session.userCode"
    },
    "flowOptName": {
      "__type__": "template",
      "value": "请假申请-${applicantName}"
    },
    "unitCode": {
      "__type__": "template",
      "value": "=${__session.primaryUnit}"
    },
    "variables": {
      "__type__": "list-as-map",
      "value": [
        { "key": "leaveDays", "template": "${days}" },
        { "key": "leaveType", "template": "${type}" }
      ]
    },
    "workTeam": {
      "__type__": "list-as-map",
      "value": [
        { "key": "APPROVER", "template": "${approverUserCode}" }
      ]
    },
    "flowOrganize": {
      "__type__": "list-as-map",
      "value": [
        { "key": "DEPT", "template": "${deptCode}" }
      ]
    }
  }
}
```

---

## 5.5.2 submitFlow -- 提交流程节点

将指定的工作流节点实例提交到下一个环节，驱动流程流转。提交成功后，返回下一步节点实例 ID 列表。

### callParams

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| nodeInstId | String | **是** | 当前待提交的节点实例 ID |
| userCode | String | **是** | 提交人用户代码 |
| grantorUser | String | 否 | 授权用户代码（代办场景） |
| flowOptName | String | 否 | 更新业务名称 |
| flowOptId | String | 否 | 更新业务主键 |
| flowOptTag | String | 否 | 更新业务标签 |
| unitCode | String | 否 | 更新业务所属机构 |
| variables | list-as-map | 否 | 流程节点变量 |
| globalVariables | list-as-map | 否 | 流程全局变量 |
| workTeam | list-as-map | 否 | 办件角色分配 |
| flowOrganize | list-as-map | 否 | 流程机构分配 |
| optParams | list-as-map | 否 | 其他操作参数 |

### 公共参数填充逻辑

`fillSubmitOptOptions()` 被 createFlow 和 submitFlow 共享，填充以下信息：

- `clientLocale` -- 当前请求的 Locale
- `sessionUser` -- 当前登录用户
- `loginInfo` -- 当前登录信息
- `variables` -- 流程节点变量（通过 `getMapParam` 获取 list-as-map 结果）
- `globalVariables` -- 流程全局变量
- `flowRoleUsers` -- 办件角色用户映射（key=roleCode, value=List<String>）
- `flowOrganizes` -- 流程机构映射（key=roleCode, value=List<String>）

### 示例

```json
{
  "id": "submitFlow_001",
  "type": "submitFlow",
  "name": "提交审批意见",
  "callParams": {
    "nodeInstId": {
      "__type__": "template",
      "value": "${nodeInstId}"
    },
    "userCode": {
      "__type__": "template",
      "value": "=__session.userCode"
    },
    "variables": {
      "__type__": "list-as-map",
      "value": [
        { "key": "idea", "template": "${approvalResult}" },
        { "key": "comment", "template": "${approvalComment}" }
      ]
    },
    "workTeam": {
      "__type__": "list-as-map",
      "value": [
        { "key": "NEXT_HANDLER", "template": "${nextHandlerCode}" }
      ]
    }
  }
}
```

---

## 5.5.3 taskList -- 待办任务查询

查询工作流待办任务列表，支持 7 种查询类型。

### callParams

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| taskType | String | **是** | 查询类型，见下表 |
| queryParams | list-as-map | 否 | 查询参数 MAP |
| paramList | Array | 否 | 兼容旧格式的参数列表 [{fieldName, fieldValue}] |
| sortField | String | 否 | 排序字段 |
| sortOrder | String | 否 | 排序方向（asc/desc） |
| isReturnPageInfo | Boolean | 否 | 是否返回分页信息，默认 false |

### taskType 与查询类型映射

| taskType 值 | 说明 | 必填参数 |
|-------------|------|----------|
| static | 用户静态待办 | -- |
| grantor | 用户被委托待办 | -- |
| dynamic | 用户岗位待办（动态分配） | userCode |
| staticGrantor | 静态 + 委托待办 | -- |
| all | 用户所有待办 | userCode |
| nodeOperators | 节点操作人员列表 | flowInstId 或 nodeInstId |
| unit | 机构待办列表 | -- |

### 参数合并逻辑

`queryParams` 和 `paramList` 两个参数源会合并到同一个查询参数 Map 中：

- `paramList` 支持旧格式：`[{fieldName:"userCode", fieldValue:"${xxx}"}]`
- `queryParams` 为标准的 list-as-map 格式：`{__type__:"list-as-map", value:[{key, value}]}`
- 所有值都会经过 `JSONTransformer.transformer()` 进行模板表达式求值
- 空字符串值会被过滤掉

### 示例

```json
{
  "id": "taskList_001",
  "type": "taskList",
  "name": "查询当前用户待办",
  "callParams": {
    "taskType": "all",
    "isReturnPageInfo": true,
    "queryParams": {
      "__type__": "list-as-map",
      "value": [
        { "key": "userCode", "template": "=${__session.userCode}" },
        { "key": "pageNo", "value": 1 },
        { "key": "pageSize", "value": 20 }
      ]
    }
  }
}
```

```json
{
  "id": "taskList_002",
  "type": "taskList",
  "name": "查询流程节点操作人员",
  "callParams": {
    "taskType": "nodeOperators",
    "queryParams": {
      "__type__": "list-as-map",
      "value": [
        { "key": "flowInstId", "template": "${flowInstId}" }
      ]
    }
  }
}
```

---

## 5.5.4 taskManager -- 任务委托与转移

管理工作流任务的委托关系和任务转移。支持 5 种操作类型。

### callParams

公共参数：

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| taskType | String | **是** | 操作类型，见下表 |

#### taskType = "moveTask" -- 任务转移

将一个用户的所有任务（或按条件筛选的任务）转移给另一个用户。

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| fromUserCode | String | **是** | 原任务处理人代码 |
| toUserCode | String | **是** | 新任务处理人代码 |
| isAllApp | Boolean | 否 | 是否包含所有应用，默认 false |
| unitCode | String | 否 | 机构代码过滤 |
| flowCode | String | 否 | 流程代码过滤 |
| flowOptId | String | 否 | 流程业务主键过滤 |
| flowOptTag | String | 否 | 流程业务标签过滤 |
| flowInstId | String | 否 | 流程实例 ID 过滤 |
| applicationId | String | 否 | 应用 ID 过滤 |

任务转移的过滤逻辑：先按 flowCode/flowOptId/flowOptTag/applicationId 查询出符合条件的流程实例 ID 列表，再按这些 ID 筛选节点进行转移。如果没有任何流程级别的过滤条件，则只按节点级别参数（topUnit、unitCode、flowInstId）过滤。

#### taskType = "createRelegate" -- 创建委托

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| grantor | String | **是** | 委托人代码 |
| grantee | String | **是** | 受委托人代码 |
| expireTime | Date | 否 | 委托过期时间 |
| unitCode | String | 否 | 机构代码 |
| roleType | String | 否 | 角色类型 |
| roleCode | String | 否 | 角色代码 |
| moduleId | String | 否 | 业务模块 ID |
| relegateStatus | String | 否 | 委托状态 |
| grantDesc | String | 否 | 委托描述 |

自动填充：`topUnit`（从上下文获取）、`applicationId`（从当前 API 信息获取）。

#### taskType = "listGrantee" / "listGrantor" -- 查询委托列表

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| grantee | String | listGrantee 必填 | 受委托人代码 |
| grantor | String | listGrantor 必填 | 委托人代码 |
| queryParams | list-as-map | 否 | 额外查询参数（含 pageNo、pageSize） |

查询结果存入 `bizModel`，key 为节点 ID。

#### taskType = "deleteRelegate" -- 删除委托

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| relegateId | String | 优先使用 | 委托记录 ID |
| grantor | String | relegateId 为空时必填 | 委托人代码 |
| grantee | String | relegateId 为空时必填 | 受委托人代码 |

如果提供 `relegateId`，直接按 ID 删除。否则按 grantor + grantee + topUnit 查询出所有符合条件的委托记录并逐条删除。

### 示例

```json
{
  "id": "taskManager_001",
  "type": "taskManager",
  "name": "任务转移",
  "callParams": {
    "taskType": "moveTask",
    "fromUserCode": "user001",
    "toUserCode": "user002",
    "isAllApp": false
  }
}
```

```json
{
  "id": "taskManager_002",
  "type": "taskManager",
  "name": "创建任务委托",
  "callParams": {
    "taskType": "createRelegate",
    "grantor": "user001",
    "grantee": "user002",
    "grantDesc": "出差期间委托"
  }
}
```

---

## 5.5.5 flowRuntime -- 流程运行时数据维护

维护流程运行时的变量、办件角色和流程机构。支持按流程（byFlow）和按节点（byNode）两种操作维度。

### callParams

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| setType | String | 否 | 操作维度：byFlow（默认）或 byNode |
| flowInstId | String | setType=byFlow 时必填 | 流程实例 ID |
| nodeInstId | String | setType=byNode 时必填 | 节点实例 ID |
| flowVariable | list-as-map | 否 | 流程变量，key=变量名, value=变量值。value 为空时删除该变量 |
| flowTeam | list-as-map | 否 | 办件角色，key=角色代码, value=用户代码数组。value 为空数组时清空该角色 |
| flowOrganize | list-as-map | 否 | 流程机构，key=机构角色代码, value=机构代码数组。value 为空数组时删除该机构角色 |

### "空值即删除"规则

flowRuntime 组件有一个重要的约定：当传入的 value 为空时，执行的是**删除**操作而非**设置空值**。判断空值的逻辑：

- `null` -- 视为空
- 空字符串 `""` -- 视为空
- 空 Map `{}` -- 视为空
- 空 Collection/List `[]` -- 视为空
- 空数组 -- 视为空
- 其他值 -- 非空，执行保存/分配

### 示例

```json
{
  "id": "flowRuntime_001",
  "type": "flowRuntime",
  "name": "设置流程变量和角色",
  "callParams": {
    "setType": "byFlow",
    "flowInstId": {
      "__type__": "template",
      "value": "${flowInstId}"
    },
    "flowVariable": {
      "__type__": "list-as-map",
      "value": [
        { "key": "approvalResult", "template": "${result}" },
        { "key": "oldVariable", "value": "" }
      ]
    },
    "flowTeam": {
      "__type__": "list-as-map",
      "value": [
        { "key": "REVIEWER", "template": "${reviewerCode}" }
      ]
    }
  }
}
```

---

## 5.5.6 flowStatus -- 流程状态管理

管理流程实例和节点实例的状态，包括终止、暂停、激活、删除等操作。

### callParams

公共参数：

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| optType | String | **是** | 操作类型，见下表 |

#### 流程实例操作

| optType 值 | 说明 | 额外参数 |
|------------|------|----------|
| stopFlow | 终止流程（强制结束） | flowInstId(必填), adminDesc(可选) |
| suspendFlow | 暂停流程 | flowInstId(必填), adminDesc(可选) |
| activateFlow | 激活流程（从暂停恢复） | flowInstId(必填), adminDesc(可选) |
| deleteFlow | 删除流程实例 | flowInstId(必填), managerUser(可选，默认当前用户) |

#### 节点实例操作

| optType 值 | 说明 | 额外参数 |
|------------|------|----------|
| suspendNode | 暂停节点 | nodeInstId(必填) |
| activateNode | 激活节点 | nodeInstId(必填) |
| updateNodeState | 强制修改节点状态 | nodeInstId(必填), newState(必填) |

### 流程状态值参考

| 状态值 | 含义 | 适用范围 |
|--------|------|----------|
| N | 正常运行 | 流程、节点 |
| C | 已完成 | 流程、节点 |
| P | 暂停/挂起 | 流程、节点 |
| F | 强制终止 | 流程、节点 |
| B | 已回退 | 节点 |
| W | 等待子流程返回 | 节点 |
| S | 等待前置节点完成 | 节点 |

### 示例

```json
{
  "id": "flowStatus_001",
  "type": "flowStatus",
  "name": "终止异常流程",
  "callParams": {
    "optType": "stopFlow",
    "flowInstId": {
      "__type__": "template",
      "value": "${flowInstId}"
    },
    "adminDesc": "数据异常，终止流程"
  }
}
```

```json
{
  "id": "flowStatus_002",
  "type": "flowStatus",
  "name": "强制修改节点状态",
  "callParams": {
    "optType": "updateNodeState",
    "nodeInstId": {
      "__type__": "template",
      "value": "${nodeInstId}"
    },
    "newState": "N"
  }
}
```

---

## 5.5.7 flowDispatch -- 流程调度管理

对流程实例进行高级调度操作，包括回退、回收、重置和加签。

### callParams

公共参数：

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| optType | String | **是** | 调度类型，见下表 |

#### optType = "rollbackNode" -- 回退节点

将指定节点回退到上一个节点。

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| nodeInstId | String | **是** | 当前节点实例 ID |

操作人自动使用当前登录用户。调用 当前工作流服务的 rollBackNode 语义。

#### optType = "reclaimNode" -- 回收（撤回）节点

撤回已提交的节点，终止后续节点并重新生成当前节点。只有后续节点未被操作过时才能撤回。

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| nodeInstId | String | **是** | 当前节点实例 ID |
| managerUser | String | 否 | 操作用户代码，默认当前用户 |

内部先通过 当前工作流服务的 nodeCanBeReclaim 语义 检查是否可回收，再调用 当前工作流服务的 reclaimNode 语义。

#### optType = "resetNode" -- 重置节点

从指定节点重新运行流程，可指定操作人员。

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| nodeInstId | String | **是** | 重置的节点实例 ID |
| closeNodeType | String | 否 | 关闭其他节点的方式：A(自动，默认)/N(不关闭)/O(关闭所有其他) |
| userCode | String | 否 | 重置后指定的操作人员代码 |

内部调用 当前工作流服务的 resetFlowToThisNode 语义，如果指定了 `userCode`，还会调用 当前工作流服务的 assignNodeTask 语义 为重置后的节点分配任务。

#### optType = "addPreNode" -- 加签

在当前节点前添加一个前置节点。当前节点会被挂起，等待前置节点完成后再继续运行。

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| flowInstId | String | **是** | 流程实例 ID |
| nodeInstId | String | **是** | 当前节点实例 ID |
| nodeCode | String | **是** | 加签节点的环节代码 |
| userCode | String | **是** | 加签节点处理人代码 |
| createUser | String | 否 | 创建人代码，默认当前用户 |
| unitCode | String | 否 | 加签节点所属机构 |

调用 当前工作流服务的 createPrepNodeInst 语义，返回新创建的节点实例（NodeInstance）存入 `bizModel`。

### 示例

```json
{
  "id": "flowDispatch_001",
  "type": "flowDispatch",
  "name": "加签审批",
  "callParams": {
    "optType": "addPreNode",
    "flowInstId": {
      "__type__": "template",
      "value": "${flowInstId}"
    },
    "nodeInstId": {
      "__type__": "template",
      "value": "${currentNodeInstId}"
    },
    "nodeCode": "EXTRA_REVIEW",
    "userCode": "reviewer002",
    "unitCode": "U001"
  }
}
```

```json
{
  "id": "flowDispatch_002",
  "type": "flowDispatch",
  "name": "回退到上一环节",
  "callParams": {
    "optType": "rollbackNode",
    "nodeInstId": {
      "__type__": "template",
      "value": "${nodeInstId}"
    }
  }
}
```

---

## 5.5.8 flowScript -- 流程脚本执行

在工作流节点上下文中执行流程脚本语言，提供细粒度的流程操作能力。

### callParams

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| script | String | **是** | 流程脚本内容 |
| flowInstId | String | **是** | 流程实例 ID |
| nodeInstId | String | **是** | 节点实例 ID |
| userCode | String | 否 | 操作用户代码，默认当前用户 |
| unitCode | String | 否 | 操作用户机构，优先取参数值，其次取节点机构，最后取流程机构 |
| variables | list-as-map | 否 | 流程节点变量 |
| globalVariables | list-as-map | 否 | 流程全局变量 |
| workTeam | list-as-map | 否 | 办件角色分配 |
| flowOrganize | list-as-map | 否 | 流程机构分配 |
| optParams | list-as-map | 否 | 其他运行参数 |

### 流程脚本支持的指令

脚本通过 `FlowScriptRuntime.runFlowScript()` 执行，支持以下指令：

| 指令 | 说明 |
|------|------|
| setValue | 设置节点上下文变量 |
| saveValue | 保存节点变量到数据库 |
| saveGlobalValue | 保存流程全局变量 |
| saveSuperValue | 保存父节点变量 |
| saveParentValue | 保存父流程变量 |
| setNextOptUser | 设置下一步操作人员 |
| closeNodes | 关闭指定节点 |
| closeAllIsolatedNodes | 关闭所有游离节点 |
| closeAllOtherNodes | 关闭除当前分支外的其他分支节点 |
| deleteFlowWorkTeam | 删除办件角色 |
| assignFlowWorkTeam | 分配办件角色 |
| deleteFlowOrganize | 删除流程机构 |
| assignFlowOrganize | 分配流程机构 |
| runIf | 条件执行 |

### 示例

```json
{
  "id": "flowScript_001",
  "type": "flowScript",
  "name": "设置流程变量并指定下一步处理人",
  "callParams": {
    "script": "setValue('idea', 'T'); saveValue('idea'); setNextOptUser('user002');",
    "flowInstId": {
      "__type__": "template",
      "value": "${flowInstId}"
    },
    "nodeInstId": {
      "__type__": "template",
      "value": "${nodeInstId}"
    },
    "userCode": {
      "__type__": "template",
      "value": "=__session.userCode"
    }
  }
}
```

---

## 5.5.9 viewFlow -- 流程预览

查看流程实例的运行状态，支持节点列表和流程状态图两种视图。

### callParams

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| flowInstId | String | **是** | 流程实例 ID |
| viewType | String | **是** | 查看类型，见下表 |

| viewType 值 | 说明 | 返回数据 |
|-------------|------|----------|
| nodeList | 返回所有已办和在办节点列表（时序图数据） | `List<NodeInstance>` |
| flowGraph | 返回流程状态图数据（含节点和流程图 JSON） | 由当前FlowDiagramProjectionService生成 |

### 示例

```json
{
  "id": "viewFlow_001",
  "type": "viewFlow",
  "name": "查看流程状态图",
  "callParams": {
    "flowInstId": {
      "__type__": "template",
      "value": "${flowInstId}"
    },
    "viewType": "flowGraph"
  }
}
```

---

## 综合应用：请假审批完整 OptFlow 示例

以下是一个完整的请假申请 OptFlow 示例，演示如何将多个工作流组件组合使用：

```
start -> map(准备流程参数) -> createFlow(创建流程) -> map(提取节点实例ID) 
     -> submitFlow(提交到审批环节) -> results(返回流程信息)
```

1. **map 节点**：从请求参数和数据库查询结果中提取创建流程所需的参数
2. **createFlow 节点**：调用 当前工作流服务的 createInstance 语义 创建请假审批流程
3. **assignment 节点**：从 createFlow 返回的 FlowInstance 中提取首节点实例 ID
4. **submitFlow 节点**：提交首节点，流程进入审批环节
5. **results 节点**：返回流程实例 ID 和下一步节点信息给前端
