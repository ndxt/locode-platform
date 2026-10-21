# DDE 验证与证据范围

所属领域：dde。状态：当前实现与契约。更新日期：2026-10-21。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

四源门禁：locode-www执行pnpm dde:operators:check，schema的manifest-alignment验证当前清单。执行夹具统一 [DDE测试资源](../../../locode-platform-core/src/test/resources/dde/)，人读步骤见 [示例](../examples/README.md)。

Stage* middle-platform集成默认排除；仅显式-Pmiddle-platform-tests执行受影响类。DDE_TEST_MYSQL_URL/USER/PASSWORD指向专用test库，凭据私有注入，不解析Markdown。Gateway/schema按包运行既有测试；普通说明只核验引用。

2026-08-03专库39项闭合sqlWrite四写类型/keys/1K-100K批量/batch+continue、sqlQuery分页/fetchSize/limit/超时、关系级联及权限；旧todolist的“P1真实库待完成”已被后续证据闭合。2026-08-13治理基线core595/agent12/后台24仅代表当期分母。100K质量按页批/项目累计，不全量堆BizModel。

专库结果不证明生产迁移部署、ES长链、实际通知、PG/Oracle模板或第二独立项目已通过；见 [唯一遗留](../backlog.md)。事务scope/commitOutcome/池刷新/关闭失败/重复不积累验证归 [resource](../../resource/Description/transactions.md)。

2026-10-21 隔离验证：`MetadataUpdateOperationRelationConfigTest` 与 `MetaRelationPathUtilTest` 共 17 项实际执行通过（`-DskipTests=false`，无跳过），修复前同批 4 项失败。覆盖显式零深度与空/非空 relations、动态求值为零、缺省深度仍为 1、非零冲突、英文报错；元数据服务为 mock，连接获取零调用，未运行真实数据库更新。只放行显式 `withChildrenDeep=0`，不更改缺省值或 query 行为。

四算子的选择与表达式说明、示例、节点提示和中英文展示同步核对源码；assignment 只指导修改其他已有目标，不添加运行时状态或校验。使用既有四源清单检查、Skills 资源测试及 API JSON 校验，不以文档检查代替业务请求验收。验证记录位于本机临时目录 `metadata-update-relations-20261021`；当前服务未重启加载这些改动。

展示资源：15 条既有 Gateway 说明遗漏（LoopEnd、Script、CreateFlow、TaskList、FlowQuery、SerialNumber）已补齐中英文，各更新 8 条、补入 7 条；待翻译清单仅移除对应 8 个旧路径，共享条目的其他引用保留。全量 canonical/display 对齐及展示边界测试共 4 项通过，i18n 资源检查 61 组通过。只同步展示资源与清单，不修改规范合同、引擎逻辑或校验机制；验证记录位于本机临时目录 `gateway-display-resources-20261021`。
