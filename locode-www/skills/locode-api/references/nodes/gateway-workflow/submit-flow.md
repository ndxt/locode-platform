# 提交流程

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SubmitFlow`
- kind: `submit-flow`
- nodeType: `submit-flow`
- category: `gateway-workflow`
- description: 提交流程实例

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-workflow/submit-flow.md).

## Config Props

- `nodeInstId`: string; required; expression; default==; setter=expression - 待提交的流程节点，必填
- `nodeOptTag`: string; expression; default==; setter=expression - 节点操作标签，非必填，仅用于待办查询
- `nodeOptDesc`: string; expression; default==; setter=expression - 节点操作描述，非必填, 仅用于待办查询
- `approvalResult`: enum; enum=agree | agree2 | reject - 审批结果，非必填；非空时校验并映射到节点操作标签
- `approvalOpinion`: string; expression; default==; setter=expression - 审批意见，非必填；非空时映射到节点操作描述
- `nextApprover`: string; expression; default==; setter=expression - 自由链（approve.mode=F）后加签的下一审批人，非必填
- `rejectAction`: enum; enum=toStart - 驳回动作，非必填；审批拒绝时覆盖节点拒绝策略直接驳回到发起人
- `flowOptTag`: string; expression; default==; setter=expression - 业务标签，用于查询，非必填
- `flowOptName`: string; expression; default==; setter=expression - 业务名称，用于显示在待办列表中，非必填
- `unitCode`: string; expression; default==; setter=expression - 业务所属机构、单位，非必填
- `userCode`: string; required; expression; default==; setter=expression - 本次提交的实际办理人员，必填；取自合法办理上下文，不是固定的流程创建人
- `grantorUser`: string; expression; default==; setter=expression - 授权用户 userCode，非必填
- `variables`: object; default={}; setter=mapTable, valueKinds=constant|template - 流程变量
- `globalVariables`: object; default={}; setter=mapTable, valueKinds=constant|template - 流程全局变量
- `workTeam`: object; default={}; setter=mapTable, valueKinds=constant|template - 办件角色人员
- `flowOrganize`: object; default={}; setter=mapTable, valueKinds=constant|template - 流程机构角色
- `optParams`: object; default={}; setter=mapTable, valueKinds=constant|template - 其他操作参数
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 执行输入; any - 确定执行先后；nodeInstId 等业务参数从 config 读取

### Outputs

- `nextNodeInstIds`: 下一节点实例 ID 列表; array - 正常提交的数据集直接为下一节点实例 ID 的 List<String>；端口不增加包装字段
