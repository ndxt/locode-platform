# @locode2/mcp 6.0.0

配套 `@locode2/skills@6.0.0`。与配套包精确绑定，正式发布此前 5.0.1–5.0.6 本地候选中的协议及功能修复。

- 破坏性变更：Workspace 文件、工件输入和返回身份统一使用语义 `docType`，不接受旧 `fileType`；计划、需求和表设计保留真实类型。
- 项目版本发布采用预览冻结计划、确认时绑定版本号与幂等键的两阶段协议。
- React 页面发布使用真实 react-page 类型；保留 generation、摘要校验、独立回读及未知结果不重放。
- Gateway 附件支持 1 MiB 内 base64 无损传输；参数依赖保留类型并检查端口，时序依赖允许端口类型不同。
- 已存工作流节点缺失业务编码时保持空值；同步 JSON 值键、define-data、metadata get 和分页指导。
- MCP 与 Skills 必须一起升级到 6.0.0，并重连客户端。后端须提供相应原生协议；npm 发布不部署后端或浏览器。

# @locode2/mcp 5.0.6

读写 Gateway 定义时保留参数依赖类型，并校验参数连线的端口类型。

# @locode2/mcp 5.0.5

本地候选配套 `@locode2/skills@5.0.5`。应用版本预览只传 `applicationId`，返回冻结计划与对象数、文件数。确认时将原计划凭据、幂等键、必填版本号和可选说明放入 `command`。此工具协议与后台同步升级。

# @locode2/mcp 5.0.4

与本地 `@locode2/skills@5.0.4` 配套。读回已保存的工作流节点时，缺失的 `nodeCode` 仍表示没有业务编码。再次保存会保留多实例流程原有的变量名。

配套后台允许 PAT 按原有权限读取工作流模块与参与人上下文、预览及确认受控修改。

# @locode2/mcp 5.0.3

本地配套版本为 `@locode2/skills@5.0.3`。`gateway_run` 支持无损交付 1 MiB 以内的二进制导出，返回文件名、MIME 类型、字节数、SHA-256 和 base64。超过上限时返回大小诊断。

本轮同时修复 Java 后端的查询终止分号和缺主键错误消息。后端修复随服务构建加载。

# @locode2/mcp 5.0.2

与 `@locode2/skills@5.0.2` 精确配套，本轮只作本地分发，不公开发布 npm。

- type-2 JSON 字段引用接受数字、小数、连字符等枚举值键，原编码保持不变；派生属性碰撞、type-1/type-4 字段名与字典权限检查保留。
- `artifact_publish` 支持真实 `react-page` 的只读预览与显式确认发布，复用原生 page 资源通道；保留 React 源码/模块/参数合同校验、generation 与摘要 CAS、独立读回和未知结果不重放。
- 同批平台修复 SQL 同内容数组参数误冲突，移除三处用户角色界面的旧有效期字段。它们需要对应后端/前端代码，不由 MCP 包安装自动部署。

# @locode2/mcp 5.0.1

与 `@locode2/skills@5.0.1` 精确配套。工作区工具输入、目录节点和内容读取统一使用语义
`docType`，移除旧 `fileType` 输入；这是从 5.0.0 升级的破坏性协议调整。

- 计划、需求和 ER 设计分别保留 `plan`、`requirement`、`tableDesign`，按 ID 或路径读回；
  混合目录分页及应用/类型/ID 不匹配的拒绝行为由源码和安装成品测试共同覆盖。
- 同步 define-data 的执行输入与任意输出合同，以及分页和 metadata get 的共享校验及指导。
- 开发运行默认选择草稿，正式版本须显式指定 `mode: published`；失败不切换版本或重放执行。
- 成品包须在仓库外安装验收，核对 initialize、bundleVersion 和技能摘要，再重连客户端。
  npm 包不部署后台或浏览器；目标后台必须提供当前 docType 协议。

增加项目 Git 保存、应用版本发布、原操作查询及单文件历史、创建和恢复的 MCP 工具。单文件恢复只生成待保存的草稿，需要另行调用 `artifact_commit`；配置凭据仍由项目设置页管理。PAT 调用需要配套后端按方法开放相应版本接口。详见 [MCP 使用说明](README.md)。

# @locode2/mcp 5.0.0

与 `@locode2/skills@5.0.0` 精确配套，仍提供 11 个 Skills。本次删除公开工具，升级主版本。

