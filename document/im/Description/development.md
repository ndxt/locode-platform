# IM 开发与验证

所属领域：im。更新/代码核验：2026-10-14，基线 `b9177d40d`。状态：当前维护入口。

实时连接/显示问题先查packages/im与应用或编辑器宿主装配；REST群成员/历史/已读查Java im/controller与Manager/DAO；握手身份/代理查后台WebSocketConfig。Agent私人会话在ImAgentConversationManager/DAO，参数/模型执行逻辑归业务助手Node；不要把个人表单/回执投递群或将共享IM恢复成旧apps/im门户。

新增接口遵守Java PO/DAO/*Manager/Controller、i18n、@CertificateFilter和WrapUpResponseBody约定。当前主体从认证解析，发送人、读者、成员、租户与目标按真实权限核；前端ID/显示名不能替代服务端资格。

验证优先现有packages/im和editor IM tests、Java im测试及业务助手会话回归。会话分片保存/删除必须验证事务回滚、并发补写、当前版本、跨用户/租户/应用拒绝；列表验证有限摘要、稳定游标及同时间/插删边界。通知测试区分保存记录、WebSocket发出与外部移动推送送达。

本轮只有文档/测试夹具归位，没有修改WS/REST运行协议，没有清理数据库消息或运行现场聊天。旧ImApiDoc源`b9177d40d:document/frontpage/process/www-todolist/ImApiDoc.md`为历史参考，正式入口由本领域合同维护。未来归档/删除需先完成IM-01设计与真实规模评估。
