# MCP 开发、配置与历史验收工具

所属领域为 MCP。领域知识检索验证更新于 2026-11-25。历史验收工具核验基线为 `b9177d40d`。

新增/修改工具从shared MCP owning source出发，更新definition/Schema、handler、service、测试、runtime wrapper和Skills；公开package是分发包装，不能只修改dist。涉及原生合同同步对应Java和前端contract。浏览器特有刷新/许可放Bridge，Node文件/stdio实现不进入core。通用维护见[ShenBi开发](../../shenbi/Description/development.md)。

主要入口：[shared](../../../locode-www/vendor/claude-lib/packages/locode-mcp/README.md)、[public](../../../locode-www/packages/locode-mcp/README.md)、[Skills](../../../locode-www/packages/locode-skills/README.md)、[配置弹窗](../../../locode-www/apps/preview/src/locode/codex-mcp-setup.ts)。配置生成变化同批更新doctor、安装说明和弹窗测试；活动变更检查mcp-activity包/插件。

## Codex 配置与验证

在领域维护工作台打开[领域中心向导](#领域中心向导)，复制 Codex 配置并重连。需要在已有项目连接中同时使用领域工具时，确认该连接使用的 `@locode2/mcp` 已包含领域工具，并按项目令牌的 `tokenId` 设置编辑或发布委托。[项目连接安装配置](../../../locode-www/packages/locode-mcp/README.md) · [领域授权配置](../../domain-knowledge/Description/operations.md#配置知识卷内容仓库和具名权限)

用 `tools/list` 核对 `mcp__locode_domain_knowledge__*` 工具。先用 `search` 验证来源地区及客户筛选，核对 `watermark` 与 `confirmedSeq`。设置较小的 `limit`，将首屏返回的 `nextCursor` 作为 `cursor` 读取下一页，再以命中项的 `entry.entryId` 调用 `read({entryId})` 核对最新正文及来源。用隔离候选核对创建、预览、删除及回执。Web 工作台和具有发布权限的 MCP 分别验证按准确修订和摘要直接发布。验证客户端时记录实际包版本或本地构建来源和目标后端。[领域知识运行验证](../../domain-knowledge/Description/operations.md#运行验证)

## 最小验证

vendor/claude-lib拥有包的type-check/test；公开MCP拥有包type-check/test。导出/分发变更在构建后检查exports与builtstdio/PDF；目录/夹具迁移跑受影响已有测试。源码编译/本地部署不代表npm已分发；新分发待办见M01。

## 领域中心向导

`/specialty/manage` 的“Locode MCP 配置”与 IDE 共用向导，提供 Codex、Claude Code 和 OpenCode 三种客户端。领域连接使用 `locode-specialty`、`LOCODE_MCP_USAGE=specialty` 和新签发的 `locode:specialty` PAT。工具发现和 `doctor` 直接核对 Java 的领域能力。该连接可与已有的 `locode` 项目连接并存。[领域授权](../../domain-knowledge/Description/operations.md#外部-agent-使用)

领域向导使用平台同源提供的 MCP 包。Vite 开发服务在首次请求安装包时运行 `pnpm pack`，生产构建直接将包写入 Web 输出的 `locode-mcp/locode2-mcp-specialty.tgz`。修改 MCP 源码后重启开发服务或重新构建门户。需要让 `npx` 下载平台更新的包时，更新向导下载地址的版本查询参数。已有领域连接可使用新地址并沿用原令牌。安装包不可用时，向导仍可查看和撤销已有领域令牌。

## 历史TestOnt01工具的显式配置

`packages/locode-mcp/test/{discoverOilResources,prepareOilTableDrafts,runOil*,runOntologyCandidateHttp,syncOntologyAcceptanceProject,generateOil*}.ts`只用于既有隔离验收，保留原应用/资源/表/角色绑定及--apply/--publish等边界，不是通用服务启动器。本轮清理不运行它们的现场操作。

这些工具不再从测试环境Markdown匹配账号、密码或reviewer identity。机器输入从core/src/test/resources/ontology/{acceptance,fixtures,source}读取；生成结果写core/target/ontology-generation。使用前显式配置：

| 环境变量 | 用途 |
| --- | --- |
| LOCODE_ACCEPTANCE_BASE_URL | 后端HTTP origin，无URL凭据/query/fragment；现场HTTP脚本必须提供 |
| LOCODE_ACCEPTANCE_ADMIN_USERNAME/PASSWORD | 管理员测试账号，仅需要admin的工具使用 |
| LOCODE_ACCEPTANCE_A/B/C/D_USERNAME/PASSWORD | 对应实际测试角色；脚本按用到的角色读取，不推导密码 |
| LOCODE_ACCEPTANCE_B_USER_CODE | approval/submit离线生成的已审reviewer稳定身份；不从login name推断userCode |

账号/secret放私有环境或经授权本机配置，不提交实际值。用户名与测试夹具的身份防漂移检查仍保留，显式配置并不允许把脚本切到任意应用写入。testLogin受部署登录策略约束，不可用时先按认证要求取得有效前提，不从文档或用户会话旁路获取凭据。

离线oilSubmitGeneration.test明确提供冻结reviewer fixture，与真实账号配置分开。工具未获当前业务授权时仅查看源码/运行隔离测试；历史原终态与unknown操作按ShenBi backlog保护，不重放。