- 删除测试中心的页面/API 测试上下文、测试用例保存/运行和旧静态测试工具，共 7 个工具，不保留别名。删除配套 saved-test/API-test 工作流指引。
- 菜单保存使用原生 GET/PUT `/app/module/menu/{applicationId}` 原子批次，绑定项目 generation 和菜单 fingerprint，不再拆成逐条模块写入；须使用提供该接口的配套后端。
- 保留 `artifact_validate` 等工件校验及明确授权的 API/页面运行检查；静态校验、草稿保存、发布和运行验收分别报告。
- 计划改用普通 Markdown，删除专用计划读写、绑定、进度投影和计划验收映射；原生版本校验、权限与未知操作回执继续生效。
- `pdf-parse` 作为外置运行时依赖，保留 PDF.js 原生 canvas 与 worker 的包内路径，修复 CommonJS 内联导致的 `DOMMatrix` 初始化失败。
- 同步当前数据库、工作流布局、本体和页面指导，以 canonical Skills 清单和内容摘要为准。

升级时同时更新 MCP 固定版本与本机 Skills，重启或重连客户端，核对 initialize、bundleVersion 均为 5.0.0 及全部摘要。旧会话缓存不代表新版工具。npm 发布不部署服务器或浏览器页面，配套服务端仍需单独验收。

---

# @locode2/mcp 4.1.0

本版与 `@locode2/skills@4.1.0` 配套发布，包含 `locode-requirements` 需求分析 Skill，并修正 MCP 数据库设计文档读取契约。

- 现有 `tableDesign` 可经 `artifact_diff` 只读比较，并经 `artifact_validate`、`artifact_stage`
  与 `artifact_commit` 保存到 Workspace；输入必须显式绑定 `docType: tableDesign` 和稳定的
  现有 `fileId`，拒绝意外创建新设计文档。
- Validate/Stage 前要求当前会话读取基础 `locode` 和领域 `locode-db` Skill。
- Workspace commit 仅保存设计文档草稿，不执行物理 DDL，不自动发布数据库结构。
- 通用 artifact 工具 schema 只列出 handler 实际支持的文件类型，避免向模型暴露会被拒绝的
  `ontology` / `document` 别名。
- MCP 仍只提供 ShenBi 开发能力；Agent Bubble 的应用知识问答、页面导航、业务查询、业务提交与统计图表不属于 MCP persona。

外置 stdio 与内置 Agent 共用同一套工件校验和保存服务。升级后重新连接 MCP 并读取使用到的
Skills；npm 发布不部署后端或浏览器编辑器，也不代表真实业务行为已验收。

---

# @locode2/mcp 4.0.0

本版精确依赖 `@locode2/skills@4.0.0`。文件树、差异比较、数据库草稿输入和未知提交恢复有破坏性变更；外置 MCP 与内置 Agent 同步升级。

## 从 3.0.0 迁移

- `file_tree_list` 返回平铺 `nodes` 和 `nodePage`，移除 `flatNodes`/嵌套 `children`。续页沿用 `pathPrefix` 和首次 `workspaceSync.revision` 作为 `expectedRevision`；目录版本变化后从头枚举，不能拿单页证明不存在。
- `artifact_diff` 将完整 `before`/`after` 改为类型化 `beforeValue`/`afterValue` 摘要，使用 `changePage.nextOffset` 与按工件原顺序提交的 `expectedSnapshots` 续页；任一内容变化须重比。基线不可读时 `changed: null`、`operation: unknown`，不推断 create；完整正文用 `file_read`。
- `mcp__locode_db__save_draft_table_columns` 必填 `expectedFingerprint`，取自编辑前独立读取的 `draftFingerprint`；过期指纹拒绝覆盖。列须提供合法 `fieldType` 和 `columnName`，物理代码大写，自增使用 `identity`，不接受 `list` 列类型。
- 未知提交恢复改为 `read-before-retry`。再次调用 `artifact_commit` 只查原操作回执，不重复发送 commit POST；保持原 Stage/操作 ID/冻结请求，未知或身份不符继续阻断。
- 新增 `artifact_resolve_uncertain`：默认只读；显式 `confirmResolve` 可为受支持的单个新建、未发布 API 请求证明未提交并永久封住原操作。精确证明独立回读后关闭旧 Stage，新意图须重新读取、比较、审阅、暂存。该工具不保存或发布工件；resolver 响应丢失后只允许读回执。
- 原生项目 generation 成为写入基线；导入/重置导致代次变化后重新建会话并审阅，不能靠写请求刷新基线。没有冻结 generation 的旧 Stage 需按新契约重新审阅暂存。配套后端先部署并验收，再升级客户端。

## 新能力与修复

