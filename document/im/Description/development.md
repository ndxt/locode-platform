# IM 开发与验证

所属领域为 IM。本文描述当前维护入口和验收范围。

普通消息出现连接、显示或未读异常时，先区分浏览器 STOMP、共享 IM 包、Java 消息/群组控制器及部署代理。AgentBubble 的历史保存问题从专用 Node → Java 存储适配器查起。ShenBi 开发历史缺失则检查 IDE 的项目 IndexedDB、当前账号和引擎。[IM 接口](contracts.md) · [开发会话存储与恢复](../../shenbi/Description/contracts.md#ide-开发会话的保存与恢复)

新增接口遵守 Java 的 `PO/DAO/*Manager/Controller` 分层、i18n、`@CertificateFilter` 和 `WrapUpResponseBody` 约定。服务端从认证身份确定操作者，并按目标数据核对发送、读取和管理权限。

Web 界面从共享 `ChatWindow`、`OrganizationDirectory`、`NewConversationDialog` 和 `Panel` 开始排查。IDE 负责传入工作组能力及项目群焦点，运行端适配应用身份和入口位置。「消息」使用账号范围，组织树和选人使用应用租户。机构群开关包含应用设置保存、IDE 回读和运行端配置加载。[共享 IM 包](../../../locode-www/packages/im/README.md)

验证时使用以下入口。

- 从共享包的 `Panel.test.tsx` 和 preview 的 `im-workspace.test.tsx` 核对窗口导航、项目群定位、按租户组织树及选人，以及普通群成员控制。从 `ApplicationImSettings.test.tsx` 核对设置读写，从运行端 `ApplicationIm.test.tsx` 核对配置和消息分页。
- `application-im-drag.spec.ts` 使用独立应用布局夹具拦截 REST 和 STOMP，用于验证浏览器窗口及入口交互。
- 后端 `ImGroupLifecycleJdbcTest`、`ImGroupManagerMembershipTest` 和 `ImGroupMessageDeliveryTest` 用于核对建群事务、机构首次并发打开、角色权限、会话摘要和消息投递。原生建群使用共享 API，可从 `apps/mobile-shell/src/im/groups.test.ts` 核对。
- 私人会话的 JDBC 用例覆盖分片往返、失败回滚、分页和所有者隔离；Manager 用例覆盖可信身份写入、过期版本、竞争更新和缺失分片。通知验证分别核对消息保存、WebSocket 投递和外部移动推送。[JDBC 回归](../../../locode-platform-core/src/test/java/net/locode/platform/im/service/impl/ImAgentConversationJdbcTest.java) · [身份与版本回归](../../../locode-platform-core/src/test/java/net/locode/platform/im/service/impl/ImAgentConversationManagerImplTest.java)

2026-11-20 在隔离环境重跑私人会话 JDBC 与 Manager 用例，分别通过 2 项和 10 项。范围为 Java 服务与 H2/Mock，不含浏览器、实时推送或外部部署。

既有普通群若缺少会话摘要，可由维护人员按环境选择补齐 SQL。脚本仅插入当前群成员缺失的摘要，保留原消息、摘要及未读数。该操作属于可选的数据维护，应用启动时不执行。[MySQL](../../../locode-background-apis/deploy/sql/20261119_im_group_conversation_backfill_mysql.sql) · [Vastbase](../../../locode-background-apis/deploy/sql/20261119_im_group_conversation_backfill_vastbase.sql)
