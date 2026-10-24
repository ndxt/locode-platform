# 页面、接口、流程控制台问题页签设计与开发计划

所属领域：frontend，规则分别归 page / dde / workflow。日期与代码核验：2026-10-24，工作区基线 `950ab9e59`。

状态：已实施并完成 TestDB 三类文件验收。2026-10-24 的实际改动、验证结果及边界见第 9 节；当前合同见 [frontend contracts](../Description/contracts.md#页面接口流程的问题报告)。

用户目标：在当前文件的“问题”页签展示有实际处理价值的基础问题，每项均能定位。检查只提醒开发人员，不能阻断保存或发布。页面、接口、流程的校验使用统一结构，不允许两套规则检查代码并存；不保留兼容分支，不计算后隐藏结果，低价值及不需要的规则直接删除。后续真实验收入口为 [TestDB](http://localhost:5173/?id=TestDB)。交互参考 [已实施的表结构问题页签](../../resource/process/table-design-problems-review-20261024.md)，不复制数据库状态比较逻辑。

## 1. 设计决策

**重构为一套校验结构、一个规则来源和一条结果消费链。** 页面、接口、流程各自保留必要的领域规则；统一的是组织方式、问题结构、调用和展示，不把三种领域强行压成同一组规则。每项检查只有一个实现位置，不能在共享静态校验、编辑器 provider、属性面板、MCP 和后端分别维护同义判断。

| 文件                                     | 当前现状                                         | 重构后范围                                                                          |
| ---------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------- |
| PC `.page.json`、移动 `.mobile.json`     | 已有校验，展示层主动隐藏结果                     | 基础结构、契约条件必填、明确恒隐藏、本文件确定引用错误及定位；按 surface 取实际合同 |
| Gateway `.api.json`                      | 已有编辑器诊断和共享静态校验两处检查，结果被隐藏 | 基础图结构、契约必填、必要接口元信息、结构不可达及定位                              |
| 独立 `.flow.json`，`type: workflow-flow` | 属性、拓扑、保存、发布检查分散；问题与定位未闭环 | 必要配置、分支/审批/分组路由、基础拓扑、结构不可达及定位                            |

页面 ActionChain 属于页面规则；React/TSX 不增加语义校验。此次不建设规则 DSL、插件注册中心、配置后台、全项目扫描器或持久问题库；不增加自动修复。

**所有级别的问题都只作提醒。** `error`、`warning`、`info` 仅表达处理优先级，不能作为保存/发布的允许条件。问题存在、校验未完成或失败，按钮均保持可用，操作请求继续提交。既有同类检查若正在阻断保存/发布，也需取消这一用途。发布前可在现有区域显示问题摘要和“查看问题”，开发人员可继续发布，无需清空问题、勾选已读或通过强制确认。实际操作自身执行失败时如实返回失败，不伪报成功。

## 2. 实施前代码与重构落点

以下路径相对仓库根目录。表内记录实施前的问题与处置；已删除文件仅保留路径说明，当前唯一规则位于 locode-www/packages/schema/validation/。

| 当前代码                                                                                                                                                                                                                                                 | 已有能力/问题                                                     | 重构处置                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `diagnostic-presentation.ts`（原路径：`../../../locode-www/packages/editor-ui/src/diagnostics/diagnostic-presentation.ts`，已删除）                                                                                                                      | hiddenFileTypes 隐藏 page/mobile/react-page/api；store 仍保留结果 | 删除文件类型屏蔽及相关空投影；不替换成规则码白名单、黑名单或配置开关        |
| `pageDiagnosticProvider.ts`（原路径：`../../../locode-www/packages/editor-ui/src/diagnostics/pageDiagnosticProvider.ts`，已删除）                                                                                                                        | 检查引用、动作、绑定、上下文类型和 unused 等                      | 必要规则迁到唯一共享实现；删除低价值规则，provider 旧规则主体删除或文件移除 |
| `page/static-validation.ts`（原路径：`../../../locode-www/packages/schema/contracts/page/static-validation.ts`，已删除）                                                                                                                                 | 页面结构、组件必填、事件/动作位置等；当前固定桌面合同             | 必要规则迁入统一目录，补 surface 和运行时注入语义；旧入口与类型同步替换     |
| `gateway-diagnostics.ts`（原路径：`../../../locode-www/packages/editor-plugins/gateway/src/gateway-diagnostics.ts`，已删除）                                                                                                                             | 元信息、手写 REQUIRED_NODE_FIELDS、连线、选项查询、深度引用等     | 必要规则归并；删除手写 required 清单及诊断专用异步推导；插件不再自行检查    |
| `gateway/static-validation.ts`（原路径：`../../../locode-www/packages/schema/contracts/gateway/static-validation.ts`，已删除）                                                                                                                           | graph/ports/control-flow/node-config 等，已有不可达遍历           | 必要图规则迁入同一来源；修正多入口/坏图的误报，不与旧 provider 叠加         |
| `flow-validation.ts`（原路径：`../../../locode-www/packages/editor-plugins/workflow/src/flow-validation.ts`，已删除）、[workflow-topology.ts](../../../locode-www/packages/schema/types/workflow-topology.ts)                                            | 条件必填与拓扑分散，节点/属性面板还有直接调用                     | 纯规则集中到共享 workflow 校验，所有面板消费报告，不再各自运行规则          |
| `flow-diagnostics.ts`（原路径：`../../../locode-www/packages/editor-plugins/workflow/src/flow-diagnostics.ts`，已删除）、`flow-save-validation.ts`（原路径：`../../../locode-www/packages/editor-plugins/workflow/src/flow-save-validation.ts`，已删除） | 诊断身份可能合并不同连线；保存因检查结果阻断                      | 替换为统一报告；删除问题阻断分支，不保留旧保存校验入口作备用                |
| `semanticDiagnosticProvider.ts`（原路径：`../../../locode-www/packages/editor-ui/src/diagnostics/semanticDiagnosticProvider.ts`，已删除）                                                                                                                | 预留语义引擎、注册接口，当前无实际注册调用                        | 删除实现、导出和宿主注册，不保留占位扩展                                    |
| [AppShell.tsx](../../../locode-www/packages/editor-ui/src/ui/AppShell.tsx)、[diagnosticStore.ts](../../../locode-www/packages/editor-ui/src/store/diagnosticStore.ts)、[Console.tsx](../../../locode-www/packages/editor-ui/src/ui/Console.tsx)          | 当前内容、200ms 防抖、版本/异步保护、按文件存储已有；列表无定位   | 保留有效宿主机制，改为一次检查、一份报告、全量展示与定位                    |

MCP 的 [artifactService.ts](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/artifactService.ts) 已调用部分 schema 静态入口；前端与 MCP 必须同步迁移，不留下旧入口 wrapper。后端 [PagePublicationDigest.java](../../../locode-platform-core/src/main/java/net/locode/platform/page/service/PagePublicationDigest.java)、[OptApiInfoManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/dde/service/impl/OptApiInfoManagerImpl.java)、[ApiPublicationDigest.java](../../../locode-platform-core/src/main/java/net/locode/platform/dde/service/ApiPublicationDigest.java)、[FlowDefineImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowDefineImpl.java) 的保存/发布调用需逐项审查：删除与本方案同义的定义诊断预检和阻断，不再用 Java 重写这套提醒规则。

后端真正执行保存、发布和运行时发现的实际操作失败仍按操作结果反馈；不能借此重新建立一套发布前配置检查。为共享 Java/TypeScript 规则新建跨语言 DSL、校验服务或 JS 运行环境均不在方案内。

## 3. 统一结构与调用方式

### 3.1 单一共享规则目录

统一放在 `locode-www/packages/schema/validation/`，与现有 schema 包的 types/contracts 目录并列，不另建 src 副本。结构如下：

```text
validation/
  types.ts          # 唯一问题结构
  index.ts          # validateDocument 的静态分发与导出
  shared.ts         # 确有复用的空值、契约必填、路径/图遍历小函数
  page.ts           # 页面及 ActionChain 基础规则，按 surface 取合同
  gateway.ts        # 接口基础配置与图规则
  workflow.ts       # 流程配置、路由与拓扑规则
```

这里只是普通模块划分：`validateDocument({ kind, surface, content })` 用直接分支调用对应领域函数，返回 `ValidationIssue[]`；无动态规则注册、优先级调度、场景规则集、深浅两种校验或“旧版/新版”选项。输入是当前规范文件结构，先识别基础格式错误，再运行依赖有效结构的规则，不先过滤坏数据或补默认值掩盖问题。

三类规则只读取内容和当前组件/节点合同，不发起网络请求，不访问 UI/store，不保存或发布。page/mobile 共享规则实现，通过 surface 选择真实合同，不复制一份移动端检查。领域语义不同的判断放在各自文件；真正相同的 required、路径解析或图遍历提取小函数，不能复制后另取名字。

### 3.2 一种问题结构

唯一规则结果由 schema 定义，结构保持简单：

```ts
interface ValidationIssue {
  code: string;
  level: "error" | "warning" | "info";
  messageKey: string;
  params?: Record<string, string | number>;
  target: {
    path: string;
    nodeId?: string;
    edgeId?: string;
    groupId?: string;
    fieldKey?: string;
  };
}
```

`path` 为当前文件的统一 JSON Pointer，所有规则使用同一解析工具；方法、动作、字段和无 ID 对象也以路径定位，稳定对象 ID 作为辅助，不再让 nodeId 混装树路径。规则源一次确定 code、level、定位和文案参数；UI/MCP 不改严重级别，不建立旧码到新码的兼容表，不解析 message 猜对象。

文件 ID、内容版本、检查状态属于宿主报告外壳，不写进规则逻辑。报告中的 issues 原样保留。列表身份由 code + 对象身份/原始路径 + 字段构成，不依赖翻译后的文字；重复 ID 和无名对象以路径消歧，避免多条连线被错误合并。

删除被替代的 `PageStaticIssue`、`GatewayApiStaticIssue`、流程专用问题结果及旧 `EditorDiagnostic` 结构，当前调用方统一迁移，不保留类型 alias、旧字段回退或双结构转换。无实际消费者的 chain/typeContext/fixes 等字段和相关分支一并删除。现有 ER 和本体的报告适配器只完成共享类型迁移，保持其领域规则、原始级别和业务行为，不把 DB/Meta/Draft 比较并入这三类文件的静态检查。本体已有 info 必须原样保留；原生报告的动态说明使用统一文案键及 params.text 承载，不增加旧 message 回退。三类文件本轮规则只产生 error/warning。

### 3.3 一次检查，多处消费

```text
当前页面/接口/流程正文
        ↓
validateDocument：唯一规则实现
        ↓
当前文件/版本的一份报告
        ├─ 问题列表：展示全部 issues
        ├─ 文件、节点、属性提示：按对象取同一报告
        └─ 发布前可选提示：同一报告摘要，允许继续发布
```

编辑器复用现有内容桥、防抖和版本保护，每个当前文件版本只由宿主调度一次；节点组件、属性面板和大纲不得再次调用校验函数，只按目标路径查询已有报告。MCP、独立显式校验、Skill 校验入口直接使用同一共享函数；运行环境不同可以重复调用同一实现，不能复制规则代码。

必要的编辑器 provider 只负责获取内容、绑定文件/版本和提交报告，不含 if/required/连线等业务判断，也不对结果二次过滤。保存和发布不调用校验来判断是否允许执行，不因 error、warning、空报告或检查失败而改变可操作性。

删除 `hiddenFileTypes`、`isDiagnosticPresentationEnabled` 及对应过滤/空投影路径。已有呈现辅助函数若仅转取报告，直接让调用方读报告，不为保留旧 API 留壳。无需检查的 React 文件自然没有对应规则，不通过隐藏结果处理。规则适用条件不满足时不产生问题；已经产生的问题必须全部展示。

### 3.4 直接替换，不保留两套

1. 先逐项登记现有规则的“保留并迁入 / 与另一实现归并 / 删除”决定和唯一 owner；未列入保留范围的规则不默认留下。
2. 将必要纯逻辑迁入共享目录，所有调用方改到新结构；删除旧检查主体、旧入口及诊断专用依赖。不是让新旧规则各跑一遍后再去重。
3. 同批更新编辑器、MCP、Skills、导出、文档和测试。生成发布产物必须来自同一真源，禁止手工维护第二份脚本；能直接 import 就不生成规则副本。
4. 删除旧码映射、旧结构归一化和仅为兼容历史校验入口存在的分支，不创建 legacy/deprecated/备用检查器。文件的真实存储身份、用户正文和有效业务数据保持；规范解析不承担偷偷改写文件的工作。

## 4. 必要规则与删除清单

### 4.1 共用规则口径

必填依据当前合同或唯一领域条件，`false`、`0` 是有效值；字符串空白、数组/对象是否可空按合同判断。Gateway typedValue 检查实际 value。属性条件和有效运行默认值在同一个共享 helper 中处理；Setter 的占位文字不能当作已填写。组件属性显隐是在判断规则是否适用，不是隐藏已产生的问题。

基础结构无法识别时，只报能够确认的问题，不执行依赖该结构的后续推断。唯一入口、身份和连线端点不可靠时不批量生成不可达；最高层恒隐藏覆盖后代时只产生最高祖先的一条隐藏提醒。上述都在规则源决定，不经 UI 白名单抹去问题。不会执行表达式或根据初始数据猜运行结果。

### 4.2 保留的页面规则

| 规则                                                        | 等级    | 口径                                                                      |
| ----------------------------------------------------------- | ------- | ------------------------------------------------------------------------- |
| body/方法体结构错误、节点 ID 重复                           | error   | 直接检查原始内容，按实际 surface 取合同，不把未识别的扩展组件当作确定错误 |
| 组件属性/动作参数条件必填                                   | error   | 复用契约、显隐和运行时默认值，单一实现                                    |
| visible 等无效顶层属性、事件写入 props 等明确不会生效的位置 | error   | 保留确定的结构错误，不做风格建议                                          |
| if/show 当前恒为 false                                      | warning | 仅布尔 false 或完整表达式源码恰为 false；只报最高恒假祖先                 |
| 本文件确定的静态方法/datasource 引用不存在                  | error   | 从当前文档直接查找，不做跨文件解析或类型推理                              |

页面正文 id/name 按 PageSchema 合同为可选，文件身份与名称由外壳提供，缺省不产生问题。实际显示条件为 `if/show`，语义见 [node-renderer.tsx](../../../locode-www/packages/engine/src/renderer/node-renderer.tsx)。设计态仍能显示恒隐藏组件，定位不修改条件。dialogs 的 Modal/Drawer.open 由 [shenbi-page.tsx](../../../locode-www/packages/engine/src/renderer/shenbi-page.tsx) 注入，合法省略不报缺必填；Model 仍检查 fileId。

不推断 state 初始 false、权限、空数据、loop 空数组、CSS、弹窗默认关闭、缺少弹窗打开引用或 Model 加载中的可见性；不递归检查子页。children/dialogs/slots/columns/templates 中真实 SchemaNode 通过同一遍历函数处理，不能把普通配置对象当组件。

### 4.3 保留的接口规则

| 规则                                                    | 等级    | 口径                                            |
| ------------------------------------------------------- | ------- | ----------------------------------------------- |
| 文档必要结构、节点/边身份重复、未知 kind、失效端点/端口 | error   | 同一图结构实现；未知 kind 不得令整份报告丢失    |
| 缺少/多个 start、缺少 end                               | error   | 有问题仍能保存发布；不选择第一个 start 强行推断 |
| 节点契约条件必填、taskType/HTTP 等必要元信息            | error   | 移除 REQUIRED_NODE_FIELDS，使用当前节点合同     |
| 从唯一 start 沿有效连线不可达                           | warning | 邻接表 + visited，O(V+E)；MCP 与 UI 同级别      |

branch 遍历所有配置出口，不求条件真假；可达循环不报“有环即错”；end 不继续展开。现代 [backend-flow.ts](../../../locode-www/packages/editor-plugins/gateway/src/backend-flow.ts) 将画布边序列化为 `edgeType: T`，端口数据类型不是另一张调度图。配置的 node_x 引用不会启动该节点，不能当可达边。不证明 break/continue、异常、暂停或循环次数的动态路径。

### 4.4 保留的流程规则

| 规则                                    | 等级    | 口径                                                                |
| --------------------------------------- | ------- | ------------------------------------------------------------------- |
| 流程/节点/连线的条件必填                | error   | 将原 flow-validation 的必要条件迁到共享 workflow 规则，面板不再自检 |
| 端点、出线、分支/审批结果及分组路由错误 | error   | 原分散拓扑/路由检查归并到唯一 owner，不重复执行                     |
| 缺少/多个开始、重复身份                 | error   | 作为可达推断前提，问题本身不阻断操作                                |
| 从唯一开始不可达的节点/子图             | warning | 复用并归并现有分组展开逻辑后遍历                                    |

动态条件保守当作可能通过；回退、循环、游离路由按真实语义处理。子流程只检查当前节点必要属性，不展开另一文件。不加“所有节点必须到结束”规则，合法游离分支可无出口。共享规则同时覆盖旧属性、拓扑和新增不可达，不再为保留保存阻断而分成“编辑器专用版”和“保存版”。

### 4.5 明确删除的规则与代码

以下为删除决定，不是暂缓、不展示或留作以后启用。

| 删除项                                                         | 对应代码与处置                                                                                                   |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 未使用 state/params/method 的提醒                              | 删除 pageDiagnosticProvider 中 CONTEXT\_\*\_UNUSED、收集器及仅为此维护的引用统计；编辑功能实际使用的统计不受影响 |
| 跨文件类型解析、复杂绑定/上下文推导、参数/列表字段类型猜测诊断 | 删除页面/Gateway 对应诊断分支和专用缓存/解析依赖；本文件简单引用查找保留，运行引擎类型功能不作为诊断副本         |
| 动态 commandEnum 选项不存在、选项为空等诊断                    | 删除 Gateway collectCommandEnumDiagnostics 及诊断专用请求；Setter 为编辑选择器取选项的能力保留                   |
| 预留 TypeScript 语义校验引擎                                   | 删除 semanticDiagnosticProvider.ts、注册接口、导出、AppShell 注册和只为其存在的测试                              |
| 页面风格/最佳实践、桌面组件偏好、过时属性建议等非必要提醒      | 只保留本方案列明的明确无效结构；移除其余诊断分支及专用文案/夹具，不通过类别开关继续保留                          |
| 重复的必填、节点/边、端口、路由和可达性判断                    | 迁入单一 owner 后删除旧实现；页面/Gateway 旧 static/provider、流程旧面板自检不能同时留存                         |
| 隐藏/规则码过滤、旧诊断结构/级别映射、旧入口兼容               | 删除 hiddenFileTypes、空投影、白黑名单、alias/wrapper、备用分支及只证明旧隐藏行为的测试                          |
| 同类定义诊断导致的保存/发布拒绝                                | 删除前端按钮禁用/提前返回及后端同义预检抛错分支；检查结果仅进入报告                                              |

公共 helper、Setter 查询、运行引擎、元数据选择器若仍服务实际编辑/运行，保留其原用途；只删除诊断调用与诊断专用代码。例如 resolveGatewayNodeSchemas 还有编辑功能调用，不能将整个共享 helper 当死代码删除。删去规则后同步删除无引用的 i18n、类型、fixture、测试和导出，不留下空模块。

## 5. 列表、状态与定位

列表按“级别 / 对象及属性 / 问题说明 / 定位”逐项显示，展示该版本报告的全部问题；排序为 error、warning、info，再按文档/字段顺序。问题角标是项数，节点/属性提示从同一报告按目标取值，不为这些入口再检查。无需筛选器、规则开关、分页或树形报告。

页面、接口、流程均遵守同一呈现边界：控制台集中显示当前文件所有问题，属性页只在对应输入框下显示字段提示，不在顶部再次汇总当前组件、节点、连线或文件的问题。无对应输入框的结构问题在控制台查看。删除重复汇总组件及无用聚合数据，不以隐藏开关继续保留，也不改变报告或问题总数。

未打开、内容未就绪、正在检查、检查失败、已完成无问题分别提示。当前编辑已变化时旧报告标为更新中，不盲目按旧路径定位；失败不能伪装成“无问题”。最小状态放现有宿主/store，不另建持久报告服务。保存/发布不等待这些状态。

统一结果在规则源给出 JSON Pointer 与可选对象 ID。共享 Console 接收定位回调，宿主核对 fileId、版本和请求序号后交页面或 renderer。Gateway/Flow 使用现有 CanvasRendererHostRuntime 的轻量定位方法，普通节点内部复用已有 revealTarget；不扩展外部 MCP activity 合同，也不增加通用导航服务。

| 目标                                 | 定位行为                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------- |
| 页面组件/恒隐藏                      | 按路径找真实对象，选择并打开属性，进入正确 dialogs 子视图，聚焦画布；不改 if/show     |
| 页面重复 ID、columns/slots/templates | 以路径消歧；无普通树节点则定位可编辑拥有者或 JSON 对应条目，不能误选同 ID 节点        |
| 页面方法/动作、生命周期/watcher/回调 | 直接打开完整 JSON，按 JSON Pointer 选中字段；不为定位挂载方法编辑器，避免产生无关修改 |
| 接口节点/字段                        | 复用 GatewayCanvas.revealGatewayNode 选中、居中与配置；字段可稳定匹配时滚动高亮       |
| 接口边/元信息                        | 定位仍存在的端点与配置；无端点时进入 edges 对应 JSON 条目，元信息打开接口属性         |
| 流程节点/组                          | 复用节点聚焦，折叠组临时展开后定位；组自身进入组配置，不将 groupId 当普通节点         |
| 流程边/流程属性                      | 选边并聚焦端点范围、打开边属性；流程属性打开相应配置；坏结构进入 JSON 条目            |
| 基础结构无法解析                     | 保留当前编辑正文与解析位置，进入 JSON 编辑入口，不用归一化后的空文档冒充原件          |

定位成功至少到正确文件、对象和编辑面板；稳定字段可滚动/短暂高亮。JSON 定位必须真正打开并选中/滚动到条目，单独展示路径不算完成。路径解析工具只有一处，必要时直接增强现有 JSON 视图，不引入新编辑器。

定位不修改 schema、节点坐标、dirty 或历史，不保存、发布、执行接口/流程。展开组与视口变化应作为临时视图操作，不能写入业务文档。遵守未提交输入保护；快速点击仅最后一次生效，切文件/项目/卸载取消旧请求，对象已删返回明确未找到。

首期不做自动修复；通过已有编辑入口手动改，再由同一规则自动重查，撤销/重做自然恢复问题。删除无消费者的 fixes 预留代码，不为将来可能使用而留接口。

## 6. 详细开发计划

顺序为 A → B → C/D/E → F → G。C/D/E 可在 B 的类型和目录确定后并行，公共文件由单一负责人合并。含旧校验删除和相关调用迁移，单人初估 8–10 个工作日，A 完成后按实际引用收敛；不以排期为理由交付两套并行检查。

| 阶段                 | 具体任务                                                                                                                                              | 完成条件                                                                                    | 估算    |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------- |
| A 规则与调用清单     | 核对 page/Gateway/workflow 的 static/provider/面板/MCP/后端调用；对每条规则标记保留、归并、删除与唯一 owner；盘点全部导出/Skills/类型消费者           | 没有“默认保留”或“以后隐藏”的规则；删除清单有具体代码位置，TestDB 既有问题已记录             | 0.5–1天 |
| B 统一共享结构       | schema 建立一种 ValidationIssue、一个 validateDocument 分发和必要小函数；宿主报告承载文件/版本；明确 JSON Pointer；替换旧问题协议，迁移 ER/本体薄适配 | 新结构一次到位，旧类型不留 alias；规则函数不依赖 React、PluginContext、网络和 UI            | 1天     |
| C 页面归并与定位     | 将必要页面/ActionChain 规则迁入 page，按 surface 取合同；补恒假/注入例外；删除 unused、类型推导等；替换旧 provider/static 入口及当前调用，接页面定位  | 仅一套页面检查，mobile 不复制；模板/嵌套动作/隐藏节点可定位；被删除规则确实不存在           | 1.5–2天 |
| D 接口归并与定位     | 将必要 graph/config/ports/可达规则归入 gateway；删 required 白名单、commandEnum 诊断、深度推导；唯一源确定 warning，替换 MCP/UI 调用并接定位          | 无双重判断和级别改写；多入口/循环无误报；坏 kind 不吞报告；旧分支删除                       | 1–1.5天 |
| E 流程归并与定位     | 纯属性/分支/审批/分组/拓扑规则迁入 workflow；节点/面板/大纲改读报告；删除旧面板自检和保存校验用途；补唯一入口/不可达与边/组/属性定位                  | 节点与面板无第二次规则调用；同类连线不漏项；所有规则来自同一结构                            | 1.5天   |
| F 展示、非阻断与清理 | AppShell 一次调度/一份报告；Console 全量展示；删除隐藏层与预留语义 provider；保存/发布前后端取消同类拒绝；清理全部旧码/类型/导出/文案/测试            | 无白黑名单、旧版开关、wrapper、fallback；error/warning/检查失败均可保存发布，发布提示可继续 | 1天     |
| G 集成与真实验收     | 单规则测试、报告消费集成、调用一致性、删除核对和 TestDB 验收；收编当前合同/包 README，更新 backlog                                                    | 第7节通过；源码检索确认旧检查器/隐藏逻辑无残留；实际覆盖与未测项明确                        | 1.5–2天 |

关键迁移约束：

- 所有当前调用方同批更换，不依次发布一层新 wrapper 包住旧规则。允许开发过程中的未完成代码，最终交付只能有一套实现。
- MCP/Skill 若受包依赖限制，应修正构建依赖或从同一真源生成；禁止手抄一份规则维持运行。统一发布产物通过 `pnpm --filter @locode2/skills validation:generate` 生成，产物不可手改；旧 workflow topology/intent 生成脚本及无消费产物已删除。
- 类型迁移涉及 `.db`、本体等现有消费者时只改适配，不重写其领域检查。表结构问题交互保持，禁止为减小 diff 留两种问题结构。
- 只保留当前产品需要的正文解析与实际业务能力，不以向前/向后兼容为理由保留旧校验结构、字段别名或旧入口。

## 7. 验证计划

### 7.1 必要自动化覆盖

| 范围           | 验证重点                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 单一规则来源   | 同一输入由编辑器/MCP/Skill 调用同一函数得到相同 code/level/target；调用层不重复判断、不改级别；节点/面板只消费报告                   |
| 删除与全量展示 | 被删除的诊断、隐藏函数、白黑名单、旧导出/类型/兼容 wrapper 不存在；产生的全部问题在列表可见，报告项数与角标一致                      |
| 页面           | page/mobile 合同；坏结构/重复 ID；false/0/default/显隐；dialogs.open 注入；恒假祖先收敛；动态条件/弹窗默认关闭不误报；本文件静态引用 |
| 接口           | 0/1/2 start、缺 end；重复 ID/失效边/未知 kind；typedValue/false/0/显隐；孤立环、可达循环和动态 branch；变量引用不当执行边；end 终止  |
| 流程           | 条件必填与分支/审批/分组规则归并；同类多边不合并；分组展开、孤立环、可达回路；游离分支无出口合法                                     |
| 定位           | 普通节点、重复 ID 路径、dialogs、slots/columns/templates、嵌套动作、流程组/边/属性、坏结构 JSON；目标删除、连续点击和切文件保护      |
| 保存/发布      | 三类带 error/warning、多问题、检查进行中/失败时仍可提交；前后端不因同一诊断拒绝；发布提示可继续；实际操作失败仍如实显示              |
| 状态与历史     | 当前未保存内容被检查；修改/撤销/重做及时更新；旧异步结果不覆盖当前版本；定位不改 schema/dirty/history；语言切换不丢内容              |
| 相关消费者     | ER/本体共享问题类型迁移无回归；Setter 真实选项、上下文编辑和运行引擎功能未因删除诊断被误删                                           |

规则行为测试只在共享规则层维护一份；编辑器/MCP/面板只测接线、结果一致与呈现，不复制一套规则断言来维持双实现。删除规则对应的行为测试和 fixtures，改测剩余必要能力，不能为了旧测试继续保留无用代码。静态检索核对作为交付审查，不新增复杂架构检查框架。

从 `locode-www` 运行修改所属包的定向测试，必要时扩到受影响包：

```powershell
pnpm --filter @shenbi/schema test
pnpm --filter @shenbi/editor-ui test
pnpm --filter @shenbi/editor-plugin-gateway test
pnpm --filter @shenbi/editor-plugin-workflow test
pnpm --filter @shenbi/editor-ui type-check
pnpm --filter @shenbi/editor-plugin-gateway type-check
pnpm --filter @shenbi/editor-plugin-workflow type-check
pnpm --filter @shenbi/preview type-check
pnpm --filter @shenbi/locode-shell type-check
pnpm lint:plugin-context-boundaries
pnpm test:plugin-context-boundaries
pnpm skills:check-contracts
pnpm skills:check
```

共享类型调用方包括 ER/本体，需追加其现有定向测试和类型检查；MCP、Skill 入口按实际脚本测试。后端取消同类预检拒绝时运行受影响 Maven 服务/发布测试，不能只测按钮可点。格式/lint 检查修改文件；集成 build 按实际影响范围执行。具体执行结果以末尾实施记录为准。

### 7.2 TestDB 实页验收

1. 打开 `http://localhost:5173/?id=TestDB`，核对项目、登录和真实 API 代理。后台重启后如显示登录页先刷新恢复已有 token，仍失败才请用户登录；首页 HTTP 200 不算验收。
2. 记录既有同步/网络问题，在专用“控制台问题验收”草稿/副本构造三类问题，不覆盖原业务正文。列表/定位阶段只编辑；发布测试只用专用验收资源定义，不执行接口、真实审批或 DDL。
3. 页面验证恒假祖先、动态条件、Model 缺 fileId、合法 dialogs 与 mobile 合同；接口验证必填、孤立节点/环、多 start、可达分支/循环；流程验证条件必填、同类多边、孤立节点、分组及合法游离分支。
4. 确认报告全部问题可见，无第二份隐藏列表；节点/属性提示与报告一致。用户逐项定位，覆盖页面子视图/复杂属性、接口坏边、流程组/边/流程属性及 JSON 条目，定位不改正文/dirty/history。
5. 手动修复、撤销、重做，检查问题更新；快速点击、切文件/项目、删除对象后旧定位均不误选；切语言不丢内容。
6. 保留 error/warning 分别保存并重开三类草稿；进入发布，确认可选提示允许继续，读取真实发布回执。检查失败/未完成时仍可提交由自动化补测。记录验收资源与版本，保留最小脱敏证据，不覆盖原业务文件。
7. 核对不再有诊断引起的 commandEnum/跨文件类型请求；编辑器原有实际选择器请求与保存/发布请求正常。静态检查和定位不增加写请求或后台扫描。

preview Playwright 默认的 4173 夹具与 5173 TestDB shell 分开验收，不能只改 baseURL 就视为真实项目验证。本轮后端修改已按完整构建流程重启；后续 Git pull/sync/切分支后如需重启，按仓库 AGENTS 完整执行停止后端、core install、backend package、`pnpm install --frozen-lockfile`、启动及登录/代理核验。`-DskipTests` 打包不算测试通过。

## 8. 交付要求

交付时必须同时满足：只有一套结构和规则来源；旧检查器、低价值规则、隐藏层与兼容分支已删除；已产生的问题全部显示且可定位；保存发布只提醒；编辑/历史/调用方无回归。

实施结果记录实际改动、保留/删除规则清单、测试覆盖、TestDB 验收和未测项，不把计划当通过证据。稳定合同收编到 frontend/page/dde/workflow 的 Description 与包 README，本文不长期承担当前合同职责。

## 9. 实施与验收记录（2026-10-24）

### 9.1 已完成的替换

规则唯一来源是 `packages/schema/validation`，宿主、MCP 和由该源码生成的 Skill CLI 直接消费同一种 `ValidationIssue`。页面、接口、流程旧检查器、结果隐藏层、上下文类型推导、unused、动态选项诊断、旧结果类型及独立 LLM 测试校验器已删除。节点、属性、大纲和全部级别的问题角标消费同一报告；Inspector 仅将 error 显示为属性错误，不隐藏 warning/info 报告。

根据最终交互收敛，删除流程属性页的节点/连线/流程聚合问题块，以及接口上下文中的重复问题汇总和对应无用订阅、样式。页面属性页沿用字段提示。三类属性页均只在对应输入框下提示，完整列表仅在控制台集中呈现；结构不可达等问题不会再占据属性页顶部。

流程字段控件原有 Deadline 必填兜底检查一并删除，四类必要字段由已有统一规则覆盖；业务操作候选列表缺引用、审批阈值/人数参数/催办次数等独立低价值诊断及其检查函数、调用、文案和旧测试直接删除，没有迁出第二套规则或保留包装入口。独立资源 CRUD 的表单输入校验和真实值解析不属于流程文件问题规则，保持原用途。

页面通过当前 document 订阅取得实时正文，编辑、撤销、重做均重新报告。组件定位复用画布及属性面板；方法/动作和无可视目标使用完整 JSON，选中对应字段或缺失字段最近的父对象。方法定位不挂载逻辑编辑器，避免其初始化产生无关修改。接口及流程定位复用 renderer runtime，目标不存在或无法唯一映射时进入 JSON。未增加自动修复。

保存与发布不以报告级别、检查中或检查失败作为门禁。前端旧定义拒绝、后端页面/API 空定义预检、流程独立预检及摘要中的同义拒绝已删除；摘要只用于版本比较，缺失/重复 ID、悬空端点等原值参与摘要且不被静默删除。显式发布的空定义能正确表示发布状态。页面 Core 不再重复校验业务结构或自动改写显式重复 ID；已有流程空标题原样保留。真正的身份归属、权限、并发版本 CAS 和不可无损转换的操作错误继续如实返回。

验收另修复首次新建流程时模板 ID 与文件 ID 分离的问题：创建阶段使用同一真实身份，缺少模块时使用当前应用唯一的真实通用模块；既有资源身份冲突保护仍保留。没有新建兼容字段、别名或第二套规则。

### 9.2 自动化与构建

下表为实际执行结果，定向用例与全包有重叠，不累加为总数。

| 范围                     | 实际结果                                                                                                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 共享规则与编码           | 7 文件 77 项定向通过；覆盖 page/mobile、Gateway、workflow、必填语义和原文保真                                                                                                                |
| 页面 Core / LLM / Writer | Core 两文件 148 项、LLM 15 项、Page Writer 34 项通过                                                                                                                                         |
| 宿主及问题展示           | AppShell + PagePanel 201 项；store、Console、JSON 视图 23 项；另有 JSON Pointer、Inspector 等既有定向回归通过                                                                                |
| Gateway / Setter         | Gateway 全包阶段 213 项通过，末轮展示接线 48 项及配置面板 36 项通过；Setter 全包 159 项通过                                                                                                  |
| Workflow                 | 最终全包 37 文件、250 项通过；含真实 FlowEditor/ReactFlow 定位、取消属性汇总、字段报告接线、空标题与保存身份回归                                                                             |
| MCP / Bridge             | MCP 全包 999 项通过、1 项既有跳过；末轮 artifactService 57 项及 Gateway codec 13 项通过；Bridge 类型检查及 Writer 定向通过                                                                   |
| ER / 本体                | 适配回归分别 15 项、16 项通过；保留原领域报告行为                                                                                                                                            |
| Skills / 边界            | Skills 103 项通过；最终源码重新生成发布产物，`skills:check-contracts`、插件边界检查及 5 项边界测试通过                                                                                       |
| Java 发布                | API 9、Page 11、Flow digest 45、FlowDefine 14，共 79 项实际测试通过；最后端点保真改动后重跑受影响的 59 项通过                                                                                |
| 类型与构建               | schema、editor-core、editor-ui、Gateway、workflow、logic-flow、ER、本体、Bridge、Shell、Preview 类型检查通过；Shell 生产构建通过；core install 与后台 package 成功后重启并恢复真实登录与代理 |

此前记录的 Modal 快照与 vendor lint 问题已在同日补充复核中修复（见第 9.4 节），不再作为遗留项。Modal 仅补齐真实合同已有的 `closable/keyboard/mask` 快照，未修改运行合同；vendor 的 6 处 `any` 与 1 处无用参数改用真实接口类型或删除，未放宽 lint 配置。当前根 ESLint 未覆盖的 TSX 文件以所属包类型检查、回归和格式检查验证，不将相关范围通过表述为全仓 lint 通过。生成的 Skill 校验产物按生成器输出及漂移检查验证，不对产物另行格式化。`-DskipTests` 打包不计作测试证据。

取消属性页重复汇总后，追加页面 Inspector/Setter/Console 集成 28 项、Gateway 属性/上下文 45 项和流程字段接线等 34 项定向回归，均通过。覆盖字段提示只出现一次、非字段结构问题只在控制台显示、统一报告及角标项数不减少。最终 workflow 全包为 37 文件、250 项通过。

最后删除无生产调用的 `PageBindingSupport.validateFormat/validateApproveFormat` 旧预检及仅测预检的 9 个用例，保留真实解析与出参能力；相关 20 项（FlowDefine 14 + PageBinding 6）通过，同时完成 870 个主源码与 409 个测试源码编译。这次仅删死代码，没有改变已验收的运行路径。

### 9.3 TestDB 实际验收

入口为 `http://localhost:5173/?id=TestDB`，使用专用资源，没有执行 API、流程实例、真实审批或 DDL。

| 专用验收文件             | 保留的问题                                                                     | 实际结果                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| 控制台验收-页面-20261024 | Model 缺 fileId、引用不存在的方法、组件 `if:false`，共 3 项                    | 全量展示；Model 定位到属性；方法 JSON 精确选中 `missingValidationMethod`，定位后仍干净；保存并发布成功 |
| 控制台验收-接口-20261024 | 孤立 SQL 查询缺 databaseId/querySql，共 3 项                                   | 全量展示及节点/属性定位；保留全部问题保存成功，真实发布状态为已发布                                    |
| 控制台验收-流程-20261024 | 孤立交互节点缺 optCode/optType/roleType，结束节点和交互节点结构不可达，共 5 项 | 全量展示；交互节点定位打开正确配置；保存同步成功，带问题生成流程版本 1                                 |

页面动态条件与合法默认关闭的 Modal 未产生误报。将 `if:false` 手动改为 `true` 后问题由 3 变 2；撤销回 3，重做回 2，再撤销回已发布的 3 项样例，未留下未保存编辑。切换三类文件时报告各自独立。

开发热更新期间曾出现陈旧会话 CAS 拒写，按真实操作错误反馈；仅对本次页面/流程副本比较后“保留本地并同步”，恢复干净会话后重新验收成功，未重建整个项目或覆盖原业务文件。首次创建失败的流程测试副本通过文件删除入口清理后，重新创建验证新身份绑定生效。

最终移除属性页汇总后再次重开接口、流程并定位：字段文案在控制台与对应输入框下各出现一次，结构不可达只在控制台出现；流程属性页无聚合 Alert，问题仍为 3/5，定位后保持 clean。

本机截图证据位于 `%TEMP%/locode-unified-validation-20261024/`，包括 `page-published.png`、`api-published.png`、`flow-published.png`、`flow-problems.png` 和最终属性页细节 `flow-problems-detail.png`。复杂分组、坏边、移动端合同和检查失败/未完成时非阻断由自动化覆盖，本轮未逐项在 TestDB 重造；不将其记为人工全部验收通过。

### 9.4 Modal 快照、lint 及统一校验补充复核

Modal 问题是快照与真实合同失配，影响回归测试的可信度，不是已发现的运行故障；补齐真实合同已有的 `closable/keyboard/mask` 三个键即可解决。此前 7 项 vendor lint 报错主要降低测试和验收脚本的类型约束，已用实际服务返回类型、公开签名、完整 mock 数据和 `unknown` 收窄修复，未添加 lint 禁用、忽略或宽松配置。

扩大回归另修正三类过时宿主测试夹具：调试参数使用当前中文可访问标签；模型创建 mock 提供真实通用模块类型 `C`；iframe 测试等待实际可见 iframe 的宿主监听器就绪后再点击。保留原业务断言，不修改产品行为。流程布局测试等待真实布局 Promise 完成后再检查预览，不延长超时或降低断言。接口归档生成合同的一处未知旧 kind 原值与真实 codec 不一致，按现成生成器更新单字段，并验证全部现有 kind 往返及 Java 消费端，未恢复旧名字的 camel 猜测。

复查发现流程拖线与报告还各自判断开始节点入边、结束节点出边和出边上限，已抽为 schema/validation 中唯一的 `getWorkflowConnectionViolation` 小函数，两处共用。拖线只检查本次连接两端，不运行整份文档校验、不因别处的问题阻止编辑；问题报告的 code、level 和保存发布非阻断行为保持不变。Skill 发布产物已从同一源码重新生成并通过漂移检查。

本轮最终验证（不同范围和定向用例有重叠，不累加为总数）：

| 范围                                 | 结果                                                                                                                                                              |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 全包                          | 37 文件、3597 项通过；119 个快照全部匹配                                                                                                                          |
| Core 全包                            | 29 文件、431 项通过                                                                                                                                               |
| 编辑器宿主全包                       | 78 文件、818 项通过                                                                                                                                               |
| Gateway 全包                         | 28 文件、222 项通过；归档定向 3 项通过                                                                                                                            |
| Workflow 全包                        | 37 文件、256 项通过；含共用连线约束、真实定位及字段提示回归                                                                                                       |
| ER 全包                              | 53 文件、565 项通过，串行完整运行，零失败、零跳过                                                                                                                 |
| Setter / 本体全包                    | 分别 159 / 147 项通过                                                                                                                                             |
| Shell 保存、发布、版本及新建流程身份 | 3 文件、92 项通过                                                                                                                                                 |
| MCP / Bridge / API Writer            | MCP 1003 项通过、1 项 Windows 符号链接权限用例跳过；Bridge 25 项、Writer 27 项通过                                                                                |
| Java 发布 / 归档合同消费             | 发布 85 项、归档消费 34 项通过，均实际执行，未跳过测试                                                                                                            |
| Skills / 插件边界                    | Skills 103 项、边界 5 项通过，生成产物与参考合同对齐                                                                                                              |
| 类型与 lint                          | Schema、宿主、Core、Shell、Preview、相关插件、MCP/Bridge 类型检查通过；5 个 vendor 文件另做严格类型检查；相关 77 个 TS 文件及 vendor 5 文件 ESLint 零错误、零警告 |

最终 UI、Gateway、Workflow 以 `--maxWorkers=2` 运行；ER 以 `--maxWorkers=1` 完整串行运行。ER 前两轮并发测试分别有两个不同的默认 5 秒超时用例，孤立运行及最终完整串行运行均通过；未修改 ER 源码、夹具、业务断言或超时，也不把失败轮次记为通过。完整日志在本机 TEMP 的 `locode-validation-followup-*`、`locode-editor-ui-final-all.*`、`locode-final-gateway-*`、`locode-final-vendor-*`。

本轮最终结果中，所列相关范围没有失败，lint 报错已清除；静态复查未发现校验链路的旧检查器、结果隐藏、属性页聚合问题区或依据问题报告拒绝保存发布的遗留逻辑。MCP 唯一跳过项为 Windows 符号链接权限用例，与统一校验无关，未新增跳过用例或兼容分支。

此次补充复核未重复向 TestDB 发送发布或执行请求；真实三类文件保存、发布与定位验收见第 9.3 节。当前根 ESLint 的 TSX 覆盖边界保持原配置，以对应包类型检查、真实组件回归和格式检查验证，不将已验证范围夸大为全仓所有测试及 lint 全绿。
