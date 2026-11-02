# Gateway 与 DDE 架构

所属领域：dde。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

代码真源：[DDE后端](../../../locode-platform-core/src/main/java/net/locode/platform/dde/)、[Gateway合同](../../../locode-www/packages/schema/contracts/gateway/)、[编辑器](../../../locode-www/packages/editor-plugins/gateway/)。

## 执行链与边界

OptApiDraft/OptApiInfo保存设计与发布API。DoApiController将可信登录主体、租户、API Client/匿名角色与参数带入DataOptContext，经RunOptApi/BizOptFlowImpl执行节点/连线；结果按dataSetId进入BizModel。控制节点负责分支、循环、子API与出口。节点参数由OptNodeParamUtil/BizModelJSONTransform求值。

Spring平台库事务与动态DataService的TransactionScope分别维护自己的资源。平台提供SQL/元数据/集合/文件/系统/工作流原语，集成、水位、血缘、质量采用项目组合模板。F_DDE_JOB_RUN属于平台运行管理，业务批次/水位/治理事实归项目库。没有日志级CDC、湖仓、字段级血缘或goldenRecord内核，不据通用SQL宣称完整数据中台产品。

运行不加载document。机器模板归core/src/test/resources/dde，合同与运行清单归schema/contracts/gateway，AI节点参考由合同生成到Skills。算子变更同步Java注册、Gateway合同和执行fixture三个实际来源，数量使用检查输出，不维护未参与运行的手写AI描述清单。见 [开发](development.md)、[作业](jobs.md)、[数据范围](data-scope.md)、[资源事务](../../resource/Description/transactions.md)。
