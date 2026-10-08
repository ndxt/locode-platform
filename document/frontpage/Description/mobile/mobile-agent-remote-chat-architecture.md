# 手机端远程接入 AI 对话历史架构

## 当前状态（2026-10-08）

IDE 的 AI 智能助手已移除手机接入入口及桌面宿主桥接，包括二维码配对、会话快照推送和手机命令接收。`apps/mobile-agent` 手机 App 与 Web API 的 pairing/relay 服务仍保留，但 IDE 不再提供配对流程或桌面 WebSocket host。

下文记录移除前的设计与协议，不能作为当前 IDE 功能或实现说明。

## 历史架构原则

v1 保持桌面 AI 面板持有 agent runtime。后端只负责 pairing、鉴权和 WebSocket relay，不接管模型调用、工具执行、文件系统访问或 permission 决策。手机端是当前桌面会话的远程控制面板，桌面关闭、切换项目或 pairing 失效后手机端断开。

## 组件职责

> 2026-09-16 历史复核：当时桌面端面板为
> `vendor/claude-lib/packages/locode-bridge/src/LocodeAgentPanel.tsx`，通过聊天工具栏插槽注入配对控件；pairing 服务
> 在 `vendor/claude-lib/apps/web-api/src/mobilePairing.ts`（POST/GET/DELETE
> `/api/agent/mobile/pairings`）；手机端 App 为 `apps/mobile-agent`（Expo / React Native）。桌面入口及宿主桥接现已移除。

桌面端 `LocodeAgentPanel`：

- 持有 runtime host、session、timeline、pending permission、运行状态。
- 生成手机端快照 `MobileAgentSnapshot`。
- 创建 pairing 并作为 host 连接 relay WebSocket。
- 把 `host_snapshot` 推给后端。
- 接收手机命令并调用现有 `submitToRuntime`、`stopCurrentRun`、`resolvePermission`。

通用 Web UI：

- 当时 `ChatHeader` 和 `ChatPanel` 提供会话按钮前的可选操作插槽，该插槽现已随手机接入移除。
- 不感知手机接入协议。
- 其他 AI 面板不传 slot 时保持原行为。

后端 `MobileAgentPairingService`：

- 管理 pairing 生命周期。
- 创建一次性 `pairingId`、`pairingCode`、`hostToken`。
- claim 时校验 Locode token，并强制用户匹配。
- 为 host/mobile 建立同一 pairing 下的 WebSocket 绑定。
- host 断开、撤销或过期时关闭 pairing。

手机端 `apps/mobile-agent`：

- 扫码并解析二维码 payload。
- 完成 Locode 登录验证并保存 token。
- claim pairing 得到 `connectToken`。
- 连接 WebSocket，展示 `snapshot`。
- 发送手机命令给桌面 host。

## 数据流

```mermaid
sequenceDiagram
  participant Desktop as 桌面 AI 面板
  participant Relay as Web API Relay
  participant Mobile as 手机 App
  participant Auth as Locode Auth

  Desktop->>Relay: POST /api/agent/mobile/pairings
  Relay-->>Desktop: pairingId, pairingCode, hostToken, qrPayload
  Desktop->>Relay: WS role=host
  Desktop->>Relay: host_snapshot
  Mobile->>Mobile: 扫描二维码
  Mobile->>Auth: /sys/auth/login + /sys/auth/loginInfo
  Auth-->>Mobile: x-auth-token / accessToken
  Mobile->>Relay: POST /pairings/:id/claim + x-auth-token
  Relay->>Auth: /sys/auth/currentUser + x-auth-token
  Auth-->>Relay: userCode
  Relay-->>Mobile: connectToken, wsUrl
  Mobile->>Relay: WS role=mobile
  Relay->>Desktop: mobile_connected
  Relay-->>Mobile: snapshot
  Mobile->>Relay: send_text / stop_run / resolve_permission
  Relay->>Desktop: 中继命令
  Desktop->>Relay: host_snapshot
  Relay-->>Mobile: snapshot
```

## Pairing 生命周期

1. 桌面端打开 Dropdown 后创建 pairing。
2. 后端保存 pairing record，默认有效期 5 分钟。
3. 桌面用 `hostToken` 连接 WebSocket。
4. 手机扫码后必须先登录 Locode，再用 token claim pairing。
5. claim 成功后后端返回 `connectToken`，手机用它连接 WebSocket。
6. host 断开、host revoke、pairing 过期都会关闭 host/mobile socket 并删除 record。

安全约束：

- 二维码不直接授权，只提供一次性 pairing 信息。
- claim 必须带 `x-auth-token`。
- 后端用 `/sys/auth/currentUser` 校验 token。
- token 对应 `userCode` 必须与桌面创建 pairing 时的 `userCode` 一致。
- 手机端权限确认只允许单次 allow/deny。

## 快照结构

`MobileAgentSnapshot` 包含：

- `projectId`
- `sessionId`
- `sessionTitle`
- `items`
- `running`
- `canSend`
- `pendingPermission`
- `contextUsage`

桌面同步用户消息附件时会剥离 `data` 字段，只保留附件元信息，避免 WebSocket 反复传输大块二进制。v1 手机端不支持附件上传。

## 命令映射

`send_text`：

- 手机端传文本。
- 桌面端调用与输入框相同的发送函数。
- 仍走现有 slash command 解析和 runtime 提交流程。

`stop_run`：

- 手机端请求停止。
- 桌面端调用 `stopCurrentRun()`。

`resolve_permission`：

- 手机端传 `requestId` 和 `PermissionDecision`。
- 桌面端先校验当前 pending permission 的 `requestId`。
- AskUserQuestion 使用 `updatedInput.answers` 语义，与桌面问题面板兼容。

## 部署注意事项

生产环境页面在 `/locode/shenbi` 下时，二维码中的：

- `baseUrl` 为 `${origin}/locode/shenbi`
- `locodeApiBaseUrl` 为 `${origin}/locode/shenbi/api/locode`

开发环境默认：

- agent API 在当前 origin 的 `/api/agent/*` 代理路径。
- Locode API 为 `${origin}/apis/locode`。

如果 Web API 独立部署且无法从 request URL 推导 Locode API 地址，可配置：

- `MOBILE_AGENT_LOCODE_API_BASE_URL`
- `LOCODE_API_BASE_URL`

## 已知风险

- 手机端首次登录依赖 Locode 登录接口返回 `x-auth-token` 或 `/sys/auth/loginInfo.accessToken`。
- 当前 relay 是进程内 pairing store，多实例部署需要后续迁移到 Redis 或 sticky session。
- `snapshot_patch` v1 仅保留协议位，主要同步方式是 host 全量 snapshot。
- 手机端 AskUserQuestion 当前实现为轻量表单，不包含桌面端 markdown preview 体验。
