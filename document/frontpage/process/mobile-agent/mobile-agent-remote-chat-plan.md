# 手机端远程接入 AI 对话历史开发计划

## 当前状态（2026-10-08）

IDE 的 AI 智能助手已移除手机接入入口及桌面宿主桥接，包括二维码配对、会话快照推送和手机命令接收。`apps/mobile-agent` 手机 App 与 Web API 的 pairing/relay 服务仍保留，但 IDE 不再提供配对流程或桌面 WebSocket host。

以下目标、功能范围、接口和验收项是移除前的历史计划，不能作为当前 IDE 功能或实现说明。

## 历史目标

在 Locode 桌面 AI 面板头部增加手机接入入口。用户点击二维码图标后展示一次性二维码；手机 App 扫码并完成 Locode 账号验证后，通过 WebSocket 接入当前打开的桌面 AI 会话，可以查看对话、发送文本、停止运行，并处理工具确认和 AskUserQuestion。

## 技术栈

手机端采用 `React Native + Expo + TypeScript`，新建 workspace 包 `apps/mobile-agent`，覆盖 Android 和 iOS。选择 Expo 的原因是首版需要快速交付内部测试包，扫码、SecureStore、WebSocket 和导航能力都可以用成熟官方或社区库完成。

主要依赖：

- `expo-camera`：扫描桌面二维码。
- `expo-secure-store`：保存 Locode 登录 token。
- `@react-navigation/native`、`@react-navigation/native-stack`：扫码、登录、对话页面栈。
- 原生 `WebSocket`：实时接收桌面快照并发送手机命令。

## v1 功能范围

桌面 AI 面板：

- 在聊天头部 action 区增加二维码图标。
- 点击后展示 Dropdown，包含二维码、有效期、连接状态、刷新、撤销。
- 当时由 `LocodeAgentPanel` 通过通用聊天工具栏插槽注入二维码控件；该控件与插槽现已移除。
- 桌面端作为 WebSocket host，向后端推送当前会话快照。
- 接收手机端 `send_text`、`stop_run`、`resolve_permission` 并复用现有桌面行为。

后端 Web API：

- 新增移动 pairing 服务。
- 创建 pairing 时生成 `pairingId`、`pairingCode`、`hostToken`，默认 TTL 5 分钟。
- claim pairing 时校验 `x-auth-token` 对应 Locode 用户必须等于桌面用户。
- WebSocket relay 只做绑定、校验、中继，不运行 agent runtime。
- host 断开、撤销或 TTL 过期后 pairing 失效。

手机 App：

- 扫码页：扫描二维码，优先复用 SecureStore token claim，失败进入登录页。
- 登录页：Locode 账号密码验证，成功后 claim pairing。
- 对话页：展示当前对话快照、运行状态、离线提示、自动重连。
- 操作：发送文本、停止运行、允许/拒绝权限、回答 AskUserQuestion。

## v1 暂不实现

- 附件上传和手机文件选择。
- 模型、思考强度、子代理设置。
- 会话切换、删除、重命名。
- 原始 runtime event 调试视图。
- 远程 `allowAll`。
- 应用商店发布流程。

## 接口摘要

二维码 payload：

```json
{
  "type": "locode-agent-pair",
  "version": 1,
  "baseUrl": "https://example.com/locode/shenbi",
  "locodeApiBaseUrl": "https://example.com/locode/shenbi/api/locode",
  "pairingId": "...",
  "pairingCode": "...",
  "expiresAt": "2026-06-03T12:00:00.000Z",
  "projectId": "...",
  "sessionId": "..."
}
```

HTTP：

- `POST /api/agent/mobile/pairings`
- `GET /api/agent/mobile/pairings/:pairingId`
- `DELETE /api/agent/mobile/pairings/:pairingId`
- `POST /api/agent/mobile/pairings/:pairingId/claim`

WebSocket：

- 路径：`/api/agent/mobile/ws`
- host 参数：`role=host&pairingId=...&token=hostToken`
- mobile 参数：`role=mobile&pairingId=...&token=connectToken`

消息：

- server -> mobile：`snapshot`、`snapshot_patch`、`host_offline`、`pairing_expired`、`error`
- mobile -> host：`send_text`、`stop_run`、`resolve_permission`
- host -> server：`host_snapshot`、`host_event`、`host_revoke`

## 测试计划

桌面 UI：

- QR action slot 只在 Locode AI 面板启用。
- Dropdown 能创建、刷新、撤销 pairing。
- 能正确显示等待扫码、手机已连接、断开和过期状态。

Web API：

- pairing 创建、TTL 过期、重复 claim、host 断开失效。
- mobile claim 必须通过 Locode token 验证且 `userCode` 匹配桌面用户。
- relay 能把 snapshot 推给手机，把 send/stop/permission 命令发回 host。

Locode bridge：

- 远端发送文本等价于桌面输入发送。
- 远端 stop 等价于桌面停止按钮。
- 远端 allow/deny 能恢复暂停的 permission 请求。
- 远端 AskUserQuestion 使用 `updatedInput.answers` 恢复 runtime。

Mobile：

- Android/iOS 扫码、登录、WebSocket 重连、离线提示。
- 当前对话、运行中、确认卡片、问题回答表单在手机端可操作。

## 验证命令

```bash
pnpm --filter @local/claude-code-agent-web-ui build
pnpm --filter @local/claude-code-agent-locode-bridge type-check
pnpm --filter @local/claude-code-agent-web-api test
pnpm --filter @shenbi/mobile-agent type-check
```
