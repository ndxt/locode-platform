# DDE 工件与执行合同

所属领域：dde。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

## 代码真源

[GatewayDocument类型](../../../locode-www/packages/editor-plugins/gateway/src/types.ts)定义.api.json；[Gateway合同目录](../../../locode-www/packages/schema/contracts/gateway/)定义节点/端口/属性；OptApiInfo/OptApiDraft维护原生发布与草稿字段。

接口extProps见 [元数据](api-metadata.md)，导出见 [OpenAPI](api-documentation.md)，授权发现见 [工具目录](tool-discovery.md)。HTTP方法不替代x-agent.execution.effect，摘要不授予调用权限；async_run是API原生异步标志，code=0表示受理，业务终态使用业务既有状态查询。

参数遵循 [callParams](call-params.md)：顶层裸字符串原样传值；template/variable/JSON转换有不同求值规则。=expr返回原始类型，普通占位模板字符串化；可信用户取执行上下文。SQL片段见 [参数驱动SQL](parameter-driven-sql.md)，权限锚点见 [数据范围](data-scope.md)。

草稿保存和发布是不同动作；workspace目录不改变API业务模块权限，正式执行读取已发布工件。调试使用显式草稿上下文，不用调试结果代替发布API端到端验收。变更运行pnpm dde:operators:check，再按影响运行现有测试。
