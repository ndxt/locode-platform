# M1 诊断契约与错误码表（ONT-M1-003）

## 2026-09-10 收尾新增与实现口径

| 代码 | 级别 | 含义 |
| --- | --- | --- |
| ONT-SCH-101 | error | canonical JSON Schema 校验失败，采用 networknt Draft 2020-12，path 为 instanceLocation |
| ONT-VER-303 | error | 旧身份发布历史尚未迁移，拒绝创建分叉历史（302 仍保留原含义） |
| ONT-SEC-502 | error | 来源引用不属于当前应用/模块授权范围 |
| ONT-PUB-601 | error | 发布门禁失败，包括未确认 inferred；诊断集合保留各项具体原因 |
| ONT-PUB-602 | warning/阻止发布 | 当前 warning 尚未人工确认；响应含诊断集合，携带 confirmWarnings=true 复核确认后重发即可 |

范围访问拒绝返回统一 403，不泄露目标存在性。确认回执及迁移协议见 [收尾契约](../ontology-closeout-api-and-migration.md)。

> 任务：ONT-M1-003 定义诊断和错误码
> 状态：待评审（初稿 2026-09-08）
> 关联：[ontology-schema-v1.json](../../../../locode-platform-core/src/main/resources/ontology/ontology-schema-v1.json)、[m0/metrics-and-quality-gates.md](../m0/metrics-and-quality-gates.md) §3.1 发布门禁、Ontology Studio 诊断栏（M0.1 效果图）

## 1. 诊断 DTO

后端、MCP 和前端对同一诊断显示相同的 `code`/`path`，禁止各自翻译。

