# IM

消息与个人业务助手共用登录身份。个人业务助手复用 applications 的 AgentBubble、参数卡片、文件上传和 Node 会话协议，和联系人/群消息分开展示。

## 业务助手配置

Vite 环境配置：

| 配置 | 默认值 | 用途 |
| --- | --- | --- |
| `VITE_IM_ASSISTANT_ENABLED` | `true` | 设为 `false` 隐藏 IM 助手入口 |
| `VITE_IM_ASSISTANT_PROFILE` | `default` | 使用已有服务端模型配置，不含模型密钥 |
| `VITE_APPLICATIONS_URL` | 开发 `http://localhost:8890/`，生产 `/locode2/applications/` | 已发布业务页宿主 |

入口不绑定任何应用菜单 ID。应用列表来自当前用户的租户列表及 `/dde/meta/mcp-tools/applications?topUnit=`，直接复用该接口返回的应用 ID 与名称，不另行拼装或扩大可访问范围。选择后仅发现该应用的能力；原有应用助手启用策略和业务 API 鉴权继续生效。刷新应用会重读权限，撤权项不再可选。切换应用重建作用域，恢复所选应用本人的会话，不复制上一应用的参数。登录变化清理聊天与助手内存状态，迟到响应不得回填。

普通联系人与群聊不会收到个人参数或执行结果；群共享不属于该入口。

## 开发与部署

`pnpm --filter @locode/im dev` 默认监听 5180。开发代理 `/apis/locode` 到本地 8080 的 `/apis`，`/api/agent` 到 3100；可用 `LOCODE_API_TARGET`、`WEB_API_ORIGIN` 指定目标。部署时同样配置这两条代理及原 IM WebSocket 路径。业务页宿主应使用同源登录或既有登录流程，页面链接不携带认证令牌。

`pnpm --filter @locode/im build` 执行类型检查与生产构建。宿主与应用切换回归位于 applications 的 `im-host.test.ts`、`im-application-switch.test.tsx`；真实验收脚本位于 `document/im/process/optAgent/scripts/p2-im-smoke.mjs`。
