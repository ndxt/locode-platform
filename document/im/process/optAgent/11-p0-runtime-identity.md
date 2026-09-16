# 11 P0 Runtime 可信登录身份

日期：2026-09-16。开发分支 `codex/opt-agent`，本批改动尚未提交。

## 已确认的问题与修复

原 `readRuntimeUserId()` 读取请求中的 `x-user-id`、`x-user-code`、`x-forwarded-user`，缺失时使用 `anonymous`。这些值由调用者提供，不能用于会话所有权校验。

本批实现：

- Node Runtime 所有路由先通过注入的身份验证器；正式 server 装配到 Java `/sys/auth/currentUser`，只接受 `code=0` 且含非空 `userCode` 的响应。
- 验证器只转发登录凭据，不转发身份声明头；目标地址来自服务端配置，不来自请求参数。禁止跟随重定向，超时 5 秒，不缓存验证成功结果。
- 缺少或无效凭据返回 401；验证服务异常或没有配置验证器返回 503。错误响应不包含令牌、上游响应或内部连接错误。
- 会话创建、列表及消息/附件归属只使用验证后的用户标识。每个新请求重新验证；不把一个请求的验证结果当作会话的永久授权。
- Gateway 请求也不再转发客户端的 `x-user-id/x-user-code`；Java 仍使用真实登录凭据判断执行身份和权限。
- 应用端客户端的创建会话、上传文件、文件引用、消息流统一携带当前令牌和 cookie。此前只有文件引用显式携带令牌，补齐后才能配合后端鉴权。

身份验证只回答“是谁”，本批不声称解决“可访问哪个租户、应用或配置”。现有配置管理接口的开发者权限、租户/应用绑定及权限撤回后的业务会话处理仍须完成。

## 验证

| 验证 | 结果 |
| --- | --- |
| Runtime 身份、会话、server 工具回归 | 46/46 通过 |
| 应用助手客户端和 AgentBubble 回归 | 13/13 通过 |
| web-api TypeScript `tsc --noEmit` | 通过 |
| 当前源码路由 + 真实 8080 Java 身份验证 | 6/6 通过 |

安全用例覆盖：仅伪造身份头、未配置验证器、无效/撤销凭据、非标准成功响应、重定向、上游异常、A/B 会话隔离。现有路由行为测试显式注入测试身份；生产没有测试身份回退。`runtime-agent.test.ts` 引入身份专项测试，因此现有 web-api test 命令也会执行这些用例。

真实验证使用已存在的 UserA/UserB：A 携带伪造 B 身份头创建的会话仍归 A；B 伪造 A 身份头不能查看或进入 A 的消息流。只创建进程内测试会话，不调用 LLM，不调用业务写接口，不修改账号或权限。

真实证据：[p0-runtime-identity-2026-09-16.json](./acceptance/p0-runtime-identity-2026-09-16.json)。这次验证直接装配当前源码路由和 Java 验证器，没有重启常驻 Node Agent，也不代表常驻 Node 已部署此修复。

复验命令：

```powershell
# cwd: locode-www/vendor/claude-lib/apps/web-api
node --import tsx --test test/runtime-agent.test.ts test/server-runtime-agent.test.ts
node ../../../../node_modules/typescript/bin/tsc -p tsconfig.json --noEmit

# cwd: locode-www/apps/applications
node node_modules/vitest/vitest.mjs run src/runtime/agent/agent-runtime-client.test.ts src/runtime/agent/AgentBubble.test.tsx
```

## 接下来的 P0 工作

后续更新：第 1 项租户/应用绑定及第 2 项配置开发权限已继续实现，Gateway 也增加目标 API 范围校验；最新证据见 [12](./12-p0-runtime-scope.md)。以下保留本批完成时的后续清单，常驻 Node 尚未部署。

1. 由服务端核实应用所属租户、当前用户的应用准入，将租户/应用固定到会话；回看、附件和消息请求重复检查当前权限。
2. 给配置管理接口补开发者授权，建立助手开关、能力范围、限额和版本摘要。
3. 固定 Surface/Action/Result 最小契约；继续准备统计 API、写操作幂等及结果查证。
4. 完成 Node 部署和端到端验证，再关闭 P0 入口身份整项。当前不勾选整个身份链完成，也不开放未经准入的业务写能力。

本批无需用户手工补授权或改数据库。部署 Node 时需与应用端凭据传递修复一起更新；只升级后端可能使仍未携带凭据的旧客户端收到 401。
