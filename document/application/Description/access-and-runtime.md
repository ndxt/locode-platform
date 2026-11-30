# 应用访问与运行配置

本文说明应用登录页、框架页、业务入口和运行参数的现行合同。设置界面由 [app-settings](../../../locode-www/packages/editor-plugins/app-settings/README.md) 维护；运行模板和接入规则见[内置页面目录](../../../locode-www/apps/applications/src/builtin_pages/README.md)。方案权衡、实施步骤和当时的验收证据保存在[过程记录](../process/access-and-runtime-plan.md)。

## 页面引用与默认值

配置存储在 `F_APPLICATION_INFO.APP_SET_UP`，不另建页面配置表。`loginPage` 与 `frameworkPage` 使用完整引用对象：

```ts
type ApplicationPageRef =
  | { source: 'builtin'; id: string }
  | { source: 'platform'; id: string };
```

| 字段 | 含义 | 未配置时 |
| --- | --- | --- |
| `loginPage` | 后台要求认证或用户主动登录时显示的页面 | `builtin / login-default` |
| `frameworkPage` | 应用导航、用户区和业务内容的框架页面 | `builtin / framework-default` |
| `pageCode` | 框架内容区的默认业务页面，保存实际平台页面 ID | 按当前可访问菜单自动选择；无可访问项时展示空状态 |

来源由 `source` 决定，不通过 ID 前缀推断。平台来源使用已同步的真实页面资源 ID，不使用 VFS 节点 ID。登录页和框架页可选择当前应用的 PageSchema 或 React 页面；业务入口也支持移动页面。内置登录模板不能作为框架，内置框架不能作为业务入口。

缺失、null 或空字符串表示尚未配置，设置和运行端使用明确默认值；打开设置或读取应用不自动回填数据库，不推进项目修订。非空字符串、非法来源、未知内置 ID、失效的平台页面按配置错误处理，不静默改选另一个页面。两个引用必须原子替换，不能仅提交 `source` 或 `id`。

业务页选择优先级为显式页面路由、`pageCode`、可访问菜单首项。框架自身不得成为其业务入口，也不能通过 Model 递归挂载自身。业务页统一使用 `/applications/{applicationId}/page/{pageId}`，默认在应用框架内显示。手机壳和 IDE 独立预览时在同一地址添加 `view=standalone`。

## 内置模板与平台页面

内置实现位于 `locode-www/apps/applications/src/builtin_pages/`：

- `login/default`：默认账号、企业目录与验证码登录页面。
- `framework/default`：默认导航、用户区域与业务内容布局。
- [`framework/assistant`](../../../locode-www/apps/applications/src/builtin_pages/framework/assistant/index.tsx) 提供应用的助手工作区，管理会话区与右侧业务页签的布局，内置 ID 为 `framework-assistant`。
- `shared`：真正共用的展示组件和样式。
- `registry.tsx`：稳定内置 ID 到组件的唯一注册入口。

认证、路由、菜单、页面读取、IM 连接和反馈状态由 `runtime/application_pages` 宿主提供，模板负责展示。模板目录使用小写和 `snake_case`，样式限定在自身根节点。新增模板同步 schema 目录元数据、设置中英名称、运行注册、后台 `ApplicationConfigurationFields.validatePageRef` 的 ID/角色校验和验证；目录重命名不改变已保存的稳定 ID。

平台登录页在未登录时独立展示。宿主提供账号/企业目录登录、验证码、租户目录、提交状态与错误提示，页面通过共享运行组件或受控回调使用这些能力，不自行保存 token。正式运行读取已发布页面，并使用真实页面资源身份；不能依赖 IDE 节点解析。登录页依赖受保护数据时须显示依赖错误，避免反复打开自身。

平台框架通过共享 `ApplicationPageHostProvider` 接入运行能力：

| 组件 | 职责 |
| --- | --- |
| `ApplicationOutlet` | 挂载当前业务页面及加载、错误、空状态；框架中须有一个持续挂载的内容插槽 |
| `ApplicationMenu` | 展示服务端运行菜单并使用宿主导航 |
| `ApplicationUserMenu` | 展示当前用户或访客状态以及登录、退出入口 |
| `ApplicationImEntry` | 在配置顶部 IM 入口时提供明确挂载位置 |

