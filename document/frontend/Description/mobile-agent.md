# 手机 Agent 客户端与 relay 的保留范围

所属领域：frontend。状态：保留客户端/服务，IDE远程入口已移除。更新日期与代码核验：2026-10-14。
代码真源：[mobile-agent](../../../locode-www/apps/mobile-agent)、[mobilePairing.ts](../../../locode-www/vendor/claude-lib/apps/web-api/src/mobilePairing.ts)、[桌面面板](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/LocodeAgentPanel.tsx)。

2026-10-08起，IDE无二维码配对、会话快照推送或桌面WebSocket host；不能把仍存在的手机App/pairing服务宣称为可用的端到端远程开发入口。此移除是范围决定，不登记为必须恢复的遗留。

手机端为React Native/Expo，包含扫码、登录、聊天、SecureStore token与WebSocket交互。Web API仍保留pairings创建/读取/撤销/claim及mobile/ws relay，进程内store保存一次性pairing信息、hostToken和connectToken；claim验证Locode token且用户必须与创建者一致。relay只负责鉴权、中继和失效清理，不执行模型或工具。

保留协议使用locode-agent-pair二维码、5分钟默认TTL；host断开、撤销或到期失效。消息为snapshot/host_snapshot以及send_text/stop_run/resolve_permission等；附件快照剥离data，手机不上传附件，权限只单次allow/deny。AskUserQuestion回答沿updatedInput.answers。协议定义以客户端types与服务源码为准。

如未来重新批准远程功能，需重新评估桌面host、生产baseUrl/代理、单实例store与多实例黏性/共享存储、Android/iOS真实端、权限问题与失效状态；不能仅重放旧开发计划或恢复已移除的入口。环境地址可由MOBILE_AGENT_LOCODE_API_BASE_URL/LOCODE_API_BASE_URL指定，实际路由以部署配置为准。
