# 编排和验证Gateway接口

所属指南：应用研发。状态：当前指南。更新日期与代码核验：2026-10-14。
规范：[dde](../dde/README.md)。代码真源：[Gateway合同](../../locode-www/packages/schema/contracts/gateway)、[生成的AI节点参考](../../locode-www/skills/locode-api/references/nodes/index.md)、[运行清单](../../locode-www/packages/schema/contracts/gateway/operator-manifest.json)。

## 编排步骤

1. 先定义接口用途、可信应用/租户/模块、请求与返回Schema、调用主体和资源授权。设计草稿、沙箱执行、正式发布与业务调用分别验证。
2. 在 Gateway 图放入开始、业务处理和返回结果节点。编辑器中返回结果节点的合同名为 `end`，对应 DDE 运行类型 `results`。节点身份、类型和连线按[编辑器合同](../../locode-www/packages/schema/contracts/gateway/nodes/end.ts)与[运行类型映射](../../locode-www/packages/schema/contracts/gateway/operator-manifest.json)核对。
3. 在节点契约和对应 [nodeCallParams fixture](../../locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams)查看真实字段、默认值和`__type__`表达方式，配置变量来源；不照搬旧文档手写字段全集。
4. Query/Update使用元数据与绑定资源；SqlQuery/SqlRun/SqlWrite使用目标库和参数驱动SQL；HTTP/ES/Redis按真实节点respondType/返回与认证合同配置。
5. 控制流使用branch/cycle/jumpCycle/finishCycle/callModule；数据转换使用当前logic算子，文件/系统/工作流/作业治理能力按所属节点合同选择。没有注册的type不能由AI自行发明。
6. 在结果节点指定实际返回内容，并验证正式输入/输出Schema与动态Swagger。保存独立回读，先结构校验，再按授权做沙箱和必要业务测试。

## 参数、SQL与事务

callParams区分常量、变量、模板、对象/列表等包装；表达式在节点执行上下文中解析。字段路径、内置函数、查询后缀与动态SQL语法归dde/contracts及代码工具。请求数据不是可信租户/应用/主体来源，不允许参数覆盖授权上下文。

动态SQL要同时检查模板条件、真实参数值、缺参、类型、分页与数据范围；不能把可视化生成SQL视作完成注入/授权检查。事务行为以运行引擎和资源事务合同为准，手工commit/rollback需明确数据库和外围调用边界。

## 现行算子检索

查某个节点能否运行时，在[算子清单](../../locode-www/packages/schema/contracts/gateway/operator-manifest.json)中看它的运行类型、后端注册、编辑器合同与执行样例。一个运行类型可能对应多个编辑器表示。

从locode-www运行`pnpm dde:operators:check`，新增/删改算子同步后端注册、Gateway合同与执行fixture，再生成manifest；AI节点参考由合同生成。检查为空drift并运行alignment测试，不维护第二份手写AI描述或文档节点清单。

故障先核验原生接口身份/版本、当前权限与资源、参数求值、边依赖和真实结果。DDE日志趋势的调用次数与处理条数不同；异常/不可用不能显示为有效零值。需要实际运行监控见 [operations](../operations/README.md)。
