# 12 P0 会话范围与配置权限

日期：2026-09-16。继续在 `codex/opt-agent` 开发，当前改动尚未提交。

## 1. 本批实现

### 会话固定用户、租户与应用

继承 [11 的可信登录身份](./11-p0-runtime-identity.md)，创建会话必须明确 `applicationId`。服务端通过 Java 应用信息读取真实 `topUnit`，再用用户登录凭据查询该租户、应用的 MCP 目录；客户端提供的租户只用于一致性检查，不能决定授权范围。

P0 暂采用保守的业务助手准入规则：**该用户在应用中至少有一个已发布且可访问的业务 API**。目录为空、应用不存在或身份不属于租户时拒绝创建业务会话。这不是平台通用应用访问权，也不代表用户可执行该应用的全部 API；后续助手开关和能力配置还要进一步收窄范围。

会话保存可信 `userId + topUnit + applicationId`，并向客户端返回应用和租户。列表只返回当前已授权应用的本人会话。后续消息、附件从已有会话取范围，重新核验当前权限；客户端不能用 body/query 替换范围。应用租户变化导致旧会话被拒绝，缺少租户绑定的旧会话也不继续使用。

### 配置管理复用 Java 开发权限

配置目录、工具集、知识库文档、提示词的读取及维护，通过 Java `/app/info/detail/{applicationId}` 验证管理员或应用开发者身份。普通运行用户不能仅凭登录身份读取或修改这些配置。会话接口与公开 profile 摘要则走业务用户准入。

资源 ID 已存在时，以已有资源的应用为准，拒绝跨应用覆盖、删除和重新绑定；应用请求不能修改全局共享模板。创建资源也在真正更新内存前检查现有归属，避免异步授权期间出现 ID 冲突后覆盖其他应用资源。

### Gateway 执行前验证目标 API

仅校验会话范围不能阻止错误工具集引用其他应用 API。本批将会话范围传递到实际 Gateway 执行器，每次执行前，用当前凭据读取：

```text
GET /dde/meta/mcp-tools/{optApiId}?applicationId={会话应用}&topUnit={会话租户}
```

只有 Java 返回成功且 `_meta.applicationId`、`_meta.optApiId` 与目标一致，才调用 `/dde/run/{optApiId}`。缺少绑定、越权、跨应用、未发布、查询失败均不执行；实际业务调用仍由 Java 校验权限和数据范围。授权查询禁止跳转并设置 5 秒超时，业务请求也不跟随重定向。

## 2. 验证结果

| 项目 | 结果 |
| --- | --- |
| 身份、会话、配置与 Gateway 相关回归 | **51/51 通过** |
| web-api TypeScript 检查 | 通过 |
| 正式路径挂载的当前源码路由 + 真实 Java | **21/21 通过** |

真实预检使用现有 A/B/D/U/O，不修改角色、权限、业务数据或配置，不调用模型：

- A/B 准入 TestOnt01，U 与跨租户 O 拒绝。
- 会话租户来自 Java；篡改应用/租户、缺少应用均被拒绝。
- UserD 可以读取配置提示词和工具集目录；A/B/U/O 均拒绝。
- A 可以读取本应用目标 API 授权详情；跨应用及 O 跨租户读取拒绝。

撤权、租户变更、跨应用配置 ID 覆盖，以及“授权失败时绝不执行 Gateway”由隔离测试验证；没有为测试撤销真实用户权限。Java 本身的权限缓存和刷新规则仍生效，本批不承诺绕过缓存实现即时撤权。正在进行的流不会仅因 Node 准入检查自动取消，但每次 Gateway 调用前会重新查权限，业务执行仍有 Java 最终检查。

证据：[p0-runtime-scope-2026-09-16.json](./acceptance/p0-runtime-scope-2026-09-16.json)。预检脚本：[p0-runtime-scope-preflight.mjs](./scripts/p0-runtime-scope-preflight.mjs)。脚本运行命令：

```powershell
# cwd: locode-www/vendor/claude-lib/apps/web-api
node --import tsx ../../../../../document/im/process/optAgent/scripts/p0-runtime-scope-preflight.mjs
node --import tsx --test test/runtime-agent.test.ts test/server-runtime-agent.test.ts
node ../../../../node_modules/typescript/bin/tsc -p tsconfig.json --noEmit
```

预检默认连接 `http://127.0.0.1:8080/apis`，可用 `OPT_AGENT_HTTP_BASE` 指定验证环境；报告写入 core 的 target 目录。脚本仅在独立进程内创建测试会话。

## 3. 当前边界与后续

后续更新：[13](./13-p0-policy-and-contract.md) 已增加 appSetUp 助手开关、白名单和限额。现在除了本节应用准入，还必须显式启用助手并满足配置；P0 只读执行，不开放写操作。下述内容保留本批完成时的部署状态。

本批没有重启常驻 Node Agent。验证对象是当前源码及真实 Java 权限接口，不能当作常驻服务已部署。已有应用助手会在创建会话时发送应用 ID，前一批已补齐全部请求的登录凭据；没有应用上下文的旧调用现在会被拒绝。

P0 后续仍包括：应用助手开关、能力范围、版本摘要与限额；Surface/Action/Result 最小契约；统计接口、写操作幂等和结果查证；常驻 Node 与前端联动部署及端到端验收。API 详情准入不是业务幂等或确认机制的替代品。

目前不需要用户手工补权限或改数据库。阶段清单继续保留未完成状态，不能据本批测试关闭整个 P0。
