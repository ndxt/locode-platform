# MCP 开发、配置与历史验收工具

所属领域：mcp。状态：当前维护方法。更新/代码核验：2026-10-14，基线 `b9177d40d`。

新增/修改工具从shared MCP owning source出发，更新definition/Schema、handler、service、测试、runtime wrapper和Skills；公开package是分发包装，不能只修改dist。涉及原生合同同步对应Java和前端contract。浏览器特有刷新/许可放Bridge，Node文件/stdio实现不进入core。通用维护见[ShenBi开发](../../shenbi/Description/development.md)。

主要入口：[shared](../../../locode-www/vendor/claude-lib/packages/locode-mcp/README.md)、[public](../../../locode-www/packages/locode-mcp/README.md)、[Skills](../../../locode-www/packages/locode-skills/README.md)、[配置弹窗](../../../locode-www/apps/preview/src/locode/codex-mcp-setup.ts)。配置生成变化同批更新doctor、安装说明和弹窗测试；活动变更检查mcp-activity包/插件。

## 最小验证

vendor/claude-lib拥有包的type-check/test；公开MCP拥有包type-check/test。导出/分发变更在构建后检查exports与builtstdio/PDF；目录/夹具迁移跑受影响已有测试。源码编译/本地部署不代表npm已分发；新分发待办见M01。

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