- `artifact_publish` 对已保存 API/PageSchema/mobile/flow 做只读预览、结构校验和摘要绑定发布；确认使用预览返回的精确 nextAction，后台原子检查摘要，再独立回读发布状态。已发布版本无需再发写入，未知发布结果不重放；React 源码和 ontology 不包含在此工具范围。
- 工作流保存/发布保留作者的业务意图、路由属性和业务名称，区分工作区文件名；运行实例读取绑定应用，实例详情失败不能当成成功证据。
- API 合同元数据通过版本化 Workspace 事务保存，返回 Stage 身份；明确拒绝与未知写入分别处理。完善示例值与响应 schema 审计，SQL 参数/表达式与 DB 原生目标身份规则。
- DB 共享资源写入绑定原生 write-state 和项目代次；跨层比较保留元数据、草稿和物理层证据，部分失败不掩盖已完成写入。
- PAT 持久化跟随 Session Redis/H2 存储选择，生命周期仍独立；该能力属于配套后端，npm 升级不会迁移凭据或部署后端。

安装后重连 MCP、刷新内置 Agent 并重新读取使用到的 Skills，核对 initialize/bundleVersion 为 4.0.0 及目录摘要。保存、发布、运行验收分别报告，连接绿灯和静态检查不能替代真实验收。

---

# @locode2/mcp 3.0.0

本版精确依赖 `@locode2/skills@3.0.0`，两者配套发布，仍提供 10 个技能。

## 破坏性变更与迁移

**从 2.0.1 升级时必须调整 `context_get`、`gateway_run` 返回值的消费代码；外置 MCP 与内置 Agent 使用相同契约，因此本次升级主版本。**

- `context_get` 改为紧凑应用/模块索引、模块分页 `modulePage` 及全量工件计数 `artifactCounts.total/byType`，不再返回 `artifacts` 或草稿正文。不得继续读取 `context.artifacts`。
- 工件枚举改用 `file_search(offset, limit)`，默认每页 50、最多 100；按 `hasMore` / `nextOffset` 取完各页，再用返回的稳定 `fileId` 调用 `file_read` 读取正文。模块列表按 `modulePage.hasMore/nextOffset` 翻页；单页不是全量清单，目录变化后重新枚举。
- 完整应用/模块需求需显式请求 `context_get(includeDescriptions: true)`，可用 `moduleId` 缩小范围；默认摘要不带需求全文。计数和发现结果不代表发布或运行权限验收。
- `gateway_run.data` 保留后端原始响应：后端 `{code: 0, data: {...}}` 对应 `result.data.code` 和 `result.data.data`，不再将正文自动提升到 `result.data`；无信封对象、数组和空响应仍保持原形。分别判断 `executionAttempted`、HTTP `status`、`businessCode`、`failureKind` 和 `error`，不能只看 HTTP 200，也不能二次解释业务记录内的 `code`。响应丢失不自动重放执行。

## 布局、校验与恢复

- 新增纯计算 `flow_layout`，外置 MCP 与内置 Agent 使用共享工作流布局引擎。返回完整候选文档、`status`、变化与保护元素、质量诊断和前后指标，不写项目、不发布流程。
- 支持 `optimize`（默认）、`rearrange`、`route`，全图或 node/group/stage 选区。固定元素始终保留；缺少布局归属的旧坐标按手工保护，不读取迁移。`manualRoutes` 默认 `preserve`，移动端点时只适配手工路径两端；安全适配失败保留原图并报告冲突。
- 新图显式执行全图 `rearrange` 后再校验、比较、暂存、提交、独立回读；已有图先保护预览，不因升级自动重排或保存。节点、分组、泳道的保护元数据和端口、折点在对应后台元素 `editorLayout` 中保留。
- 新建流程拦截节点重叠、缺少路径、非法折线、连线穿过节点（含自身起终实体）及非法保护元数据；已有图可读取修复，普通保存不暗中重排。紧凑度与对称性不能覆盖固定位置、业务内容和可读性约束。
- 工作流开始/普通业务节点最多一条出线，结束节点无出线，多出口仅限路由；分支允许零或一条 ELSE，其余出口必须有条件，保留原表达式和顺序。审批节点通过唯一出口连接分支，条件使用持久化 `_approveResult_<nodeCode>`。校验、暂存及未完成提交检查实际内容，已完成提交保持幂等回执。页面 ActionChain 不受影响。
- 内置 Agent 将 `attrs.moduleId` 作为工作流实际业务归属，缺失时在同步前给出字段/路径诊断，再按同步后的权威内容与版本暂存。根 `moduleId`、目录及暂存参数不代填该字段。
- 数据库草稿写入后，缺失、格式错误、过期或身份不一致的独立回读返回 `LocodePartialWriteError`，保留已完成写入的回执；先重新读取核对，不重放数据库保存。原子 Workspace 提交结果未确认时保留原 Stage/冻结请求精确重试的既有约定不变。

