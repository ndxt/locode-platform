# Locode MCP 6.0.0 / Skills 6.0.0 发布检查清单

发布状态由 `release.json` 记录。本次须单独记录 6.0.0 的最终安装包摘要和验证结果；
`VALIDATION-3.0.0.md` 等历史记录不能替代本次验收。
仅在两个 6.0.0 包通过官方 registry 下载后的隔离验收后，才将状态切换为 `published`。
npm 发布不包含后端或浏览器编辑器部署；这些组件需要独立部署与验收。
部署前端连接向导前还应确认目标后端支持所需契约。

5.0.4 本地候选的历史结果见[012、013 验收记录](../../../document/mcp/process/migration-issues-012-013.md)。

以下保留完整发布流程。新的 `npm publish` 与 dist-tag 变更需要用户明确授权；
不得把旧 1.6.1 重新标记为包含本次重构。

## 本次协议与校验

- 核对 Gateway 时序边支持独立取参，参数边保留 P 并检查端口类型。

- 核对 `project_version_publish` 无版本号获取发布计划，确认时在 `command` 内一次提交原计划凭据、版本号和说明。
- 用 PAT 读取工作流模块上下文，核对合法路由的方法和模块归属。
- 读取已存流程后再次保存，缺失业务编码的节点保持空值，已有业务编码保持原值。

- 对原生二进制响应核对 `structuredContent.result.file` 的原始长度、SHA-256、base64 解码和文件可解析性。超过 1 MiB 时应返回大小诊断，检查执行次数。
- type-2 JSON 值键不按派生属性名限制；保留 Desc 碰撞、type-1/type-4 字典及字段名拒绝检查。
- React 页面用真实 `react-page` 类型预览和发布；验证 source/modules/metadata、原生摘要与 generation，保留未知不重放。
- 工具 schema、目录节点、内容读取只使用真实 `docType`，明确拒绝旧 `fileType`。
- plan/requirement/tableDesign 按 ID 和路径读取、混合目录分页及应用/类型/ID 身份负例通过。
- define-data 使用 `input:any/output:any`，依赖执行顺序及对象/数组/标量输出通过。
- 分页检查限定实际绑定位置，currentPhase/currentStatus 和普通文本不误报；metadata get
  接受请求体/前序数据集映射，错误形态和明显模板错误有定位提醒，不猜测离线主键。
- 运行 `pnpm skills:check-contracts`，确认节点参考、手写 Usage 与 canonical 合同一致。
- 重跑 Gateway 整包，核对原生 JSON 夹具、归档端口快照和 palette 描述。

- 核对成品工具列表不含旧 `mcp__locode_test__*`，且没有兼容别名。
- 核对 11 个 Skills 内容与 canonical 摘要完全一致，不含 saved-test/API-test 旧指引。
- 菜单使用原生 GET/PUT `/app/module/menu/{applicationId}`，写入冻结 generation 与菜单 fingerprint；目标后端必须提供该契约。
- 本机安装后验证实际新进程；既有聊天工具缓存与磁盘安装分开记录。

## 候选准备

- MCP package/plugin 与 Skills 版本统一为 6.0.0，精确依赖 `workspace:6.0.0`。
  同步 pnpm lockfile 的依赖声明、当前版本测试和安装示例；历史版本记录保持原样。
  不修改 vendor 私有包的 0.1.0。pack 后依赖必须为精确 `6.0.0`，不得含 `workspace:`。
- `release.json` 默认 `candidate`，绑定这一对精确版本。前端不请求 registry；候选或
  版本不匹配时拒绝所有配置生成，禁用令牌创建并复制、Session 和高级手工配置复制，
  保留历史令牌查看与撤销。不推荐旧 npm 包连接新后端。
- `release.json` 不随 tarball 发布，CLI serve/doctor/setup 不依赖前端门禁。
  registry 验证后只切换前端状态，不重新打包或改变已验收候选。
- README 与新 release notes 统一：有效 Workspace V2 是前提；Commit 原子保存草稿和
  目录节点，不自动 publish；菜单不创建隐藏权限 API，不级联回收业务页面/API；
  `gateway_run mode: "draft"` 与 published 独立，草稿实测不代替运行权限验收。
- 保留 5.0.1 引入的破坏性契约：`fileType` 改为语义 `docType`，不增加兼容分支。
  保留更早版本的迁移要求：文件树移除 `flatNodes/children`，差异移除原始 `before/after`，
  按 revision/digest 绑定续页；数据库字段保存必须携带 `expectedFingerprint`。
  未知提交按 `read-before-retry` 只查原回执，不能照旧重新发送 commit POST。
