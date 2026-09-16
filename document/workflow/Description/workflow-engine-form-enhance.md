# 工作流引擎与页面引擎衔接（表单增强）方案

> 编写日期：2026-08-19；2026-09-16 状态同步。工作流引擎表单能力增强的设计方案，背景见
> `workflow-engine-overview.md` §5/§6（"表单：无概念"与业务交互专题）。
> 基于对页面引擎（`page` 后端 + `@shenbi/schema`/`@shenbi/engine` 前端）与两引擎
> 衔接点的全量代码调研，所有关键结论附代码证据。供后续改进实施使用。
> **实施状态（2026-09-16 核实）**：Phase 1（P1-1~P1-7）与 Phase 2（P2-1~P2-5）已落地
> （2026-08-19/20，见 §4/§4.5 执行记录）；P2-6 经调研推迟；Phase 3 未实施（仅 P3-2 的
> 桥接器 viewMode 分支就绪但调用方未接入）。2026-08-27 审批模式落地后新增审批侧衔接
> 资产，见 §4.6。

---

## 1. 背景与设计原则

**问题**：工作流引擎相对独立、无表单概念——业务交互节点的 `NodeInfo.optCode` 仅以"约定注释"指向页面 ID，`optParam` 是无类型自由文本；待办→业务页面的跳转链路从未接通。

**平台已有条件**：locode 有完善的页面（含表单）编辑引擎——页面是四类工件之一，具备草稿/发布、PC/移动双端、组件树+动作链+数据源的运行时模型。**设计初衷是两条引擎相对独立**，本方案的目标是借助页面引擎补齐工作流的表单能力，同时不破坏这一独立性。

**独立性原则（红线）**：

1. **后端零依赖**：工作流 Java 代码不 import `page` 包任何类，页面代码不 import `workflow` 包任何类。两引擎之间只共享三样东西：
   - **页面 ID 字符串**（pageId = 前端 VFS 文件节点 ID，`useWorkspaceHost.ts:1373-1402` 产出，已是 `optCode` 的现值）；
   - **任务上下文 URL 协议**（标准参数名约定，见 §3.2）；
   - **DDE API 契约**（页面 → 工作流的调用已走 `callGateway` → `/dde/run/{apiId}`，这条通道健康且与本方案无冲突）。
2. **页面是可替换渲染器**：工作流只声明"这个节点的任务在 pageId 页面办理、带这些参数"，不关心页面内部如何渲染表单、如何提交——页面删了换成外部 URL 也不影响引擎运转。
3. **桥接资产前端化**：所有"让两条引擎碰面"的代码（配置器、跳转器、提交模板、待办组件）放在**前端工作流资产域**（`editor-plugins/workflow` 与新的运行时资产包），以可插拔 preset/组件形式存在，不进两条引擎的核心。

---

## 2. 现状调研结论

> 时点说明：以下调研结论反映 **2026-08-19** 代码状态。§2.2 列出的 4 处隐性 bug 已由
> Phase 1 全部修复（见 §4.5），连通图中的"断"点已接通——当前交互机制全景以
> `workflow-engine-overview.md` §6.1 为准，本节保留原始调研细节供追溯。

### 2.1 页面引擎能力（可直接复用的地基）

