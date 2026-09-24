# Locode MCP 2.0.1 / Skills 2.0.1 发布检查清单

发布状态由 `release.json` 记录。本次须单独记录 2.0.1 的最终安装包摘要和验证结果；
`VALIDATION-2.0.0.md` 仅是上次发布的历史记录，不能替代本次验收。
仅在两个 2.0.1 包通过官方 registry 下载后的隔离验收后，才将状态切换为 `published`。
npm 发布不包含后端或浏览器编辑器部署；配套的操作回执、冻结请求模块修复和编辑器恢复
改动尚未上线，需另行部署与验收。部署前端连接向导前还应确认目标后端支持所需契约。

以下保留完整发布流程。新的 `npm publish` 与 dist-tag 变更需要用户明确授权；
不得把旧 1.6.1 重新标记为包含本次重构。

## 候选准备

- MCP package/plugin 与 Skills 版本统一为 2.0.1，精确依赖 `workspace:2.0.1`。
  同步 pnpm lockfile 的依赖声明、当前版本测试和安装示例；历史版本记录保持原样。
  不修改 vendor 私有包的 0.1.0。pack 后依赖必须为精确 `2.0.1`，不得含 `workspace:`。
- `release.json` 默认 `candidate`，绑定这一对精确版本。前端不请求 registry；候选或
  版本不匹配时拒绝所有配置生成，禁用令牌创建并复制、Session 和高级手工配置复制，
  保留历史令牌查看与撤销。不推荐旧 npm 包连接新后端。
- `release.json` 不随 tarball 发布，CLI serve/doctor/setup 不依赖前端门禁。
  registry 验证后只切换前端状态，不重新打包或改变已验收候选。
- README 与新 release notes 统一：有效 Workspace V2 是前提；Commit 原子保存草稿和
  目录节点，不自动 publish；菜单不创建隐藏权限 API，不级联回收业务页面/API；
  `gateway_run mode: "draft"` 与 published 独立，草稿实测不代替运行权限验收。
- 已完成 Stage 保留幂等重放结果。原子请求结果未确认时，必须保留原 Stage、操作 ID、
  transaction ID 和冻结请求，按 `retry-same-stage` 精确重试；不能因为升级或超时换 ID 重建。
  仅确认 CAS 过期时按 `read-diff-restage` 保留双版本、读取、比较并重新暂存。
  原子 Workspace 契约之前的旧 Stage 需复核后按新契约重新暂存。
- 已确认同应用的停用内部模块才允许自动修复；外应用/任意无效模块不得自动替换，
  新建 Flow 仍须显式业务模块。已冻结请求不可在客户端改写，应等待配套后端处理。
- 先部署支持 `/sys/auth/userTenants` 的后端；已移除应用地图工具及技能，其他旧别名仍可用。

## 自动化验证

- 运行 shared MCP、Bridge、公开 MCP/Skills 的针对性测试、类型检查，以及 Preview
  配置向导测试；包括当前 10 个 Skills，保留特殊 legacy 工具名，不依靠固定工具数量验收。
- 覆盖结果未确认的原请求重试、确认过期后的重新暂存、文件/错误码/revision 透传、
  历史同应用模块修复、外应用模块拒绝和新流程模块要求；候选安装冒烟不能替代这些回归测试。
- doctor 以公共 manifest/名称集合/入口文件/目录摘要验证包完整性。覆盖正常、缺失
  技能/ontology、重复名称、错误版本、缺失入口、内容被改；真实 CLI `doctor --offline`
  对正确候选必须退出 0，原生安装只在指定 `--client` 时检查。
- 候选门禁测试覆盖三个客户端、Session、高级手工复制、直接生成函数，以及版本不匹配；
  不能创建 PAT、写剪贴板或输出 npx 安装片段。published 状态保留完整原有配置回归。
- 先 build/pack Skills，再 build/pack MCP。只打包允许发布文件；保留两个最终 tarball
  的 SHA-512、integrity、版本、精确依赖及候选提交号；有未提交改动时同时记录工作区状态。
- 既有 built stdio 测试支持 `LOCODE_MCP_TEST_CLI=<绝对 cli.cjs 路径>`，使用 Workspace V2
  fake backend，禁止依赖旧的空 snapshot fixture。

## 仓库之外的 tarball 验收

在新建临时目录同时安装两个本地 tarball（`npm install --ignore-scripts --no-audit
--no-fund <skills.tgz> <mcp.tgz>`）。不得 link 工作区，不使用 NODE_PATH，不改 tarball
package.json 来绕过依赖。使用安装后的真实 CLI：

- `--version` 与 stdio initialize 返回 2.0.1；dummy auth `doctor --offline` 退出 0。
- skill_list/read 和资源读取能取得全部 10 个技能，包含 ontology、无 application-map；原生安装回归使用
  隔离 home，不写真实用户目录。检查 gateway_run schema 包含 draft/published。
- 同一大于 64 KiB 的 API 分别走 inline 和 localFiles 的 Validate、Diff、Stage、Commit；
  两路内容哈希一致，Stage 后修改本地文件不改变提交快照。
- fake backend 验证一次原子 Workspace commit、无 publish、无 `_files`/`_flow` 创建，
  提交后能重新发现并读取文件；已完成请求重试不产生第二次业务写入。
- draft 命中 `/dde/runDraft/{id}`，默认 published 命中 `/dde/run/{id}`；菜单变更不生成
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
   现有客户端仍须更新其固定包版本、安装配套 Skills 并重启 MCP。
5. 最后按用户选择提升两个 `latest`，回读标签；记录可安装 tarball 完整性与验收结果。

升级前标签基线（2026-09-23 官方 registry）：MCP latest/next=2.0.0；Skills
latest/next=2.0.0。回退标签只改变安装推荐，不能恢复新后端与旧 MCP 的业务契约兼容；
若发布需撤回，先重新关闭前端配置门禁，再决定客户端和服务端的配套回退策略。
