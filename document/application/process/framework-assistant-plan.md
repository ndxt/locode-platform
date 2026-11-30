# 业务助手框架 framework-assistant 设计与实施计划

2026-11-19 的初始设计基线为 `c8f9bd9a9`。模板名 `assistant` 指整个工作区，首个接入者是应用业务助手，后续可承载其他助手或业务交互。设置路径、使用说明和当前行为见[应用访问与运行配置](../Description/access-and-runtime.md#业务助手框架试用版)。

## 已实施的框架设计

| 取舍 | 实现与入口 |
| --- | --- |
| 工作区与助手策略分别配置 | 模板目录为 `framework/assistant/`，当前内置 ID 为 `framework-assistant`。早期试用 ID `optAgent` 在提交 `6a791ea08` 中改名；`appSetUp.optAgent` 始终是应用业务助手的策略键。应用通过现有项目设置保存框架引用。[共享目录](../../../locode-www/packages/schema/types/application-runtime.ts) · [Java 配置校验](../../../locode-platform-core/src/main/java/net/locode/platform/application/utils/ApplicationConfigurationFields.java) |
| 会话持续挂载 | 框架复用一个内嵌 `AgentBubble` 展示会话列表和对话。它使用 `default` Profile，可继续查看本人在同应用、同 Profile 下的已有会话。对话区和右侧业务区分别挂载，切换页签保留正在编辑的消息。宽屏按网格分栏，窄屏可切换两区。[助手装配](../../../locode-www/apps/applications/src/runtime/application_pages/AgentFrameworkAssistant.tsx) · [框架布局与样式](../../../locode-www/apps/applications/src/builtin_pages/framework/assistant/) |
| 正式页面复用应用工作区 | 单个 `ApplicationOutlet` 承载业务页面。导航卡经服务端复核后，以 `target: 'tab', reuse: 'match'` 打开正式路由。同一页的不同参数可以保留多个实例。正式页签使用现有菜单、标题、未保存保护和恢复设置。[运行布局](../../../locode-www/apps/applications/src/runtime/application_pages/ApplicationRuntimeLayout.tsx) · [页签控制器](../../../locode-www/apps/applications/src/runtime/workspace/controller.ts) |
| 在当前页签继续查 | 对已发布且声明 `assistantActions` 的桌面 JSON 页面，宿主在用户发送消息时绑定当前页签实例和筛选编辑版本。用户点击「应用并查询」后，页面只改本次指定的字段。期间改过筛选或原实例失效时，需要重新提问。[工作区页面查询](../../business-assistant/Description/contracts.md#工作区页面查询) |
| 根据问题找到页面并查询 | 助手根据已获授权的查询动作找到报表，宿主等待本次打开的实例就绪。新页签直接执行声明的查询，复用已有页签遇到冲突筛选时暂停。页面和原会话使用同一次查询的结果，能否答数取决于正式接口的输出声明和实际响应。[页面声明](../../page/Description/contracts.md#供业务助手执行的页面查询) · [阶段复盘](../../business-assistant/process/page-interaction-plan.md#2026-11-20-阶段复盘) |
| 页面入参与 API 办理各用原有编辑器 | 正式页面缺参时在对话导航卡中编辑，点击打开后由 PageSchema 或 React 页面消费公开的路由参数。API 办理卡的编辑器可在右侧打开；工作区同时承载一个临时补参页签。关闭时先同步，成功后可从原会话重开。激活该页签时地址栏保留最近的正式页。[页面参数](../../page/Description/contracts.md#可带参打开的页面) · [工作区临时页签](../../../locode-www/apps/applications/src/runtime/workspace/ApplicationWorkspace.tsx) |

框架负责承载页面和交互位置。目标发现、参数校验、提交及业务回执由业务助手负责；私人会话由 IM 按认证身份、应用和租户保存。由 ShenBi 生成页面时，页面参数和初始化逻辑随应用工件保存、验证和发布。[业务助手交互合同](../../business-assistant/Description/contracts.md) · [私人会话](../../im/Description/contracts.md) · [ShenBi 工件生命周期](../../shenbi/Description/artifact-lifecycle.md)

## 后续设计

下面两项是页面入参的后续设计。公开路由参数已经支持首次初始化。

| 方案 | 待解决的问题与验收条件 |
| --- | --- |
| 页签私有内存预填 | 为确实不宜进入 URL 的输入设计实例级内存传递，让 PageSchema 和 React 在首次初始化时取值。需验证同页不同记录彼此隔离，地址、历史及可恢复快照不含私有值。刷新导致实例失效时提示从会话重新打开。普通业务页签继续按应用的恢复设置工作。[现有页签存储](../../platform/Description/application-runtime-storage.md#浏览器偏好与页签恢复) |
| 将页面入参编辑移到右侧 | 候选设计复用导航草稿身份和参数校验，在右侧完成编辑、同步并打开正式页签。实施前需确定它与 API 补参共享临时位置时的切换、输入保留和恢复行为。 |

初稿还提出拖动桌面分隔线调整宽度。试用版采用固定网格比例和窄屏切换，原交互设想保留为设计记录。

## 框架联调待验

商机应用修订 393 已以 codefan 记录首次开页和原页签续问的两轮真实查询。每轮月新增与金额接口各派发一次，原会话答复与同账号独立查询一致。[商机统计试点记录](../../business-assistant/Description/testing.md#商机报表发布后的原页跨年续问)

2026-11-23，TestOnt01 普通申请人在第二个浏览器从事项列表找回原卡，在框架右侧修改并确认，另一端的正式查询按业务键只返回一条草稿。两个浏览器均可重读同一办理结果。建卡使用已授权的公开接口。历史导航卡恢复正式页进入本次办理的连续场景仍待验证。[实际环境与边界](../../business-assistant/Description/testing.md#2026-11-23-意图选路与本机问答)

APP-12 的完整现场目标是在框架中，以普通业务角色走通「从历史会话打开正式页 → 打开右侧 API 补参 → 明确确认办理 → 独立回读业务结果」。分别记录会话、导航目标、实际回执、读回结果和测试环境。页面能打开、出现表单、取得模拟成功响应，分别只证明对应步骤。助手其他宿主已验的办理和撤权场景可查领域验证记录。[应用待办](../backlog.md) · [业务助手验证范围](../../business-assistant/Description/testing.md)

## 试用版验证记录

2026-11-19，本地应用端定向验证 65 项通过，IDE 设置 17 项、schema 5 项、Java 应用配置 7 项通过。应用端生产构建通过。全量应用测试 536/537，现有文件下载用例在 JSDOM 的 `FileReader` 读取 `Blob` 时失败，单独运行可复现。Chromium 使用拦截的认证和业务响应，覆盖桌面三栏、窄屏切换、菜单与会话导航、正式页签及补参切换。关闭补参页签触发一次草稿同步，地址、浏览历史与页签快照均未记录 API 草稿。真实业务写入和回读留在 APP-12 验收。

8080 用原应用配置与 classpath 重启，直连登录配置返回业务码 0，未登录读取当前用户返回 401，8890 和 5173 的登录配置代理均返回业务码 0。当时已验证既有设置接口可保存业务助手框架的试用标识，沿用现有 HTTP 合同和数据库表。

2026-11-20，下载用例改为直接读取响应 `Blob` 的原始字节，覆盖二进制内容和中文文件名。应用端全量复验通过 537/537，TypeScript 类型检查通过。