| 能力 | 证据 | 对工作流的意义 |
| --- | --- | --- |
| 稳定页面标识：`pageId` 主键贯穿草稿/发布/运行时（草稿发布同 ID 双表） | `PageDraft`/`PageDefine.java`；`synced-vfs.ts:8596`；`PageDefineManagerImpl:30-37` | optCode 现在存的正是它，无需换标识体系 |
| 运行时 URL：`/app/{appId}/page/{pageId}`（或 `/page/{pageId}` 直连） | `runtime-router.ts:90-96`、`App.tsx:142-188` | 待办跳转 URL 规则现成 |
| **URL query → 页面 params 自动注入**：除保留键（pageId/applicationId/token/unit）外全部 query 进入 `params.*`，可立即用于表达式/数据源/动作 | `App.tsx:374-397` → `RuntimePageView.tsx:146-161` → `page-runtime.ts:54-59` | **任务上下文传参的现成通道**——跳转 URL 带 `nodeInstId=xx` 页面即得 `{{ params.nodeInstId }}` |
| 页面入参声明：`params`（默认值）+ `paramsSchema`（类型）+ 编辑器"页面参数"面板 + Mock 调试 | `page.ts:86-87`、`PagePanel.tsx`、`PageDebugParamsModal.tsx` | 参数映射配置的类型依据 |
| PC/移动双端：`appPageDefinition` + definition 接口按 UA 自动切换 | `PageController.java:226-231` | 待办跳转自动适配移动办公 |
| 页面调 DDE API：数据源（auto/deps/参数模板）与 `callGateway` → `/dde/run/{apiId}`（带 token） | `datasource.ts(engine):74-322`、`action-executor.ts:1620-1811`、`runtime-api.ts:307-330` | 页面→工作流提交链已通（submitFlow 类 Gateway 契约已存在） |
| 表单：Form/Form.Item 组件契约 + form 实例按节点 ID 注册 + `validate`（产出 values）/`setFormField`（回填）/`resetForm` 动作 + `initialValues` 表达式 | `contracts/page/data-entry/form*.ts`、`node-renderer.tsx:467-510`、`action-executor.ts:1305-1347,1860-1869` | 回显+校验+提交的表单闭环 |
| 页面间跳转传参：`navigate {pageId, params}` 对象目标、`Model` 组件嵌子页传参 | `runtime-router.ts:116-158`、`model.tsx:19-33` | 多环节业务向导可用 |
| IDE 打开运行时页面命令：`workspace.openRuntimeResource`（按 fileId 带参数开新页） | `apps/preview/App.tsx:1869`，插件可经 `getPluginCommandAccess` 调用 | 编辑器内待办→页面最短通道 |

### 2.2 两引擎衔接现状（连通图）

```
【设计时，通一半】
workflow 插件 C 节点 ──FlowBusinessField(source=page)──> VFS 页面列表 → optCode=页面fileId
   optParam=自由文本（无类型、无校验、与页面 paramsSchema 脱节）

【运行时-出（工作流→页面），断】
NodeInfo.optCode ──> optParamsJson{optApiId=optCode, optParam}（唯一活出口）
   ├─ REST /flow/manager/instance/{id}/nodeList ──> 前端 ✗ 零消费
   └─ DDE viewFlow(nodeList) ──> 页面可拿 ──> ✗ 无消费方
UserTask 待办行 ──> ✗ optApiId 因 SQL 列名(OPT_CODE)与字段名不匹配恒为 null
UserTask.getNodeOptUrl ──> ✗ 死代码

【运行时-入（页面→工作流），通】
页面 callGateway(gatewayFileId) ──> DDE API ──> submitFlow/taskList 等组件 ──> 引擎 ✅

【页面打开链，通但未与工作流连接】
IDE: workspace.openRuntimeResource；运行时: navigate{pageId,params}；URL query→params ✅
```

**调研中发现的隐性 bug（实施前应先修）**：