- 保留从更早版本迁移的说明：`context_get` 不再返回 `artifacts`，消费端改用
  `artifactCounts`、分页 `file_search` 和按稳定 `fileId` 的 `file_read`；需求全文显式传
  `includeDescriptions: true`，可按 `moduleId` 限定。`gateway_run.data` 保留原始后端
  payload，信封正文位于 `data.data`，分别判断执行状态、HTTP 与业务状态。外置和内置一致。
- 已完成 Stage 保留幂等重放结果。原子请求结果未确认时，必须保留原 Stage、操作 ID、
  transaction ID 和冻结请求，按 `read-before-retry` 先读原生回执和原文件；未知/不匹配时禁止再发POST，不能换 ID 重建。
  仅确认 CAS 过期时按 `read-diff-restage` 保留双版本、读取、比较并重新暂存。
  原子 Workspace 契约之前的旧 Stage 需复核后按新契约重新暂存。
- `artifact_resolve_uncertain` 默认只读；显式 resolver 仅对支持的新建未发布 API 操作证明未提交
  并封住原操作，不保存或发布。证明必须精确匹配且独立回读；响应丢失不重放 resolver POST。
- 项目 generation 与共享资源 write-state 为写入基线；先部署原生后端，验收代次变化拒绝旧会话。
  `artifact_publish` 使用已保存原生 ID、预览摘要和精确确认输入；发布读回失败不能重放。
- 模块归属必须解析为当前应用中真实存在的模块；缺失、无效或外应用模块不得自动替换，
  新建 Flow 仍须显式业务模块。已冻结请求不可在客户端改写，应等待配套后端处理。
- Flow 归属写入实际的 `attrs.moduleId`，编辑时保留；目录、根 `moduleId` 和 stage 参数不能代填。
  新图明确全图 `flow_layout(rearrange)`；旧图默认保护预览，不自动保存或批量重排。
- 先部署支持 `/sys/auth/userTenants` 的后端；已移除应用地图工具及技能，其他旧别名仍可用。

## 自动化验证

- 运行 shared MCP、Bridge、公开 MCP/Skills 的针对性测试、类型检查，以及 Preview
  配置向导测试；包括当前全部 canonical Skills，保留特殊工具名，不依靠固定工具数量验收。
- 验证 `context_get` 没有 `artifacts`，模块分页和全量计数正确，默认省略描述、显式请求返回
  需求全文；`file_search` 按 `hasMore` / `nextOffset` 完整枚举，`file_read` 保留稳定身份。
  验证 `gateway_run` 原始信封/无信封/数组/空响应及 HTTP/业务/传输失败，不重复执行。
- 覆盖结果未确认的原回执读取、确认过期后的重新暂存、文件/错误码/revision 透传、
  真实模块归属、缺失/外应用模块拒绝和新流程模块要求；候选安装冒烟不能替代这些回归测试。
- 覆盖 uncertain create 已提交/未提交/未知、请求证明不符、旧 Stage 封禁及丢失 resolver 响应，
  断言不重放 commit/resolver POST。跨应用、代次变化及后台未部署契约须失败关闭。
- 覆盖文件树多页/路径边界/版本变化、diff 摘要/快照变化/不可读基线、DB 指纹过期，以及
  发布预览/确认/过期摘要/独立读回失败，外置与内置结果一致。
- 覆盖外置/内置 `flow_layout` 的默认保护、全图/选区、固定节点与容器、手工路径保留/显式重置、
  仅连线布局及 candidate/unchanged/blocked 结果；确认业务字段、范围外元素与视口不变。
  校验普通节点单出线、合法路由多出口、无/重复 ELSE、持久化审批结果与后台归属。
- 几何正反例覆盖圆形/卡片、起终节点自身穿透、节点重叠、缺少/非法路径、非法保护元数据，
  共享引擎、便携脚本与 MCP 判定一致。历史文件可读取修复，普通保存不自动布局。
- 数据库草稿写入后回读缺失、格式错误、身份不符或过期，须返回保留写入回执的部分失败；
  验证只执行一次写入，恢复时重新读取，不将该错误套用成 Workspace 原子事务重放。
- doctor 以公共 manifest/名称集合/入口文件/目录摘要验证包完整性。覆盖正常、缺失
  技能/ontology、重复名称、错误版本、缺失入口、内容被改；真实 CLI `doctor --offline`
  对正确候选必须退出 0，原生安装只在指定 `--client` 时检查。
