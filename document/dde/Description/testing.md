# DDE 验证与证据范围

所属领域：dde。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

四源门禁：locode-www执行pnpm dde:operators:check，schema的manifest-alignment验证当前清单。执行夹具统一 [DDE测试资源](../../../locode-platform-core/src/test/resources/dde/)，人读步骤见 [示例](../examples/README.md)。

Stage* middle-platform集成默认排除；仅显式-Pmiddle-platform-tests执行受影响类。DDE_TEST_MYSQL_URL/USER/PASSWORD指向专用test库，凭据私有注入，不解析Markdown。Gateway/schema按包运行既有测试；普通说明只核验引用。

2026-08-03专库39项闭合sqlWrite四写类型/keys/1K-100K批量/batch+continue、sqlQuery分页/fetchSize/limit/超时、关系级联及权限；旧todolist的“P1真实库待完成”已被后续证据闭合。2026-08-13治理基线core595/agent12/后台24仅代表当期分母。100K质量按页批/项目累计，不全量堆BizModel。

专库结果不证明生产迁移部署、ES长链、实际通知、PG/Oracle模板或第二独立项目已通过；见 [唯一遗留](../backlog.md)。事务scope/commitOutcome/池刷新/关闭失败/重复不积累验证归 [resource](../../resource/Description/transactions.md)。