1. `UserTask.optApiId` 恒为 null：待办 SQL 投影列 `c.OPT_CODE`（`UserTaskListDao.java:97-107`）无法映射到 UserTask 的 `optApiId` 字段名——**待办行的页面绑定信息实际全部丢失**。
2. 坏列引用：`NodeInstanceDao.java:66,223,242,299` 与 `FlowInstanceDao.java:56-57` 的 SQL 引用不存在的 `OPT_API_ID` 列（DDL 只有 `OPT_CODE`），`/flow/manager/nodeInstances` 等查询对当前库结构是坏的。
3. `#{session.userCode}` 写法误导：契约文档/fixture 中推荐了该写法，但 DDE 的会话用户唯一标识是 `__session_user`（`ConstantValue.SESSION_DATA_TAG`，stackData 通道——`BizModel.getDataSet` 对双下划线名自动回落 `getStackData`，`DoApiController`/`RunOptApiImpl`/模块调用链均已写入 UserInfo），`#{session.userCode}` 实际取值为 null。P1-3 已将全部误导引用的标识统一为 `__session_user`。注意 `#{...}` 定界符本身也无法转换：`JSONTransformer` 中 `#` 前缀是 JSONPath 提取而非模板，模板写法为 `{var}`（`$` 可省略）或 `=expr`；且 `list-as-map` 条目只有 `template` 字段才经 `JSONTransformer` 转换（`value` 为普通字符串时原样返回），正确写法为 `{ "key": "userCode", "template": "{__session_user.userCode}" }`。
4. `getNodeOptUrl()`（`UserTask.java:83-100`）死代码且返回 JSON 非 URL。

### 2.3 一句话诊断

页面引擎的地基**完全够用**（标识/URL/传参/表单/提交链全部现成）；工作流侧的断点全部集中在**"约定未升级为契约"**——绑定无类型、无校验、无标准出参、无前端消费。

---

## 3. 总体设计：三层桥接契约

两条引擎只通过以下三层契约衔接（全部是数据约定，不是代码依赖）：

### 3.1 第一层：节点页面绑定契约（PageBinding，替代裸 optCode/optParam）

C 节点（及需要页面的游离节点）的 `optParam` 字段升级为**结构化 JSON**（字段复用 `OPT_PARAM` varchar(2000)，零 DDL）：

```json
{
  "pageId": "P20260819xxxx",          // 办理页（必填，= 现在的 optCode）
  "viewPageId": "P2026yyyy",          // 查看页（可选，已办/只读场景）
  "mode": "form",                      // form 办理 / view 查看（默认 form）
  "params": [                          // 参数映射：目标页 paramsSchema 的逐项绑定
    {"name": "flowOptId",  "from": "flow", "expr": "flowOptId"},   // 流程实例业务字段
    {"name": "nodeInstId", "from": "task"},                         // 任务上下文（固定集）
    {"name": "amount",     "from": "var",   "expr": "amount"},     // 流程变量
    {"name": "bizType",    "from": "const", "expr": "purchase"}    // 常量
  ]
}
```

- **兼容策略**：`optCode` 继续存 pageId（不迁移，双字段语义解耦）；旧数据 optParam 为自由文本时按"k=v&k=v2 URL 参数"降级解析（与原 `getNodeOptUrl` 的 `splitUrlParamter` 语义一致）。D(S) 脚本、D(C) API 参数等其它 optParam 用途**不受影响**（按节点类型区分，见 §5.1）。
- **出参统一**：`optParamsJson` 与待办行的页面绑定输出统一为 `{pageId, viewPageId, mode, params, applicationId}`（在 `FlowRuntimeQueryServiceImpl` 与待办查询出口组装，后端不解析页面内容）。

> **格式定稿（Phase 1 实施时调整）**：PageBinding 内**不再重复存储 pageId**——optCode 是唯一权威，
> 出参组装时由后端合并（`PageBindingSupport.buildBindingOutput`），避免两处不一致。即 optParam 实际
> 格式为 `{viewPageId?, mode?, params:[{name, from, expr}]}`（全空时 optParam 为空字符串）。

### 3.2 第二层：任务上下文 URL 协议（跳转标准）

待办/节点 → 页面的跳转 URL 由**前端桥接器**统一组装（唯一实现，替代各处手拼）：

```
/app/{applicationId}/page/{pageId}?nodeInstId=..&flowInstId=..&userCode=..&taskId=..&<{params 映射求值结果}>
```

