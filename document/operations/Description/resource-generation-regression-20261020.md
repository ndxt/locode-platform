# 数据库资源与项目版本参数修复验证记录

日期：2026-10-20（北京时间）。

本轮完成源码修复、自动化测试和本地真实浏览器点击验收。浏览器使用受控 HTTP 模拟后端，页面、命令适配器、命令处理器和 HTTP 客户端使用当前源码；结果不代表客户实机或云端已经更新。

## 问题及修改清单

| 问题 | 修改后的行为 |
| --- | --- |
| 全局数据库列表读取成功后，批量等待所有资源的 `write-state`；任意一个失败便使整个列表失败 | 全局列表只读资源，不再批量建立写基线。单个数据库进入元数据编辑时独立校验，失败不影响其他资源显示；缺基线时禁用元数据写操作 |
| HTTP 200 中的业务错误 611 使列表显示为“暂无数据” | 保留现有业务错误识别；同租户刷新失败保留已显示列表并展示错误，首次失败明确显示错误状态 |
| 切换租户后，旧列表请求仍可能更新页面 | 以租户、用户及视图固定请求作用域，用请求序号丢弃旧结果；切租户清空旧列表 |
| 创建数据库成功后刷新失败，看起来像整个创建失败 | 创建结果与刷新错误分别显示，关闭已完成的新建表单，不自动再次创建 |
| IDE 新建本地数据库、解除关联漏传 `expectedGeneration` | 使用编辑器原始代数；首次加载冻结，后续写入携带原值，普通刷新不升级已建立的基线 |
| IDE 数据字典、校验规则、权限表达式先创建后关联，第二步漏传代数 | 在首个写请求之前校验并捕获代数；关联沿用原值，解除关联处理器同样传递版本 |
| 资源已创建，但关联失败 | 返回 `resourceCreated/resourceId`，提示“已创建但未关联”及资源标识；清除已完成的新建草稿，保留后台资源供管理平台引入，不自动重复创建或删除 |
| 管理平台解除数据库／字典关联，嵌套 `record` 导致顶层代数丢失 | 解除关联适配器明确读取操作参数顶层的 `expectedGeneration` |
| 菜单批量任务在等待或多次写入时重新捕获版本 | 在任务首次异步操作前冻结身份与代数；后续请求前后校验，版本变化后停止批次 |
| 数据范围表单等待校验时可能切换项目 | 在表单异步校验前冻结写入上下文，提交时检查；旧宿主 backend 代理在项目／租户／用户切换或卸载后拒绝调用 |

保持现有 `X-Project-Generation`、共享版本请求头、前后端写入保护；未新增 HTTP 接口，未修改数据库结构、项目软删除规则或历史关联数据。

主要修改位于 dictionary 插件、admin 插件、permission 插件、editor-ui 的 backend 桥以及 shell/preview 的管理命令接线。相关模块 README 已同步更新。

## 自动化验证

| 验证组 | 结果 |
| --- | --- |
| dictionary 插件全量测试 | 4 个文件、36 项通过 |
| permission 插件全量测试 | 15 个文件、95 项通过 |
| preview 真实资源链路、管理平台适配器及现有资源页面回归 | 4 个文件、54 项通过；其中新增资源联动测试 12 项 |
| shell 管理命令、共享数据库版本、资源发布和流程发布回归 | 4 个文件、142 项通过 |
| editor-ui backend 上下文回归 | 13 项通过，包含切换项目后再切回同名项目的旧代理拒绝 |
| PluginContext 边界检查及边界测试 | 检查通过，5 项测试通过 |
| 类型检查 | preview、locode-shell、editor-ui、admin、dictionary、permission 通过 |
| 静态检查 | 修改的已配置 TypeScript 文件 ESLint、插件边界及差异空白检查通过；仓库现有 ESLint 配置未覆盖 TSX，不将其记为 TSX lint 通过 |

上述自动化测试合计 **345 项**，不重复累计同一用例的重跑。主要覆盖：