- 候选门禁测试覆盖三个客户端、Session、高级手工复制、直接生成函数，以及版本不匹配；
  不能创建 PAT、写剪贴板或输出 npx 安装片段。published 状态保留完整原有配置回归。
- 先构建 Schema、共享布局引擎并生成便携校验器，再 build/pack Skills、共享 MCP 与公开 MCP。
  只打包允许发布文件；保留两个最终 tarball
  的 SHA-512、integrity、版本、精确依赖及候选提交号；有未提交改动时同时记录工作区状态。
- 既有 built stdio 测试支持 `LOCODE_MCP_TEST_CLI=<绝对 cli.cjs 路径>`，使用 Workspace V2
  fake backend，必须含真实 generation/操作身份与回执协议，禁止依赖旧的空 snapshot fixture。

## 仓库之外的 tarball 验收

在新建临时目录同时安装两个本地 tarball（`npm install --ignore-scripts --no-audit
--no-fund <skills.tgz> <mcp.tgz>`）。不得 link 工作区，不使用 NODE_PATH，不改 tarball
package.json 来绕过依赖。使用安装后的真实 CLI：

- `--version` 与 stdio initialize 返回 6.0.0；dummy auth `doctor --offline` 退出 0。
- 实际调用紧凑 `context_get`、分页 `file_search`、稳定 ID `file_read` 以及带描述的上下文，
  确认不存在依赖 `context.artifacts` 的旧消费路径；`gateway_run` 断言保留原始响应信封。
- skill_list/read 和资源读取能取得全部 canonical 技能，包含 ontology、无 application-map；原生安装回归使用
  隔离 home，不写真实用户目录。检查 gateway_run schema 包含 draft/published。
- `skill_list.bundleVersion` 为 6.0.0，所有目录摘要与候选真源一致；实际调用 `flow_layout` 验证
  operation/scope/manualRoutes、保护诊断与完整候选文档。新图无节点穿透，旧图默认保护；
  工具不发起项目读写，不能只依赖 tools/list 或连接绿灯判定新版本生效。
- 同一大于 64 KiB 的 API 分别走 inline 和 localFiles 的 Validate、Diff、Stage、Commit；
  两路内容哈希一致，Stage 后修改本地文件不改变提交快照。
- fake backend 验证一次原子 Workspace commit、无 publish、无隐式模块创建或归属改写，
  提交后能重新发现并读取文件；已完成请求重试不产生第二次业务写入。
- 额外显式发布场景验证预览零写入、确认摘要匹配、独立回读；与草稿提交的零自动发布断言分开。
  按新分页契约枚举文件树和差异；未知 commit/resolver 场景准确统计 POST，禁止绕过验证。
- 默认和显式 draft 命中 `/dde/runDraft/{id}`，显式 published 命中 `/dde/run/{id}`；菜单变更不生成
  隐藏 API，删除菜单不主动回收业务页面/API。
- localFiles 错误保持脱敏诊断，stage/应用身份隔离和 PAT/Session 认证模式保持原约定。

可使用 `LOCODE_MCP_TEST_INSTALL_ROOT=<仓库外安装目录>` 运行
`node scripts/test-locode-release-candidate.mjs`，再将 `LOCODE_MCP_TEST_CLI` 指向该目录内
安装的 `dist/cli.cjs` 运行 built stdio 测试。不能使用工作区构建产物代替已安装候选。

## 用户选择公开发布后的顺序

1. 先将已验收 Skills tarball 发布到 `next`，从官方 registry 回读版本、shasum、integrity。
2. 再发布已验收 MCP tarball 到 `next`，回读并核对精确依赖；不得重打另一个同版本产物。
3. 在另一个空目录从 registry 安装精确版本，重复 doctor、stdio、Skills 与代表性交互验证。
4. registry 与客户端验证通过后，更新 `release.json` 为 `published`（版本不变）。
   后端、编辑器和连接向导按各自部署流程另行上线，不把 npm 发布记录当作部署成功记录。
   现有客户端仍须更新其固定包版本、安装配套 Skills 并重启 MCP；重新读取 Skill 并核对
   initialize、bundleVersion、摘要与新工具合同。旧会话缓存不自动代表新安装内容。
5. 最后按用户选择提升两个 `latest`，回读标签；记录可安装 tarball 完整性与验收结果。

升级前标签基线（2026-10-09 官方 registry）：MCP latest/next=3.0.0；Skills
latest/next=3.0.0。回退标签只改变安装推荐，不能恢复新后端与旧 MCP 的业务契约兼容；
若发布需撤回，先重新关闭前端配置门禁，再决定客户端和服务端的配套回退策略。