- **标准上下文参数集**（保留名，任何绑定不得占用）：`nodeInstId`、`flowInstId`、`userCode`（当前办理人）、`grantor`（代办时委托人）、`taskId`。它们自动成为页面 `params.*`（页面引擎现成机制），页面表单/数据源即可用 `{{ params.nodeInstId }}` 取业务数据、提交给 submitFlow API。
- `params` 映射的求值发生在**前端桥接器**（从待办行/节点记录的既有字段取值），后端不参与 URL 组装——保持工作流后端对页面零感知。
- 页面提交后返回待办：页面动作 `navigate {pageId: 待办页}` 或 `history.back()`，均为页面引擎现成能力。

### 3.3 第三层：提交契约（页面 → 工作流，已有，模板化）

页面的提交链 = 现有动作编排的**模板化**（不新增引擎动作类型）：

```
onLoad:  数据源 fetch(业务数据, params.flowOptId/nodeInstId) → setFormField 回显
提交:    validate(formRef) → callGateway(gatewayFileId=submitFlow包装API,
         data={{ ...values, nodeInstId: params.nodeInstId, userCode: params.userCode }})
         → onSuccess: message + navigate(返回待办)
```

由工作流前端资产包提供**页面模板（preset）**："工作流办理页"脚手架一键生成上述结构（表单字段由业务表元数据或页面作者自定），页面引擎只当它是普通页面——**不修改 engine/schema 核心**。

---

## 4. 分阶段实施

### Phase 1：接通（修断点，零 DDL，工作量小）

| # | 事项 | 位置 | 说明 |
| --- | --- | --- | --- |
| P1-1 | 修待办页面绑定丢失 bug：SQL 投影 `c.OPT_CODE as OPT_API_ID`（或 UserTask 字段改名 optCode） | `UserTaskListDao.java:97-107` | 使待办行带回页面绑定 |
| P1-2 | 修坏列引用 `OPT_API_ID` → `OPT_CODE`（含顺手核对 `/flow/manager/nodeInstances` 查询可用性） | `NodeInstanceDao.java:66,223,242,299`、`FlowInstanceDao.java:56-57` | 对当前 DDL 是坏的 |
| P1-3 | DDE 会话模板注入：API 执行入口 `bizModel.putDataSet("session", 当前用户/机构简要结构)`（一行，或属性开关） | `RunOptApiImpl` 调用链 | 让契约文档中的 `#{session.userCode}` 真正可用 |
| P1-4 | 统一页面绑定出参：`optParamsJson` 改为 `{pageId, params, applicationId, mode}` 结构（P1-1/P1-4 同步 DDE viewFlow nodeList） | `FlowRuntimeQueryServiceImpl:97-116` | 前端消费的统一数据源 |
| P1-5 | **前端桥接器 v1**：新增 `openTaskPage(record)` 工具（运行时 `buildRuntimePagePath` + 标准上下文参数；IDE 内走 `workspace.openRuntimeResource`），并在工作流插件实例大纲/待办行点击接入；工作流插件命令表加 `locode.flow.openNodePage` | `editor-plugins/workflow`、`admin-command-bindings.ts` | 死通道变活的最小改动 |
| P1-6 | 删除 `UserTask.getNodeOptUrl` 死代码（跳转职责归前端桥接器） | `UserTask.java:83-100` | 职责明确化 |
| P1-7 | optParam 格式约定收窄：C 节点 optParam 校验"URL 参数格式或 JSON"（`flow-validation.ts`），配置面板加格式提示 | workflow 插件 | 为 Phase 2 铺路 |

验收：在实例视图中点击一个绑定了页面的活动节点，能在 IDE/运行时打开对应页面且页面拿到 `params.nodeInstId`；待办行带回 pageId。

### Phase 2：契约化（结构化绑定 + 编辑器升级）

