# 03 工件 JSON 共同元模型

> 对应架构文档（[architecture.md](./architecture.md)）§10 细化项 3。
> 目标：归纳四类工件 JSON 的共同骨架，识别可成为本体层"业务对象、关系、动作、
> 约束"候选的字段，为本体建设（`document/model-design`）提供输入。
> 事实来源：`document/shenbi/Description/templates/` 模板、skills 契约、后端 PO。
> 标注【待核实】的条目待代码/Schema 复核。

## 1. 四类工件 JSON 现状

| 工件 | JSON 载体 | 结构要点 | 模板/契约 |
| --- | --- | --- | --- |
| 表结构 | 模块 `tableDesignJson` / `.db.json` | 表、列（物理名 + propertyName 运行键 + 中文名/注释）、关系、视图 SQL | `templates/tableStore-struct.json`、`prompt/tableDesignJson.md` |
| 页面 | PageSchema（`.page.json`） | SchemaNode 树、组件 props、数据源与动作链、paramsSchema、context schema | `locode-page` skill references、`@shenbi/schema` |
| 业务 API | `dataOptDescJson`（节点图）+ `extProps`（路由/参数/缓存/日志）+ `schemaProps`（Gateway 编辑文档） | DataOptStep/OptNode/LinkEdge 有向图；节点引用表/API/流程 | `templates/optFlowExample.json`、`optNodeSpecification.json`、gateway-contracts |
| 工作流 | `flowJsonDesc` | nodeList + transList + firstNodeId + 流程级 attrs；节点引用页面（PageBinding）与 DDE API | `templates/workflowSpecification.json`、`workflowExample.json` |

## 2. 共同骨架（候选元模型）

四类工件已隐式共享以下骨架，可作为统一元模型的起点：

```text
Artifact
  identity      : id / code / name / 中文描述
  ownership     : topUnit / applicationId / moduleId
  lifecycle     : 草稿(版本0/草稿表) → 校验 → 发布(正版本/正式表) → 运行
  references    : 指向其他工件 id 的引用集合（见 01 文档第 2 节）
  validation    : 定义级校验（Schema/图校验/编译校验）与诊断输出
  payload       : 领域特有的主体 JSON（表列/页面树/节点图/流程图）
```

差异点（统一元模型必须显式建模，而不是抹平）：

| 维度 | 表 | 页面 | API | 流程 |
| --- | --- | --- | --- | --- |
| 发布副作用 | 真实 DDL（最重，需审批/日志） | 复制草稿（轻） | 复制 + 路由刷新（轻） | 版本复制 + 图校验 + 在办迁移（中） |
| 版本语义 | 状态机（未发布/待发布/已发布）+ 发布日志 | 草稿/正式同 id 两条记录 | 同左 | 版本号序列 + 实例锁定版本 |
| 回滚 | 受 DDL 限制（破坏性变更不可逆） | 重发旧版即可 | 同左 | 旧版本失效但实例可迁移 |

## 3. 本体层候选字段

按本体概念（对象/属性/关系/动作/状态/约束/策略）从现有工件中识别候选：

| 本体概念 | 候选来源 | 说明 |
| --- | --- | --- |
| 业务对象（Object Type） | 表的中文名/注释 + 页面表单/详情的字段绑定 | 表回答"数据在哪"，对象身份需要人工/AI 标注一层业务语义 |
| 属性（Property） | MetaColumn（类型、必填、字典、脱敏标记）+ propertyName | 已有最完整的技术事实源 |
| 关系（Link Type） | MetaRelation（数据库关系）+ 跨工件引用边（01 文档） | 数据库关系不等于业务关系，需语义层标注 |
| 动作（Action Type） | DDE API（路由、方法、参数、写操作）+ 审批动作（同意/拒绝/驳回宏） | DDE API 是动作的执行实现；动作的业务命名与前置条件需补充 |
| 状态/生命周期 | 工作流节点/阶段定义 + 业务状态字段（字典） | 流程是状态机的一种实现 |
| 约束（Constraint） | 校验规则、`check` 算子、表字段约束 | 分散，需归集到对象/动作上 |
| 策略（Policy） | RolePower（操作权限）、OptDataScope（行权限）、MetaColumn.accessType、脱敏 | 02 文档七层权限中动作相关的子集 |

## 4. 结论与下一步

1. 四类工件的共同骨架足以支撑一个**轻量统一元模型**（identity/ownership/lifecycle/
   references/validation/payload 六段式），建议先以 JSON Schema 草案落地，
   不改动任何现有存储；
2. 本体候选字段的现实路径是"**标注 + 引用**"而非"抽取重写"：本体定义引用现有
   工件 id，语义层只保存业务命名、关系语义、动作契约与策略摘要——与 ontology
   方案"本体通过引用和投影连接工件"一致；
3. 下一步交付物：`artifact-common-metamodel.schema.json` 草案 + 一份用真实模块
   （建议试点"申请/审批"类）填写的本体候选清单样例；
4. 【待核实】页面 paramsSchema / context schema 与 API extProps.params 之间的类型
   映射规则需要单独核对，它是"对象属性 → 动作参数"投影的关键细节。
