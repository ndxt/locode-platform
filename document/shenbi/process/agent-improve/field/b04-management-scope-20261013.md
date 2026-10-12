# B04 应用知识管理现场归属与保存

2026-10-13，真实 UserD / Uuxbgvbt，TestOnt01 / Toftxj8v。使用现有开发凭据经 5173 代理调用 `/api/agent/runtime/knowledge/bases` 管理 REST；服务向 8080 验证真实当前用户及应用开发权限。没有引入 Bubble MCP、业务会话或模型请求，也没有重启 3100。

[预检](b04-management-preflight-20261013.json) 确认当前应用目录为空、新随机 KB ID 返回 404；[独立提案](b04-management-proposal-20261013.json) 固定一个 KB 和一份纯文本哨兵文档。[完整回执](b04-management-roundtrip-20261013.json) 保留每次实际操作、拒绝和独立读取：

- 一次创建后原生派生归属精确为 TestOnt01 / Toftxj8v，文档 ID 与正文读回一致。
- 同 ID 只更新 KB 名称、省略 documents，文档完整保留；随后增量 sync 更新该唯一文档，详情正文与提案一致。
- 新随机 ID 不带 applicationId 的创建返回 400，该 ID 仍 404、目录不出现；不能凭此声称真实历史未归属 KB 已验。
- 对真实已创建 KB 和文档使用不存在的另一应用上下文，直接 ID 读取返回 404；虚构租户参数返回 403。这里只证明上下文不一致和租户参数拒绝，没有创建真实第二应用/租户的 KB。
- 对已绑定 KB 显式 null/空 applicationId 更新均为 400；独立回读原归属、名称、文档未变。最终目录只含一次该测试 KB。

测试 KB 与哨兵文档保留用于后续真正的 Bubble 知识检索。管理保存通过不代替普通业务身份的检索、直接 ID 选择和续会话复验。当前 UI 普通聊天会进入模型，未连接无模型 `/business/knowledge` 按钮；没有通过私有状态或浏览器 token 读取绕过正常入口。真实 foreign-app/foreign-tenant KB、历史未归属材料、普通业务检索和真实回答引用仍未验，B04/B15 不记整体完成。