| # | 事项 | 说明 |
| --- | --- | --- |
| P2-1 | PageBinding JSON schema 定稿（§3.1）+ 后端发布校验：JSON 可解析、pageId 格式合法（存在性校验在后端需跨工件查询——**建议校验放前端**，后端只做格式校验，维持零依赖） | `FlowDefineImpl.checkFlowDef` + 前端 flow-validation |
| P2-2 | 编辑器"C 节点页面绑定"升级：选页面后**读取目标页 paramsSchema**（前端 VFS 可得，`page-draft-payload.ts` 结构）渲染参数映射表（name/from/expr），产出 PageBinding JSON | `FlowNodeConfigPanel.tsx`、新组件 `FlowPageBindingField` |
| P2-3 | 前端桥接器 v2：按 PageBinding.params 求值（from=task/flow/var/const）拼跳转参数；未结构化的旧绑定降级为 URL 参数透传 | 与 P1-5 同一实现升级 |
| P2-4 | 页面模板 preset："工作流办理页"（表单+回显+提交+返回动作链）与"工作流查看页"（只读）脚手架 | 工作流前端资产包（页面模板库，非 engine 改动） |
| P2-5 | 发布诊断：流程发布时前端检查所有绑定页面存在且已发布、params 映射与 paramsSchema 匹配，产出警告清单（不阻断） | workflow 插件保存/发布校验链 |
| P2-6（推迟） | 待办列表页面组件——**经调研机制不具备已推迟**（materials 空壳、组件注册表硬编码），短期走"page 文件 + Model 嵌入"路线（见下方执行记录） | 组件库（materials/页面组件包） |

**Phase 2 执行记录（2026-08-20）**：P2-1/P2-2/P2-3/P2-5 完成，P2-4 调整实现形态，P2-6 经调研推迟。验证：core 662/662、workflow 插件 69/69、tsc 通过。

| 项 | 落地内容 |
| --- | --- |
| P2-1 | `PageBindingSupport.validateFormat`（非法 JSON/params 缺 name 报错，空值与旧格式放行）+ `FlowDefineImpl.checkFlowDef` C 节点接入（i18n key workflow.611.node_bad_page_binding）；存在性校验留在前端（维持零依赖） |
| P2-2 | `FlowPageBindingField` 参数映射表升级：参数名 AutoComplete 下拉来自目标页 `paramsSchema`（`filesystem.readFile` 读完整 PageSchema 顶层——调研确认 VFS 层持有完整 Schema，拆分只在后端 wire format）；from 三源（const 常量输入 / task 标准上下文下拉 / flow 流程实例字段下拉），切换来源清空 expr；参数名未在目标页声明时行内警告 |
| P2-3 | 出参 params 升级为映射数组 `[{name, from, expr}]`（保留 from；P1 的 map 形态前端两态兼容）；桥接器 `buildTaskContextQuery` 按 from 求值——task 取节点/待办记录、flow 取流程实例记录（缺省时自动经 listInstances 按 flowInstId 补查）、const 透传；var 留待 Phase 3（§6 决策 1） |
| P2-4（调整） | 不做独立"页面模板库"（调研：新建页面无模板机制，需新建 UI），改为 **FlowPageBindingField 内置"生成工作流办理页"脚手架**：经 `filesystem.createFile(name,'page',content)` 创建含任务上下文参数声明 + 表单骨架 + validate→callGateway→返回动作链的页面并自动回填 optCode——底层通道（createFile 支持传 content）现成，零宿主改动 |
| P2-5 | `FlowBusinessField` 存在性即时诊断：当前引用不在工作区文件列表时警告"可能已被删除（外部引用请忽略）"（不阻断，兼容跨应用引用）；JSON 格式校验链 P1-7/P2-1 已覆盖 |
| P2-6（推迟） | 调研结论：`packages/materials` 为空壳占位包零消费者；运行时组件注册表（`runtime-component-registry.tsx`）与组件契约（`builtinContracts`）均硬编码，业务自定义组件需补三件事（registry 可注册化 / contract 外部贡献 / materials 物料协议）——**机制不具备，推迟至专项**。短期替代路线（可直接用）：**待办列表做成 page 文件 + Model 组件嵌入**（Model 契约支持页面嵌套传参，`callModuleMethod` 机制现成） |

