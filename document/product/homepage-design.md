# 乐扣 Locode 产品首页设计方案

2026-11-11 · 首版已实现。静态首页的[页面模板](../../locode-www/apps/documents/homepage/index.html)与[响应式样式](../../locode-www/apps/documents/homepage/style.css)位于 `locode-www/apps/documents/homepage/`。

建议把 5173 的默认首页改为公开的产品介绍页。首次到访的人能看懂乐扣可以开发什么，回访的人可以直接进入研发中心，遇到具体操作问题的人可以直接打开文档中心。首页正文采用静态 HTML，文案、样式和素材归入 `locode-www/apps/documents`。产品帮助继续由现有 VitePress 站点提供。

## 首屏长什么样

![桌面和窄屏首屏提案，展示乐扣品牌、研发中心与文档中心双入口，以及现版设计器界面](assets/homepage-layout.png)

| 位置 | 建议上线文案或素材 | 访客可以做什么 |
| --- | --- | --- |
| 页头 | 左侧「乐扣 Locode」品牌标识。桌面右侧放「文档中心」「研发中心」和账号区。 | 点击品牌回产品首页。两个中心以文字标明用途，熟悉产品的人可以直接进入。 |
| 主标题 | **和 AI 一起开发、维护业务应用** | 第一眼识别这是给应用开发与交付团队使用的平台。 |
| 标题下方 | 从一张业务表到可办理的审批流程，ShenBi 协助起草，开发者在设计器中修改、验证和发布。 | 了解开发助手与开发者各自承担什么工作。 |
| 行动按钮 | **进入研发中心** 为深绿色实心按钮，**文档中心** 为描边按钮。 | 前者进入 ShenBi 系统管理，后者免登录阅读产品帮助。 |
| 产品主图 | 从真实 IDE 的「考勤申请审批列表」画面中裁取页面标题、查询条和设计器边框。图注为「在页面设计器中编辑考勤申请审批列表」。 | 看到实际工作界面。窄屏裁取画布主体，图注仍以正文展示。[现有设计器截图](../../locode-www/apps/documents/docs/public/screenshots/page-designer/overview.png) |

