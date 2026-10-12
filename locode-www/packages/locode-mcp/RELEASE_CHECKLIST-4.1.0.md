# Locode MCP 4.1.0 / Skills 4.1.0 候选发布清单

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

## 外部发布门禁

- `release.json` 保持 `candidate`，直到用户明确授权向 npm `next` 发布 Skills 与 MCP 两个
  精确 tarball，并完成官方 registry 安装验收。新的 npm 发布和 dist-tag 改动需要单独授权。
- registry 验证未通过前，不得把状态改为 `published`，MCP 配置向导应继续禁用新建令牌和配置复制。
- 正式发布、后端/前端部署、Codex 本机配置与令牌签发各自独立记录，不互相冒充完成证据。