### Phase 3：一等化（可选，按需决策）

> 2026-09-16 复核：四项均未实施。P3-2 的桥接器 viewMode 分支已就绪（`task-page-link.ts`
> 支持 `viewMode=true` 时优先打开 viewPageId），但唯一调用方 InstanceOutlinePanel 未传该
> 选项——"已办打开查看页"尚未接通。

| # | 事项 | 说明 | 状态（2026-09-16） |
| --- | --- | --- | --- |
| P3-1 | 提交动作预设 `flowSubmit`（封装 validate+callGateway+返回的**动作链模板**，仍非 engine 新动作类型） | 页面编辑器动作面板的"工作流"预设组 | 未实施（P2-4"生成工作流办理页"脚手架已覆盖主要场景） |
| P3-2 | 双页面模式：待办按 `mode`/记录状态自动选 form/view 页；已办打开 viewPage | 桥接器逻辑 | 部分：viewMode 分支已实现但调用方未接入；var 变量源求值未做 |
| P3-3 | 页面结构变更影响分析：流程发布 ↔ 页面 paramsSchema 变更的交叉诊断（页面改名/删参数时提示受影响流程） | 跨工件引用图（与本平台"工件统一模型"方向衔接，见 architecture.md §8） | 未实施（P2-5 仅有引用存在性即时诊断） |
| P3-4 | 移动端待办（appPageDefinition 双端 + 移动跳转协议） | 利用现有 UA 自适应 | 未实施 |

---

## 4.5 Phase 1 执行记录（2026-08-20）

P1-1～P1-7 全部完成，验证：后端 core 662/662（+1 出参解析用例）、前端 workflow 插件 69/69、
workflow 插件与 preview 应用 TS 类型检查通过。

| 项 | 落地内容 |
| --- | --- |
| P1-1 | `UserTaskListDao` 两处投影 `c.OPT_CODE as OPT_API_ID`——待办行恢复携带页面绑定（原恒 null） |
| P1-2 | `NodeInstanceDao` 三处过滤/投影与 `FlowInstanceDao` HQL 的 `OPT_API_ID` 坏列全部改为 `OPT_CODE`（输出列名保持 OPT_API_ID 前端兼容；HQL 改属性名 b.optCode） |
| P1-3 | 会话模板标识统一（复核后修正）：初版曾新增 "session" 数据集，属重复标识已回滚——`__session_user` 经 stackData 通道（`BizModel.getDataSet` 双下划线回落）**本就全链路可用**；改为将 `TaskListOperation` javadoc 与 taskList.json fixture 中的误导写法 `#{session.userCode}` 统一更正（会话用户唯一标识 = `__session_user`，零新增数据集）。2026-08-20 再修正：`#` 前缀在 `JSONTransformer` 中为 JSONPath 提取，`#{...}` 取不到值且 `list-as-map` 条目的 `value` 普通字符串原样返回，两处已统一改为 `"template": "{__session_user.userCode}"`（`template` 字段才经 `JSONTransformer` 转换，`{var}` 中 `$` 可省略，亦可写 `=__session_user.userCode`） |
| P1-4 | 新增 `workflow/service/utils/PageBindingSupport`（PageBinding 解析/旧格式 k=v 降级/统一出参）；`FlowRuntimeQueryServiceImpl.listFlowInstNodes` 出参改为 `{pageId, viewPageId, mode, params, applicationId, moduleId, flowCode}`（原 optApiId/optParam 裸字段废弃） |
| P1-5 | 前端桥接器 `editor-plugins/workflow/src/flow/task-page-link.ts`（extractNodePageBinding/buildTaskContextQuery/openNodeTaskPage）；`workspace.openRuntimeResource` 命令扩展 `query` 参数透传（apps/preview）；InstanceOutlinePanel 活动节点行新增"办理页面"按钮（有绑定时显示，新标签打开运行时页面） |
| P1-6 | 删除 `UserTask.getNodeOptUrl` 死代码（跳转职责归前端桥接器） |
| P1-7 | C 节点配置面板 optParam 裸文本域替换为 `FlowPageBindingField` 结构化编辑器（打开方式 form/view、查看页选择、参数键值表；旧格式兼容展示+一键转换）；`flow-validation.ts` 增加格式校验（仅"形似 JSON 但解析失败/参数缺名"报错，旧格式不阻断） |