```json
{
  "severity": "error",
  "code": "ONT-SEM-023",
  "path": "objects.orderItem",
  "message": "缺少稳定业务键（对象必须声明 id 属性）",
  "source": { "kind": "validator", "name": "SemanticGraphValidator" },
  "related": [{ "kind": "table", "id": "T_ORDER_ITEM" }],
  "suggestions": [
    {
      "label": "以主键列 ITEM_ID 作为业务键",
      "autofix": "add-key-property",
      "params": { "object": "orderItem", "column": "ITEM_ID" }
    }
  ]
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| severity | `error` / `warning` / `info` | error 阻断发布；warning 需人工确认后可发布（确认留痕）；info 仅提示 |
| code | string | 稳定错误码，格式 `ONT-{族}-{序号}`，定稿后不复用、不改义 |
| path | string | 定义内 JSON 路径（`objects.order.properties.status`），前端点击可跳转定位 |
| message | string | 中文描述，可含来源名称 |
| source | object | 产生诊断的校验器（kind=validator/schema/drift/policy/ci，name=校验器名） |
| related | array | 关联来源工件（可选，多个），如 `{kind:"table",id:"T_ORDER"}`、`{kind:"dde-api",id:"API_X"}` |
| suggestions | array | 修复建议（可选，多个）；`autofix` 为登记的自动修复动作 ID，存在时前端显示"自动修复"按钮 |

## 2. 错误码族

| 族 | 号段 | 覆盖 | 主要校验器 |
| --- | --- | --- | --- |
| ONT-NAME | 0xx | 命名与描述规范 | DefinitionSchemaValidator |
| ONT-SEM | 0xx | 语义图：键、重复定义、冲突、引用健康 | SemanticGraphValidator |
| ONT-SCH | 1xx | JSON Schema 结构校验（后端 networknt Draft 2020-12） | DefinitionSchemaValidator |
| ONT-BIND | 1xx | 来源绑定漂移（来源仍存但内容变化，stale） | DriftDetector |
| ONT-REF | 2xx | 引用悬空（本体内引用、实现工件已删除，broken） | ReferenceValidator |
| ONT-POL | 0xx | 权限与安全配置 | PolicyValidator |
| ONT-VER | 3xx | 版本与依赖 | OntologyManager / DependencyValidator |
| ONT-IMPL | 4xx | 实现契约（参数/返回/状态字段匹配） | ImplementationValidator |
| ONT-SEC | 5xx | 禁止内容（SQL/脚本/凭据/未登记函数） | DefinitionSchemaValidator / PolicyValidator |

约定：号段按族固定，不连号使用、预留扩展空间；同一问题只产出一个 code；诊断可关联多个 related 和多个 suggestions。

## 3. 错误码表（v1 首批）

| code | severity | message 模板 | 自动修复 | 说明 |
| --- | --- | --- | --- | --- |
| ONT-NAME-001 | info | 建议为 {element} 补充中文描述 | — | 命名规范 |
| ONT-NAME-002 | info | 语义 ID {id} 建议改用 slug 形式 | — | 可读性 |
| ONT-SEM-001 | error | 重复定义：{element} 与 {other} 指向同一业务对象（含同义词命中） | — | ONT-EXT-002 冲突检测 |
| ONT-SEM-002 | error | 跨模块命名冲突：{id} 在 {module} 已定义为不同语义 | — | ONT-EXT-002 |
| ONT-SEM-003 | error | 属性语义矛盾：{property} 在多处绑定冲突来源或类型不一致 | — | ONT-EXT-002 |
| ONT-SEM-023 | error | 缺少稳定业务键（对象必须声明 id 属性） | `add-key-property` | 效果图已用 |
| ONT-SEM-102 | warning | {element} 未被任何动作或投影引用（纸上建模预警） | — | 对应 §17.1 指标 |
| ONT-SEM-103 | warning | inferred 元素未经用户确认 | `mark-reviewed` | 发布检查以 error 级别报出 |
| ONT-SEM-104 | info | 生命周期状态 {state} 没有后继转换；如为终态可忽略 | — | 状态死路提示，不阻断发布 |
| ONT-SEM-105 | info | 生命周期存在状态环 {cycle}；如业务允许循环可忽略 | — | 状态环提示，不阻断发布 |
| ONT-SEM-106 | warning | 生命周期状态 {state} 或状态字段未在对象/流程中正确声明 | — | 跨工件状态一致性提示 |
| ONT-SCH-101 | error | 结构校验失败：{ajvPath} {ajvMessage} | — | 后端 networknt 错误映射，path 用 instanceLocation |
| ONT-BIND-110 | warning | 来源 {table}.{column} 类型已变更（stale） | `sync-binding-hash` | 效果图已用 |
| ONT-BIND-111 | warning | 来源 {artifact} 内容 hash 与绑定不一致（stale） | `sync-binding-hash` | 漂移检测 |
| ONT-BIND-120 | info | 需求段落 {sectionId} 内容已变化，请复核 | `sync-requirement-hash` | 需求溯源（ADR-9：提示级，不阻断） |
| ONT-BIND-121 | warning | 需求引用 {sectionId} 匹配失败（锚点与标题均失效），请重新绑定 | — | 需求溯源 |
| ONT-REF-201 | error | 引用的 {artifactType} {artifactId} 已删除（broken） | `remove-dangling-implementation`（降级为 manual 绑定） | 效果图已用 |
| ONT-REF-202 | error | 悬空引用：{path} 指向不存在的 {targetKind} {targetId} | `remove-dangling-ref` | link.from/to、transition.action、enumRef、functionRef、policyRef、group |
| ONT-REF-203 | warning | {path} 引用了 inferred 状态的元素 {targetId} | — | 发布检查升为 error |
| ONT-POL-031 | warning | {risk} 级动作缺少确认配置（confirmation） | `set-confirmation-required` | 效果图已用 |
| ONT-POL-032 | error | irreversible-write 动作 {action} 不允许标记 executable | — | m0 权限矩阵硬性规则 |
| ONT-POL-033 | warning | 敏感属性 {property}（hide）出现在投影或 AI 上下文中 | `remove-from-projection` | 防泄露 |
| ONT-POL-034 | error | {risk} 级动作 {action} 缺少策略锚点或审计 | — | 高风险动作发布门禁 |
| ONT-POL-035 | warning | {risk} 级动作 {action} 未声明幂等键 | `add-idempotency-key` | 防止重复确认/执行 |
| ONT-VER-301 | error | 保存冲突：baseVersion {base} 落后于当前 {current} | — | 乐观并发 |
| ONT-VER-302 | warning | 来源工件版本变化：{artifact} {oldVer} → {newVer} | `accept-dependency-version` | 依赖版本治理 |
| ONT-IMPL-401 | error | 动作参数与实现 {optApiId} 的参数契约不匹配：{detail} | — | DDE 契约对账 |
| ONT-IMPL-402 | error | 生命周期状态属性 {property} 在流程 {flowCode} 中无对应字段 | — | 流程状态字段对账 |
| ONT-IMPL-403 | error | 只读动作不得声明写入型 effect（{kind}） | — | 防止 query/read 动作产生隐式写入 |
| ONT-IMPL-405 | error | Function {id} 的实现类型或实现引用无效 | — | Function 实现目录对账 |
| ONT-IMPL-406 | error | 工作流 {flowCode} 的固定版本 {version} 不存在 | — | 流程版本对账 |
| ONT-SEC-501 | error | 定义包含禁止内容：{kind}（原始 SQL/任意脚本/凭据/未登记函数/无边界数据源） | — | §6.1 禁止字段 |

## 4. 自动修复动作注册表

`autofix` 只允许登记值，校验器不得自由发挥；自动修复只改草稿、写操作日志，修复后重新校验：

| autofix | 适用 code | 动作 | 风险 |
| --- | --- | --- | --- |
| `add-key-property` | ONT-SEM-023 | 以来源表主键列补 key.properties | 低 |
| `sync-binding-hash` | ONT-BIND-110/111 | 展示并接受来源快照差异；保留业务确认状态，语义变化需重新评审 | 中（需展示差异） |
| `sync-requirement-hash` | ONT-BIND-120 | 接受需求段落当前 hash；不自动确认业务语义，记录复核意见 | 低（提示级） |
| `remove-dangling-ref` | ONT-REF-202 | 删除悬空引用字段 | 中 |
| `remove-dangling-implementation` | ONT-REF-201 | 提出解除绑定差异并标记不可执行；不能通过降级 manual 绕过原发布/执行条件 | 中 |
| `set-confirmation-required` | ONT-POL-031 | confirmation 置 required | 低 |
| `remove-from-projection` | ONT-POL-033 | 从投影/上下文移除敏感属性 | 低 |
| `add-idempotency-key` | ONT-POL-035 | 提出含本次业务操作标识、作用域及参数摘要的幂等方案；禁止对象键+动作 ID 永久去重 | 中 |
| `accept-dependency-version` | ONT-VER-302 | 接受新依赖版本并重算 dependencyHash | 中 |
| `mark-reviewed` | ONT-SEM-103 | 对明确选定且证据一致的范围逐项确认，绑定定义 hash、确认人和理由；禁止仅凭批量弹窗确认全部候选 | 高 |

## 5. 前端渲染约定（与 M0.1 效果图诊断栏一致）

1. 诊断行：`severity 圆点 + code + path + message + 操作按钮`；path 紫色等宽字体、点击跳转定位到元素；
2. 排序 error → warning → info，同 severity 按 code；头部汇总计数与"一键修复"（仅批量执行经预览选定、无语义判断的修复；身份/关系/确认不纳入一键处理）；
3. 有 autofix 的显示"自动修复"按钮，中/高风险修复先弹差异确认；
4. 发布对话框按门禁分组展示：error 阻断（不可发布）、warning 需逐条或批量确认（确认留痕）、info 折叠；
5. MCP 返回与 Studio 展示使用同一 DTO JSON，不做二次封装。

## 6. 验收（对应任务验收标准）

- [x] 后端、MCP 和前端对同一错误显示相同 code/path（DTO 与错误码表即契约，M2 校验器实现时按表输出）。
