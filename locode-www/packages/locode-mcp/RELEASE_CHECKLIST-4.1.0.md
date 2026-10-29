# Locode MCP 4.1.0 / Skills 4.1.0 发布清单

> 本文保留 2026-10-12 已发布版本的验收契约与证据。当前源码已统一使用唯一 `docType`，旧的双字段输入不是新调用规范；现行契约见 [README](README.md)。此次源码变更尚未重新发布，不改写下面的历史验收记录。

同事已发布两个精确版本。2026-10-12 官方 registry 回读确认 MCP/Skills 的 latest 与 next
均为 4.1.0；发布 tarball 已从 registry 下载、在仓库外隔离安装并完成候选与 stdio 回归。
发布包证据、shasum 和 integrity 见 [4.1.0 验收记录](VALIDATION-4.1.0.md)。

本次将 MCP 与 Skills 作为一对发布：`@locode2/mcp@4.1.0` 精确依赖
`@locode2/skills@4.1.0`。4.1.0 新增需求分析 Skill，并修复数据库 `tableDesign` 工件的
MCP 输入契约。Agent Bubble 的业务能力不属于 MCP。

## 候选验证

- MCP、Skills、Claude 插件、`release.json` 与自动化测试的版本必须一致；锁文件和 pack 后
  MCP 运行依赖必须是精确 `4.1.0`，不得残留 `workspace:`。
- Skills manifest 必须包含全部 11 个目录与稳定摘要；`locode-requirements` 的来源证据、
  需求文档和交接引用均可读取。
- Skills 与 MCP 的构建、类型检查、包测试和 built stdio 测试通过；Preview 配置向导测试
  覆盖 candidate 禁止创建/复制配置，以及 published 时的 4.1.0 版本。
- 使用两个本地 tarball 在仓库外空目录安装；检查精确依赖、`doctor --offline`、11 个 Skill
  摘要及真实 stdio 契约。不能用 workspace 链接或工作区 dist 替代安装包验收。
- 对已保存的 `tableDesign` 验证 `fileType: db`、`docType: tableDesign`、稳定现存 `fileId`，
  并要求 `locode` 与 `locode-db`；提交只保存 Workspace 草稿，不执行 DDL 或发布结构。
- 记录最终 tarball SHA-512、integrity、字节数、候选提交和本地/安装后验收结果。

## 外部发布核验

- 同事已完成 npm 发布和 dist-tag 更新；本轮仅回读 registry、下载并验收已发布 tarball，
  未执行 `npm publish` 或修改 dist-tag。
- 官方 tarball 隔离安装与 1/1 Workspace V2 综合验收、2/2 CLI stdio 回归通过后，
  `release.json` 更新为 `published`，配置向导的版本门禁可开放。
- Codex 本机 MCP 配置已指向 4.1.0，使用原有认证环境通过 `doctor`；未签发新令牌。
- npm 发布、后端/前端部署、本机配置与令牌管理分别记录；任一结果不代替其它验收。