Phase 2 前置已就绪：PageBinding 契约与统一出参已定型，参数映射表（from=task/flow/var 求值）
与 paramsSchema 联动校验在 P2-2/P2-3 落地。

### 4.6 审批模式带来的衔接增强（2026-08-27，随审批专项落地）

审批模式（路线 A，方案与实施记录见 `../process/workflow-approve-mode-plan.md`）沿
PageBinding/任务页模板这条衔接线追加了以下前端资产（全部在 `editor-plugins/workflow` 内，
两引擎独立性红线不变）：

| 项 | 落地内容 |
| --- | --- |
| A3-2 | `ApproveRuleField`：C 节点配置面板的审批规则结构化编辑器（approve 键 `{mode, param, reject, maxChainLength, urge}`，与 PageBinding 同存 optParam JSON） |
| E-6 | L 逐层模式的"人员来源"双形态面板：流程变量/表达式 vs 指定有序人员列表 |
| E-5 | 办理页模板生成"审批记录"只读区块：挂载时拉取审批明细渲染 Table（意见互见） |
| R8 | F 自由链节点办理页模板追加"同意并转审"提交（`approvalResult=agree` + `nextApprover`，链重开给被加签人） |
| 宏 | `flow-approve-macro`：选中 C 节点一键生成 G+C 审批结构（规则预填） |

任务页模板（`flow-task-page-template.ts`）在 P2-4 脚手架基础上按 approve 规则自适应：
审批节点自动附加审批意见/结果表单字段、上述记录区块与提交语义。

## 5. 关键设计决策说明

### 5.1 optParam 多义性的处理

`optParam` 在不同节点类型下语义不同（C=页面参数 / D(S)=脚本 / D(C)=API 参数 / 子流程=变量）。本方案**只收窄 C 节点**（及游离节点）的 optParam 为 PageBinding JSON，其余用途不动——避免一次性的大迁移；长期若新增结构化列（DDL）再做全量语义拆分（背景文档 §7.1 第 7 项）。

### 5.2 为什么参数映射求值放前端而非后端

- 后端求值需要读页面 paramsSchema（跨工件依赖，破坏零依赖红线）；
- 待办行/节点记录上已有所需字段（flowOptId/flowInstId/userCode/optParam），前端求值零额外请求；
- 若未来 DDE 编排需要（如消息里带办理链接），再在 DDE 层提供"组装任务链接"组件（消费统一出参 P1-4，仍不依赖页面包）。

### 5.3 与历史设想（ApproveFlowEngine 等）的关系

历史概念文档提出的"subject 挂接 + formPage/viewPage 双页面 + 待办带页面"思路与本方案 P2/P3 一致，但本方案**不引入新引擎、不新增表**，完全建立在现有两条引擎与 DDE 之上；三份概念文档本身仍是互不兼容的未实现设想（见背景文档 §6.2 定位声明）。

### 5.4 独立性验证清单（实施时自查）

- [ ] `workflow` 包 Java 无 `net.locode.platform.page` import；
- [ ] `page` 包 Java 无 `net.locode.platform.workflow` import；
- [ ] `@shenbi/engine`/`@shenbi/schema` 核心包无工作流专用代码（模板/预设放独立资产包）；
- [ ] 页面删除/下线只导致跳转失败提示，不影响流程流转；
- [ ] 工作流换绑任意 pageId（或外部 URL）无需改引擎代码。

---

## 6. 风险与待决策点