以「乐扣 Locode」作为对外品牌，ShenBi 在正文中作为开发助手名称出现。采用现行 IDE 的乐扣图标，沿用 1.0 的绿色识别色。页面使用白底、深墨色正文和深绿主按钮（建议 `#08634F`），用浅灰边线衬出产品画面。桌面正文建议最大宽度 1200 px，首屏左侧约四成放文字，右侧约六成放截图。手机采用单列，品牌和账号在上，两个中心在主图之前，两枚按钮在 375 px 宽度下都应直接可见。整页自然滚动，截图内的小字另配文字说明。[现行品牌资源](../../locode-www/packages/editor-ui/src/assets/branding.ts) · [乐扣 1.0 首页](https://www.locode.net/#page1)

## 首屏之后讲什么

首页用一笔出库审批回答业务负责人会问的问题，再让开发者按需查看设计器。以下小标题与说明可以直接用于页面。

### 一张出库单，什么时候才算通过？

> 假设仓库要求三人会签。前两人同意后，单据应继续等待；第三人同意，单据才显示已批准。

并排展示三幅带图注的静态画面，手机上按办理顺序纵排。每幅只圈出一个与判断有关的位置。

| 画面 | 给访客看的图注 | 取材要求 |
| --- | --- | --- |
| 设计规则 | **开发者设置会签。** 在流程设计器中确认审批角色和汇聚规则。 | 使用出库会签演示项目的流程配置，保留会签节点与对应属性。 |
| 实际办理 | **前两人同意，单据仍在审批中。** 第三位审批人可以在自己的待办里打开这笔申请。 | 截取同一笔测试单据在第三人待办中的状态，隐去账号和单号中的可识别信息。 |
| 核对结果 | **第三人同意，出库单显示已批准。** 验收人回到业务列表核对最终状态。 | 截取同一演示实例的业务列表，并用图注解释状态。 |

三人会签的等待与办结行为已有指定测试项目的实际 UI 验收。首版将验收中的三个状态绘为静态图解，标注「办理示意」。要换成「平台演示」实拍，应先在可公开的同一实例中采集上述三帧。现有帮助站的流程截图用于考勤示例的编辑器介绍。[首版办理示意](../../locode-www/apps/documents/homepage/approval-story.html) · [审批办理验证记录](../workflow/process/2026-11-03-approval-macro-ui-acceptance.md)

### 这笔业务用到哪些设计器？

用四个短条目连接同一笔业务的不同开发任务。每项标题链接到现有帮助文章，正文保持一句话。桌面可排两列，首屏下沿也可直接展示这四个文档快捷链接；手机保留正文中的纵排条目。

| 条目 | 首页文案 | 文档落点 |
| --- | --- | --- |
| 数据建模 | 连接业务数据库，查看出库单的表结构和数据关系。 | [数据库与数据模型](../../locode-www/apps/documents/docs/guide/database-modeling.md) |
| 页面设计 | 搭建申请表和列表，让经办人填写申请、查询办理状态。 | [页面设计器](../../locode-www/apps/documents/docs/guide/page-designer.md) |
| 接口编排 | 在 Gateway 画布上组织取数与写回步骤，调试接口执行过程。 | [接口编排](../../locode-www/apps/documents/docs/guide/api-gateway.md) |
| 工作流 | 设置审批角色、节点和流转规则，让待办送达对应人员。 | [流程管理](../../locode-www/apps/documents/docs/guide/admin-tools/flow.md) |

页尾用两个任务收束页面。「第一次使用乐扣？」链接文档中心的快速开始；「已有项目？」链接研发中心。页脚沿用部署配置允许展示的品牌信息。页面对外描述以当前平台能力和演示记录为依据，客户标识、节省工时、兼容性或成功率如需刊登，应先取得对应的授权或版本证据。[快速开始](../../locode-www/apps/documents/docs/quick-start/index.md) · [平台介绍](overview.md) · [首批用户与验证假设](../blueprint/Description/strategy.md)

## 静态首页怎么接入现有宿主

首页模板、样式及构建代码集中维护在 `locode-www/apps/documents/homepage/`。现有的 `docs/` 继续维护帮助文章。首页插件把同一份正文和按部署前缀生成的链接注入宿主 `index.html`，开发服务与生产构建共用该模板。根地址跳转到 `home`，首页响应中包含完整 HTML。页内材料随制品发布，内网部署可以直接加载图片、样式和系统字体。[首页构建插件](../../locode-www/apps/documents/homepage/vite-plugin.ts) · [文档构建入口](../../locode-www/apps/documents/scripts/build-host-documents.mjs)

本地开发与默认生产部署使用相同的页面路径。产品首页位于 `/home`，文档中心位于 `/documents/`，应用运行端位于 `/applications/`。

| 页面 | 本地地址 | 打开后的行为 |
| --- | --- | --- |
| 产品首页 | `http://localhost:5173/` → `/home` | 自动跳转到静态首页，提供文档中心和研发中心入口。 |
| 系统管理（研发中心） | `http://localhost:5173/admin` | 恢复当前用户上次使用的可访问租户。 |
| 指定租户的系统管理 | `http://localhost:5173/admin?topUnit=<租户ID>` | 在当前用户有权访问时打开指定租户。 |
| 应用开发 IDE | `http://localhost:5173/ide`、`/ide?id=<应用ID>` | 默认展示「打开应用」选择页，可从租户应用或最近项目进入 IDE。带应用 ID 的链接直接打开指定项目。 |
| 文档中心 | `http://localhost:5173/documents` | 打开产品操作指南。文章可通过 `/documents/` 下的地址直接访问和刷新。 |
| 开发态项目文档 | `http://localhost:5173/helpdoc?id=<应用ID>` | 从 IDE 工具栏的「项目文档」打开当前应用的文档。 |
| 应用运行首页 | `http://localhost:8890/applications/<应用ID>/app` | 打开该应用的默认框架。 |
| 运行态业务页 | `http://localhost:8890/applications/<应用ID>/page/<页面ID>` | 默认在应用框架内打开。加 `view=standalone` 可独立显示，加 `__locodePreview=draft` 可预览草稿。 |
| 运行态项目文档 | `http://localhost:8890/applications/<应用ID>/helpdoc` | 从运行框架的「项目文档」打开该应用的文档。 |

运行端把应用 ID 放在请求路径中，Nginx 可以用 `/applications/<应用ID>/` 将该应用的首页、业务页和项目文档转发到同一服务。默认部署共用运行端静态资源和后端 API。

未知地址显示「404 页面不存在」。平台未识别的地址可立即或在 5 秒后返回 `/home`；文档中心 `/documents/` 下不存在的文章则返回文档中心首页 `/documents/`。应用运行端（8890）只在当前地址能确定应用 ID 时提供「返回应用首页」，5 秒后返回该运行端的 `/applications/<应用ID>/app`；没有应用 ID 时保留 404，不提供链接或自动跳转。

系统管理、IDE 和文档中心左上角的 ShenBi 图标返回产品首页。文档中心图标旁的「Locode IDE」文字返回文档中心首页。

首页和文档中心在登录后显示头像、姓名和退出按钮，退出后原地显示登录与注册。登录与注册从管理入口的 `#login`、`#register` 打开，`redirect` 保存原页面的同源路径、查询参数和锚点。

首屏正文、主图和两个中心的真实链接随 HTML 输出。账号信息是渐进增强，仅在客户端恢复现有会话，返回地址沿用同源校验。禁用 JavaScript 仍可阅读首页、查看两个目标地址和打开静态帮助；研发中心及认证沿用现有应用的脚本要求。认证服务暂时不可用时保持首页可读。[账号与入口地址](../../locode-www/apps/documents/src/portal-session.ts) · [登录回跳处理](../../locode-www/apps/locode-shell/src/locode/useLocodePreviewHost.tsx)

## 上线验收

1. **首次访问与静态交付**。分别打开本地 5173、默认容器路径和一个自定义部署前缀。检查 HTML 响应本身含标题、主图替代文本和两个入口；匿名访问无需登录。阻断外网与后端 API 后，正文和本地素材仍可阅读。
2. **入口与会话**。从首页分别跟随两个主按钮。用访客和已登录账号验证研发中心的实际落点，验证登录、注册入口、同源回跳、跨标签页退出后的账号区。打开一篇帮助文章后登录，确认仍能回到该文章。
3. **原有入口**。直接打开带项目参数的 IDE 和项目文档，分别点击系统维护、IDE、8890 框架工具栏的问号。再从首页进入研发中心，使用浏览器后退、前进和刷新，检查首页和系统管理都能按地址恢复。
4. **版式与内容**。在 1440、768、375 px 和键盘操作下检查双入口、可见焦点、图片说明、无横向滚动；正文与按钮达到常规文本 4.5:1 的对比度。让首次使用者查到页面设计指南，让回访成员进入自己的研发环境。出库会签的三张图须能对应同一次演示的规则、待办与最终单据。

## 首页调研依据

2026-11-11 访问乐扣 1.0 和蓝图列出的 19 组国内外产品的公开首页或官方产品落地页，比较首屏文案、入口和演示组织方式。下表记录各组在本方案中的具体用途。蓝图中的平台能力比较可另查[竞品研究](../blueprint/Description/landscape.md)。

| 参考对象 | 在首页看到的做法 | 本方案的取舍 |
| --- | --- | --- |
| 乐扣 1.0 | 绿色首屏和联合品牌标识，顶栏有帮助中心、在线试用。后续整屏依次讲业务建模、数据处理引擎、页面设计、工作流。 | 延续乐扣品牌和四项能力。将两种访问意图落实为当前可用的两个中心，用自然滚动和 HTML 文本提升阅读体验。[首页](https://www.locode.net/#page1) · [引擎展示](https://www.locode.net/#page3) · [工作流展示](https://www.locode.net/#page5) |
| 腾讯 CloudBase、Dify、Microsoft Power Apps | CloudBase 的文档与控制台、Dify 的文档与开始使用都有独立入口。Power Apps 把试用和产品导览放在同一首屏。 | 第一屏同时服务想了解产品和要进入项目的人，两枚按钮直接写目的地。[CloudBase](https://cloudbase.net/) · [Dify](https://dify.ai/) · [Power Apps](https://www.microsoft.com/en-us/power-platform/products/power-apps) |
| Retool、Bubble、Lovable、百度秒哒 | Retool 以提示词和编辑器实图介绍构建；Bubble 让访客选择 Web 或移动应用；Lovable 直接进入构建；秒哒以用途与成品示例帮助理解。 | 展示真实工作界面，给出一件能理解的任务；想动手的访客由「进入研发中心」承接。[Retool](https://retool.com/) · [Bubble](https://bubble.io/) · [Lovable](https://lovable.dev/) · [百度秒哒](https://www.miaoda.cn/) |
| 钉钉宜搭、飞书妙搭与 aily、明道云 HAP | 宜搭区分搭建和问办；妙搭提供帮助、登录和案例，aily 用工作任务演示助手；明道云把应用构建、工作流及权限分项说明。 | 用开发者设置规则和业务人员办理待办这两个动作，讲清两类使用者。[宜搭](https://www.aliwork.com/) · [飞书妙搭](https://miaoda.feishu.cn/landing) · [aily](https://aily.feishu.cn/universal/landing) · [明道云](https://www.mingdao.com/) |
| 网易 CodeWave、Mendix、OutSystems | 网易数帆产品页用界面图介绍数据模型、页面、逻辑与流程；Mendix 按工具与用例导航；OutSystems Mentor 按生成、架构和评审讲开发过程。 | 首屏给出成品画面，第二屏展示业务任务，具体工具能力再链接使用指南。CodeWave 独立域名访问超时，本次采用网易数帆产品页。[网易数帆](https://www.163yun.com/product/lcap) · [Mendix](https://www.mendix.com/) · [OutSystems Mentor](https://www.outsystems.com/platform/mentor-ai-app-generation) |
| 泛微、致远互联、Appian | 泛微 e-workflow 按设计、搭建、执行和业务角色讲流程；致远按公文、合同、项目等业务分类；Appian 从关键业务流程进入部门用例。 | 以一张单据贯穿三个角色视角，让办理人与验收人都能判断流程走到哪里。[泛微](https://workflow.weaver.com.cn/home/) · [致远互联](https://www.seeyon.com/) · [Appian](https://appian.com/) |
| Salesforce Agentforce、ServiceNow、Palantir | Agentforce 用具体岗位任务组织演示，ServiceNow 提供工作入口和短演示；Palantir AIP 把 AI 建议、人工判断和底层逻辑分步呈现。 | 采用三幅可独立阅读的带图注画面，每幅明确由谁操作、看到什么结果。[Agentforce](https://www.salesforce.com/agentforce/) · [ServiceNow AI Agents](https://www.servicenow.com/products/ai-agents.html) · [Palantir AIP](https://www.palantir.com/platforms/aip/) |