框架实例由应用、框架引用和会话身份确定；普通业务路由切换更新 Outlet，不重建框架。切换应用、框架或用户时重建相应状态。PageSchema 使用运行组件和宿主参数；React 使用同一宿主模块实例及允许的 `@shenbi/locode-runtime-components`，回调和运行状态不写入页面 JSON。PageSchema 的 Outlet 声明由结构校验，React 由实际挂载检查；不能把源码字符串匹配当成完整能力证明。

IM 与反馈等宿主能力不随模板重复连接或消失。浮动 IM 统一由宿主挂载；顶部入口要求框架提供相应插槽。访客不初始化需要用户身份的 IM、反馈和修改密码能力。

### 业务助手框架试用版

在「访问与运行 → 首页面 → 框架内置」选择「业务助手框架」，保存为 `appSetUp.frameworkPage = { source: 'builtin', id: 'framework-assistant' }`。`appSetUp.optAgent` 是应用业务助手的运行策略，框架和页内气泡均按该策略检查准入、工具和附件。[业务助手架构](../../business-assistant/Description/architecture.md)

桌面 Web 中，左侧会话列表和中间对话共用一个 `AgentBubble`，右侧由 `ApplicationWorkspace` 承载业务页签。两条分隔线均可拖动调整栏宽，也可以用 Tab 键选中分隔线，再按左右方向键微调。登录用户的助手区与业务区宽度比例随应用个人设置保存，刷新或再次打开同一应用时恢复。切换业务页签保留当前对话。窄屏可以在对话和业务区之间切换。正式应用登录后启用框架助手，访客可打开获授权的业务页，草稿预览在助手区显示正式运行提示。[栏宽存储与同步](../../platform/Description/application-runtime-storage.md#框架与组件如何使用应用个人设置) · [框架布局](../../../locode-www/apps/applications/src/builtin_pages/framework/assistant/index.tsx) · [宿主装配](../../../locode-www/apps/applications/src/runtime/application_pages/ApplicationRuntimeLayout.tsx)

| 用户操作 | 框架行为 |
| --- | --- |
| 从对话打开正式页面 | 页面作者在已发布的 `paramsSchema` 中声明可接收的参数。用户在导航卡补齐缺项并点击打开，服务端复核后，框架用目标参数构造业务页 URL。同一页面和参数可复用已有页签，不同参数可并列打开。默认页签名称来自正式页面或对应菜单，页面也可设置动态标题。[页面入参](../../page/Description/contracts.md#可带参打开的页面) · [导航合同](../../business-assistant/Description/contracts.md#页面导航与返回) |
| 打开 API 补参表单 | 点击对话中的「打开补参表单」，右侧出现当前会话的临时页签。关闭前同步输入，失败时保留表单。重新打开可继续编辑已同步的草稿；取消和提交均通过表单中的独立操作触发。[办理与回执](../../business-assistant/Description/contracts.md#提交与回执) |

启用页签恢复时，正式业务页的普通查询参数可进入当前浏览器标签的恢复快照。临时 API 表单由私人会话恢复已保存的草稿。框架显示的会话和业务页签属于应用运行态；IDE 中生成和发布页面由 ShenBi 的工件流程负责。[页签存储](../../platform/Description/application-runtime-storage.md#浏览器偏好与页签恢复) · [IM 私人会话](../../im/Description/contracts.md) · [ShenBi 工件流程](../../shenbi/Description/artifact-lifecycle.md)

目前导航参数用于打开页面时初始化。私有内存预填和右侧编辑页面入参是框架后续设计；已发布桌面 JSON 报表可通过 `assistantActions` 接入原页签查询及授权结果回传。[工作区页面查询](../../business-assistant/Description/contracts.md#工作区页面查询) · [框架后续设计](../process/framework-assistant-plan.md#后续设计) · [页面交互方案与阶段复盘](../../business-assistant/process/page-interaction-plan.md)

## 匿名、认证与运行菜单

会话是否存在与是否展示登录页分别判断。运行端恢复已保存的会话；没有会话时可以读取后台允许匿名访问的配置、页面与业务数据，不预先强制显示登录页。选择登录模板不会改变任何 API 的授权。

后台明确要求认证，或用户主动选择登录时，应用级协调器记录原目标并打开所选登录页。同轮并发认证响应合并处理，恢复后仍要求认证则显示诊断，避免循环。403、页面不存在和网络异常分别保留其错误，不等同于登录失效。登录成功刷新菜单和会话并恢复原路由读取，不自动重放保存、删除等业务写请求。

`GET /app/runtime/{applicationId}/menus` 是运行菜单入口。登录用户沿用实际用户的模块授权；访客仅获得匿名角色的 `M` 授权菜单及必要纯目录祖先。`public` 的租户登录用户公共权限不等同于匿名权限。无可访问菜单返回空集合，显式路由和 `pageCode` 仍由后台判断访问权限。运行菜单不开放 IDE 模块管理接口。

退出或切换用户清理身份相关的页面/菜单缓存和连接，再根据后台访问结果进入匿名页面或登录页面。IDE 仍要求开发身份，不因复用认证 hook 而变为匿名工作区。

## 设置保存与模板参数

“访问与运行”集中管理页面工作区、登录页、框架首页、默认业务入口、限制登录权限、禁用心跳、IM 和日志级别；多页签模式附带页签恢复及菜单策略。表单布局与具体可选项以 [app-settings 说明](../../../locode-www/packages/editor-plugins/app-settings/README.md) 为准。

下拉项显示来源与平台资源路径，打开时刷新资源列表；失效绑定保留并标明原因。设置使用读取时的 `projectRevision` 字符串进行 CAS，成功后重读详情。普通设置只提交其负责的项目资料与 `appSetUp` 补丁，保留其他扩展及 `im` 未知字段；Git 配置、项目身份和计数字段通过独立合同维护。

`powerLimit`、`heartbeat` 作为 `configuration` 参数交给框架模板。`heartbeat: true` 表示禁用心跳；当前默认框架没有主动执行这两个开关，不能将保存成功解释为它们已控制运行行为。每个模板需说明实际支持情况，后台权限独立生效。

`im.enabled` 缺省关闭；入口位置为 `right-bottom`、`left-bottom` 或 `header`。关闭 IM 保留位置选择；刷新应用配置后生效，不能与用户本地外观偏好混用。`appSetUp.i18n` 是语言字符串，接受 `zh_CN`、`zh_TW`、`en_US`，不是布尔开关。

## 引用、快照与恢复边界

配置保存校验引用结构、真实页面身份、同应用归属和回收状态；允许先绑定开发页面。正式运行使用正式定义及实际登录/框架能力。页面回收与永久删除须处理当前登录页、框架页、业务入口引用，并遵守配置与页面写入的并发保护。

只有 `source=platform` 的 `$.appSetUp.loginPage.id`、`$.appSetUp.frameworkPage.id` 形成平台页面引用，内置 ID 保持原值。跨项目模块导入保留目标应用的 `appSetUp`、登录页、框架页和业务入口，不以来源全局设置覆盖目标配置。

Git 存储与应用配置编辑的校验职责不同：同应用 FULL DRAFT 保存与恢复完整保留 `appSetUp` 原生 JSON；静态引用提取不把运行配置完整性变成 Git 存储门禁。顶层 Git 凭据、IM 运行身份及计数器不随包重放。发布快照、交换范围和历史恢复的具体规则见[项目版本与内容交换](workspace-exchange.md)及[操作合同](operation-contract.md)，不得沿用过程方案中的旧校验假设。

## 代码与验证入口

后台规则集中在 `ApplicationConfigurationFields`、`ApplicationManagerImpl`、`ApplicationRuntimeController` 和版本引用/恢复管理器；前端目录元数据位于 `@shenbi/schema/types/application-runtime.ts`，运行装配位于 applications 的 `runtime/application_pages`。验证应分别覆盖默认值只读、原子配置更新、失效引用、匿名菜单、认证恢复、两类平台页面、Outlet/IM 插槽以及导入/恢复保护；执行证据写入 `process/`，不把构建成功当作真实运行验收。