1. **待办行的流程变量取值**（P2-3 from=var）：待办查询不返回流程变量。方案 a）跳转 URL 追加 `var:xxx` 由前端桥接器二次调 API 取变量（多一请求）；b）Phase 2 先支持 task/flow/const 三源，var 源进 Phase 3；**建议 b**。
2. **页面"保存即发布"与在途流程**：页面 paramsSchema 变更会影响已配置的映射（P2-5 只警告不阻断）。是否需要页面版本快照（工作流绑定锁定页面版本）——涉及页面引擎加版本链，改动大，**建议暂不做**，靠发布诊断兜底。
3. **会话标识与模板写法**（P1-3 复核后已定稿）：不新增 session 数据集，会话数据统一经 `__session_user`（stackData 通道）取用；模板写法为 `{__session_user.*}`（`$` 可省略）或 `=__session_user.*`——`#{...}` 是 JSONTransformer 的 JSONPath 前缀，无法作为模板取值，契约文档与 fixture 中不得使用。
4. **待办中心归属**（P2-6）：按平台定位（背景文档记忆：平台前端仅限编辑器侧），运行时待办组件应作为**业务可用的组件库资产**而非平台内置页面——本方案按"可插拔组件包"设计，符合边界。2026-08-28 补第三条落地路线：**阶段 5 业务侧三表**（`biz_flow_task`/`biz_flow_info`/`biz_flow_opt_log` + viewFlow(lastUpdateNode) 增量对账同步，`document/dde/BestPractice/阶段5-流程业务集成/`）——统一待办中心作为业务应用自建、直查业务侧表，绕开组件库机制缺口（与 P2-6 推迟结论互补，见背景文档 §5.3 #6）。
5. **移动端**（P3-4）：appPageDefinition 是独立文件，C 节点绑定是否需要 PC/移动双 pageId（PageBinding 加 `mobilePageId` 可选字段）——建议 Phase 3 决策。

---

## 7. 实施顺序建议

```
Phase 1（P1-1~P1-7，2-3 天粒度）→ 验证待办跳页端到端
  → Phase 2（P2-1~P2-6，1-2 周粒度）→ 契约定型 + 编辑器体验
  → Phase 3 按产品节奏逐项决策
```

Phase 1 的 P1-1/P1-2/P1-3 是纯 bug 修复，可独立先行提交；P1-5 是第一个用户可感知的连通点。

---

## 附录：调研证据索引（关键文件）

- 页面工件：`page/po/PageDraft.java`、`PageDefine.java`、`PageController.java`（/page/info/*）、`PageDefineManagerImpl.java:67-98`
- 页面 Schema/运行时：`packages/schema/types/page.ts:80-100`、`engine/src/runtime/page-runtime.ts:54-59,136-148`、`engine/src/runtime/datasource.ts:74-322`、`engine/src/runtime/action-executor.ts:1305-1347(validate),1620-1811(callGateway),1860-1869(setFormField)`
- 路由与传参：`apps/applications/src/runtime/runtime-router.ts:90-96,116-158`、`apps/applications/src/App.tsx:112-113,142-188,374-397`
- 工作流绑定：`workflow/po/NodeInfo.java:119-128`、`workflow/dto/UserTask.java:51-52,83-100`、`workflow/dao/UserTaskListDao.java:97-107`、`workflow/service/impl/FlowRuntimeQueryServiceImpl.java:97-116`
- 编辑器：`editor-plugins/workflow/src/flow/FlowNodeConfigPanel.tsx:885-902`、`components/FlowBusinessField.tsx`、`flow-backend-format.ts:71-72`、`editor-ui/src/hooks/useWorkspaceHost.ts:1373-1402`、`apps/preview/src/App.tsx:1869(workspace.openRuntimeResource)`
- DDE 桥：`packages/schema/contracts/gateway/nodes/*-flow*.ts`（11 组件契约）、`engine` callGateway → `/dde/run/{apiId}`；session 模板断裂证据：`BizModelJSONTransform.java:114-194`（查 "session" 数据集）+ 全仓 `putDataSet("session")` 零命中
