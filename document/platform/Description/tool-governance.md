# Agent 工具治理与能力边界

## 两类助手与资料归属

同一张业务页面可以先由开发者在 IDE 中设计，发布后再由业务用户通过助手打开。页面的发布契约把这两个入口连起来。排查问题时，先定位当前用户在哪个宿主操作，以及要核实的是工件、业务结果、页签还是会话。

| 要回答的问题 | 负责领域 | 从哪里核对 |
| --- | --- | --- |
| 谁帮助开发者设计、修改、验证和发布工件？刷新 IDE 后怎样继续开发？ | ShenBi 开发助手。Max 和 Mini 在项目上下文中使用开发工具与 Skills，工件按各自的保存和发布规则生效。开发会话与附件保存在当前浏览器的项目库中。 | [开发助手架构](../../shenbi/Description/architecture.md) · [IDE 开发会话的保存与恢复](../../shenbi/Description/contracts.md#ide-开发会话的保存与恢复) |
| 业务用户能查询什么、能打开哪一页、如何补参与确认办理？ | 应用内业务助手（AgentBubble）。Node 发现并编排当前应用的正式能力，Java 按当前业务身份核验权限、执行并返回结果。页面参数、业务动作和统计口径由应用工件声明。 | [能力来源与权限](../../business-assistant/Description/architecture.md) · [导航和办理合同](../../business-assistant/Description/contracts.md) |
| 左侧会话和右侧工作区怎样配合？谁负责新开、切换和恢复页签？ | 应用运行宿主。`appSetUp.frameworkPage` 选择内置模板 `framework-assistant`，框架复用 AgentBubble，承载正式页面及临时 API 补参页签。`appSetUp.optAgent` 是业务助手运行设置。 | [业务助手框架试用版](../../application/Description/access-and-runtime.md#业务助手框架试用版) · [浏览器偏好与页签恢复](application-runtime-storage.md#浏览器偏好与页签恢复) |
| 已保存的业务聊天记录从哪里恢复？谁能读取？ | 同一用户在目标应用和助手中可读取本机普通问答。已同步的 API 补参草稿、办理卡、回执和原有服务端历史从 IM 恢复，Java 核验目标应用的租户和当前用户。个人模型选择也保存在浏览器。 | [业务助手私人会话](../../im/Description/contracts.md#业务助手私人会话) · [运行端浏览器存储](application-runtime-storage.md) |

例如，助手能识别目标报表，但打开后筛选条件为空，应依次核对发布页的参数声明、导航卡的实参、框架打开的路由以及页面对参数的消费。若重新打开会话后找不到办理卡，应查该用户的私人会话及卡片修订。两类问题分别有可以独立核对的证据。[页面合同](../../page/Description/contracts.md) · [业务助手验证](../../business-assistant/Description/testing.md)

## 平台中的智能助手和协作角色

| 使用者看到的角色或入口 | 现有能力与启用范围 |
| --- | --- |
| IDE 开发助手 ShenBi Max、Mini | 两种引擎各自运行模型循环，共用宿主提供的项目上下文、Skills 和工具。Max 使用 Claude 运行时，Mini 使用 Pi。会话归原引擎。[引擎与宿主](../../shenbi/Description/architecture.md) |
| ShenBi 委派的子代理 | 开启委派后，通用职责为 `analyze`、`implement` 和 `verify`。受管的页面与 API writer 在绑定的开发工单内使用专用工具，API writer 仍属显式试点。父助手对集成和最终交付负责。[子代理合同](../../shenbi/Description/contracts.md#三类子代理) · [专用代理评测](../../shenbi/Description/evaluation.md) |
| 外部开发 Agent | Codex 等外部客户端可以通过本地 stdio MCP 使用平台开发工具。模型循环由客户端提供，平台按其开发身份及目标工件授权。[外部 MCP](../../mcp/Description/architecture.md) |
| 应用内业务助手 | 页内气泡和 `framework-assistant` 中的会话复用 AgentBubble 和同一业务运行时。Profile 可表达应用专用说明，正式页面、API 和当前业务用户权限决定实际可执行的工作。[业务助手架构](../../business-assistant/Description/architecture.md) · [运行合同](../../business-assistant/Description/contracts.md) |
| 手机开发助手客户端 | `apps/mobile-agent` 保留手机端和配对中继，IDE 已移除桌面配对入口。当前业务助手的桌面工作区由应用运行宿主提供。[手机端范围](../../frontend/Description/mobile-agent.md) |

Skills 为助手提供按需读取的指引。Java DDE 和工作流执行业务，`locode-timed-task-agent` 负责调度和消费作业。它们都可以是任务链的一环，判断最终结果时应读取实际执行者的回执。[进程职责](../../operations/Description/architecture.md) · [DDE 作业](../../dde/Description/jobs.md)

## 工具与权限

| 入口 | 工具从哪里来，谁执行 |
| --- | --- |
| IDE 内开发 | ShenBi 通过编辑器宿主和 RuntimeTool 使用工件协议，按工件的实际保存、读回及发布回执判断进度。[ShenBi 工件生命周期](../../shenbi/Description/artifact-lifecycle.md) |
| 外部工具开发 | 外部开发 Agent 使用独立的 `locode-mcp` stdio 进程，通过 HTTP 访问 Java，按开发身份核验权限，使用相应工件的暂存、提交与回读协议。[外部开发 MCP](../../mcp/README.md) |
| 应用内办事 | `/dde/meta/mcp-tools` 是发现已发布业务 API 的 HTTP 元数据入口。页面目录、菜单和本人待办分别按各自的资格取得。已有目录或会话中的旧卡都不能代替执行时的服务端核验。[DDE 工具发现](../../dde/Description/tool-discovery.md) · [平台权限](permission-model.md) · [业务助手运行合同](../../business-assistant/Description/contracts.md) |
| 业务助手操作右侧报表 | 正式桌面 JSON 页面通过 `assistantActions` 声明筛选、查询方法和可选结果字段。工作区绑定具体页签，Node 复核原会话、目标应用、权限和已发布来源，Java 按当前业务身份执行声明的只读 GET。页面和对话共用这次查询，IM 在原卡片保存完成回执。[页面作者合同](../../page/Description/contracts.md#供业务助手执行的页面查询) · [工作区页面查询](../../business-assistant/Description/contracts.md#工作区页面查询) · [IM 私人会话](../../im/Description/contracts.md#业务助手私人会话) |

工具名称、输入输出与可用性由相应注册代码和当前发现结果决定。随包 Skills 由[代码目录](../../../locode-www/skills/)维护。助手选择的业务动作需要有应用契约可循，业务数据以正式接口、页面或流程的结果为准。

## 如何评估新能力

带参数打开正式页面已有商机报表样本。评估右侧报表操作时，分别验证「保留手工筛选，在当前页继续查」和「从业务问题找页，执行查询并答复」。两条路径均需核对实际页签、条件、来源及执行次数。数值答复还需与同一业务身份独立查询的正式结果核对。商机试点的现场证据和未验项随验证记录更新。[能力建设方案](../../business-assistant/process/capability-plan.md) · [页面交互阶段复盘](../../business-assistant/process/page-interaction-plan.md#2026-11-20-阶段复盘) · [商机试点](../../business-assistant/Description/testing.md#部门商机统计页的受控查询试点)