升级后重启 MCP、重新读取配套 Skills，核对 initialize 版本、bundleVersion、摘要和新工具
合同；连接绿灯不表示旧进程已加载新包。npm 发布不部署后端或浏览器编辑器，两者需要
对目标环境独立部署与验收。

---

# @locode2/mcp 2.0.1

本版精确依赖 `@locode2/skills@2.0.1`，两者配套发布。

- 草稿提交失败返回结构化错误，包含可取得的 Stage、操作 ID、文件身份、错误码及基础/当前 revision；不回传后端正文或凭据。
- 区分 `WORKSPACE_COMMIT_UNCERTAIN` 与已确认的 `WORKSPACE_STAGE_STALE`：前者保留原 Stage 和冻结请求，先读原生回执与原文件，未知/不匹配时禁止重放POST；后者读取、比较后重新暂存，保留稳定文件 ID 与 CAS 校验。
- 校验/暂存时，模块归属必须是当前应用中真实存在的模块。任意无效、缺失或其他应用模块不自动替换；新建流程仍须指定业务模块。
- 已冻结的原子请求保持原样重放；后端提供归属回执时，提交结果保留实际模块归属。原子保存草稿、不自动发布的语义不变。
- 配套 Skills 明确保留双版本、核对权威草稿及恢复顺序，避免把未确认结果当作确定失败后换 ID 重建。

部署边界：本次只发布 npm 包。配套后端的操作回执、冻结请求回执处理、模块归属校验及浏览器编辑器恢复
改动尚未随本次发布上线，需要另行部署与验收；包升级不代表线上编辑器已经具备这些能力。

---

# @locode2/mcp 2.0.0

本版精确依赖 `@locode2/skills@2.0.0`，两者配套发布。

- 移除应用地图（application map）工具链：9 个 `mcp__locode_application_map__*` 工具（get/validate/stage/commit 及 5 个 plan 工具）全部删除。
- **对外契约破坏**：`context_get` 返回不再包含 `applicationMap` 摘要字段；artifact/menu 操作不再接受 `applicationMapNodeId`/`applicationMapResourceId`/`applicationMapMenuItemId` 传参（存量数据中这些条件透传字段自然丢弃，无迁移需求）。
- 技能集合配套从 11 个缩减为 10 个（移除 `locode-application-map`）。
- 基线校验（validateArtifactsAgainstApplicationMap / validateMenusAgainstApplicationMap）与生成后回写绑定逻辑整体移除；菜单/工件的 validate 与 commit 行为其余不变。
- 保留 1.x 其余工具别名、认证与 localFiles 环境变量语义。
- 租户发现和 doctor 改用 `/sys/auth/userTenants`；升级客户端前需部署配套后端，旧 `/sys/user/listTenant` 不再使用。

---

# @locode2/mcp 1.7.0

本版精确依赖 `@locode2/skills@1.3.0`，两者配套发布。

- 对齐 Workspace V2：工件正文和目录节点原子提交，Commit 不再自动发布。
- 草稿 API 实测显式使用 `gateway_run mode: "draft"`；默认仍为 published。
- 菜单不创建隐藏权限 API，删除菜单不级联回收业务页面/API。
- 配套 11 个 Skills，包括应用地图与本体模型；doctor 校验名称集合、入口及摘要，不硬编码数量。
- 前端依据配套版本的发布验证状态开放配置生成、令牌创建并复制和手工复制；历史令牌管理始终可用。
- 保留 1.x 旧工具别名与认证/localFiles 环境变量。当前后端要求有效 Workspace V2，旧工作区先迁移。
- 升级后重新读取目标应用并重新暂存待提交工件。公开 1.6.1 的自动发布行为和调试契约与本版不同。

前端门禁由未打入 tarball 的 `release.json` 控制，匹配版本且状态为 published 才开放。
CLI serve/doctor/setup 不依赖此状态；registry 验证后解除前端门禁不改变已验收 tarball。

---

# @locode2/mcp 1.6.1

状态：已发布到 npm `next`，registry 安装与 stdio 冒烟验证通过；`latest` 待 npm
安全密钥确认后提升。

## React Page 正式发布

- `artifact_commit` 提交 React Page 草稿后调用 `/page/info/publish/{fileId}`，生成正式运行版本。
- React Page 提交结果返回 `published: true` 和后端 `publishResult`，与 Page、Mobile、API、Flow
  的发布语义保持一致。
- 发布失败时保留原 Stage，允许使用相同 `stageId` 修复后重试。

## 依赖与兼容性

- 精确依赖 `@locode2/skills@1.2.1`。
- 现有工具名、输入结构、Workspace 文件树、MCP Activity V1 和草稿读取接口保持兼容。