- 大于 JavaScript 安全整数范围的合法代数字符串原样发送。
- 缺失、前导零、负数或超过 BIGINT 上限的代数，在首个创建请求前阻断。
- 一项资源 `write-state` 返回 HTTP 200、业务错误 611 时，其他资源仍可见。
- 首次加载失败、同租户刷新失败、切租户后旧响应迟到。
- 项目切换后旧资源读取不更新新项目；刷新不替换原版本基线。
- 三类资源创建后绑定使用原始代数，关联失败保留资源标识。
- 管理平台同时传顶层版本和嵌套 `record` 时，版本仍到达最终 DELETE 请求头。
- 菜单初读等待期间或第一笔写入后版本变化，后续写入停止；数据范围延迟提交不会换用新版本。

locode-shell 第一次类型检查遇到本地 core 的旧 `dist` 声明与源码不一致；运行现有 `@local/claude-code-agent-core build` 更新生成产物后复查通过，未修改 core 源码解决该问题。

## 本地浏览器验收

使用项目现有 Playwright Chromium，在独立的开发入口 `resource-regression.html` 实际点击。仅拦截 `/__resource_test_api/` 的 HTTP 响应，不连接客户或云端数据库。

| 场景 | 结果 |
| --- | --- |
| 项目资源页面确认创建本地数据库，再解除外部资源关联 | 通过；POST、DELETE 均携带 `9007199254740993`，结果列表与文件树刷新符合预期 |
| 全局列表包含正常数据库与关联不可用项目的数据库，点击异常资源，再使列表刷新失败 | 通过；异常被明确提示，两条资源仍保留显示 |
| 全局资源创建成功后，下一次列表刷新返回业务错误 | 通过；显示“创建成功”和刷新错误，表单关闭，旧列表保留，创建 POST 只有一次 |

浏览器验收 **3 项通过**。

截图：[项目资源创建与解除结果](../../../locode-www/output/resource-regression-project.png)、[异常资源不清空全局列表](../../../locode-www/output/resource-regression-global.png)。

## 复查入口

在 `locode-www` 根目录执行：

```text
pnpm --filter @shenbi/editor-plugin-dictionary test
pnpm --filter @shenbi/editor-plugin-permission test
pnpm --filter @shenbi/preview test src/features/admin/resource-regression.bindings.test.tsx src/features/admin/application-admin-host.test.ts src/features/admin/AdminDatabaseView.resource-types.test.tsx src/features/admin/AdminApplicationView.local-database.test.tsx
pnpm --filter @shenbi/locode-shell test src/locode/admin-command-bindings.test.ts src/locode/database-project-generations.test.ts src/locode/resource-publication.test.ts src/locode/flow-release-bindings.test.ts
pnpm --filter @shenbi/editor-ui test src/plugins/use-plugin-context.test.tsx
pnpm lint:plugin-context-boundaries
pnpm test:plugin-context-boundaries
pnpm --filter @shenbi/preview test:e2e resource-regression.spec.ts
```

原始日志保存在 `locode-www/output/resource-regression-*.log`。首次启动本地开发服务需要编译依赖，因此浏览器用例给出 120 秒上限；不是对客户服务耗时的测量。

## 交付与现场边界

- 本轮未构建客户镜像、未更新 Ubuntu 离线压缩包、未部署 cloud，也未操作客户数据库；已发送的旧包仍包含旧代码。
- 现场仍需在实际更新后复查双管理员权限、数据库创建及关联、列表刷新、元数据编辑和内网模型；本轮未配置或验证模型。
- 云端具体哪个关联项目已删除、缺失或状态不可用，需要现场只读核对，不能从列表为空直接认定数据库内容已删除。
- 历史关联未自动清理。异常资源可见，但没有合法写入基线时继续阻止编辑；清理或恢复项目须按项目生命周期规则另行处理。
- HTTPS / Web Locks 属于另一项浏览器环境问题，本轮数据库修复没有调整该机制。

后续部署及未完成验收统一跟踪在 [operations backlog](../backlog.md) 的 OPS-05。
