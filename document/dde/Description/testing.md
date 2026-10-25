# DDE 验证与证据范围

所属领域：dde。状态：当前实现与契约。更新日期：2026-10-21。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

注册、合同与执行fixture三源检查：locode-www执行pnpm dde:operators:check，schema的manifest-alignment验证当前清单；AI参考直接从合同生成。执行夹具统一 [DDE测试资源](../../../locode-platform-core/src/test/resources/dde/)，人读步骤见 [示例](../examples/README.md)。

Stage* middle-platform集成默认排除；仅显式-Pmiddle-platform-tests执行受影响类。DDE_TEST_MYSQL_URL/USER/PASSWORD指向专用test库，凭据私有注入，不解析Markdown。Gateway/schema按包运行既有测试；普通说明只核验引用。

2026-08-03专库39项闭合sqlWrite四写类型/keys/1K-100K批量/batch+continue、sqlQuery分页/fetchSize/limit/超时、关系级联及权限；旧todolist的“P1真实库待完成”已被后续证据闭合。2026-08-13治理基线core595/agent12/后台24仅代表当期分母。100K质量按页批/项目累计，不全量堆BizModel。

专库结果不证明生产迁移部署、ES长链、实际通知、PG/Oracle模板或第二独立项目已通过；见 [唯一遗留](../backlog.md)。事务scope/commitOutcome/池刷新/关闭失败/重复不积累验证归 [resource](../../resource/Description/transactions.md)。

2026-10-21 隔离验证：`MetadataUpdateOperationRelationConfigTest` 与 `MetaRelationPathUtilTest` 共 17 项实际执行通过（`-DskipTests=false`，无跳过），修复前同批 4 项失败。覆盖显式零深度与空/非空 relations、动态求值为零、缺省深度仍为 1、非零冲突、英文报错；元数据服务为 mock，连接获取零调用，未运行真实数据库更新。只放行显式 `withChildrenDeep=0`，不更改缺省值或 query 行为。

四算子的选择与表达式说明、示例、节点提示和中英文展示同步核对源码；assignment 只指导修改其他已有目标，不添加运行时状态或校验。使用既有四源清单检查、Skills 资源测试及 API JSON 校验，不以文档检查代替业务请求验收。验证记录位于本机临时目录 `metadata-update-relations-20261021`；当前服务未重启加载这些改动。

展示资源：15 条既有 Gateway 说明遗漏（LoopEnd、Script、CreateFlow、TaskList、FlowQuery、SerialNumber）已补齐中英文，各更新 8 条、补入 7 条；待翻译清单仅移除对应 8 个旧路径，共享条目的其他引用保留。全量 canonical/display 对齐及展示边界测试共 4 项通过，i18n 资源检查 61 组通过。只同步展示资源与清单，不修改规范合同、引擎逻辑或校验机制；验证记录位于本机临时目录 `gateway-display-resources-20261021`。

## 算子 Spring Bean 注册（2026-10-21）

检查全部 6 个生产注册器的 91 条注册，原有 23 处直接创建实例中，8 个算子已有具名 Spring Bean 且依赖 `MessageSource`：assignment、compare、defineData、encrypt、decipher、chartImage、csvWrite、objWrite。逻辑和文件注册器改为注入并注册这些既有 Bean；其余 15 个无容器依赖的实例保留。未增加注册框架、空值 fallback、状态或业务校验。

`OperationRegistrationTest` 使用独立 Spring 上下文和 mock 引擎，不连接数据库。2 个测试核对 8 个实际注册对象与容器 Bean 的身份，并执行 16 次中英文缺参分支，包含 assignment 的对象表达式求值为空。换回旧注册器后，同一回归出现实例身份失败与 `messageSource=null` 空指针；修复后，与既有 `DdeOperatorSafetyContractTest`、`OptNodeParamUtilExpressionTest`、`ExpressionFunctionTest` 合计 39 项实际执行通过、无跳过。16 次分支是其中的覆盖，不另外累计为测试数。

纳入远端 master 的分页修复后，以上 39 项与既有 `QuerySqlPaginationTotalTest` 的 5 项合计 44 项实际执行通过、无跳过。两次验证分母重叠，不累计为 83 项。

验证在隔离工作区完成，没有运行新增申请或其它真实业务写入。原 ShenBi 轮次于本地 14:53:23 自然 `end_turn`，终态轨迹确认 152 条当前消息已持久保存；用户随后于 15:04 启动新轮次，并明确要求立即将本线程全部改动合并推送 master。本次从隔离区交付源码，正在测试的主工作区、服务与安装中的 Skills 保留原版本，不刷新会话或触发加载。日志及原轮次轨迹保存在本机 TEMP 的 `dde-bean-registration-20261021`；源码提交不代表后台已重新打包加载。
