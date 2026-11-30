# DDE 组合示例

更新日期：2026-10-14。阅读步骤在此，执行只加载代码测试资源。

| 场景 | 单一执行来源 | 关键约束 |
| --- | --- | --- |
| 全量/水位/结构同步 | [integration](../../../locode-platform-core/src/test/resources/dde/integration/) | 稳定排序、业务键、水位CAS；DDL审批、dry-run/additive-only、显式执行并复探查 |
| 标准/质量/目录/血缘/匹配Demo | [phase3](../../../locode-platform-core/src/test/resources/dde/phase3/) | 通用原语组合、项目表落结果，并非治理专用算子 |
| 元数据/表级血缘/有界质量 | [governance](../../../locode-platform-core/src/test/resources/dde/governance/) | 项目页批累计、环/深度/行数上限，不把100K行堆BizModel |
| 依赖/进度/监控取消 | [jobs](../../../locode-platform-core/src/test/resources/dde/jobs/) | 同businessDate/runId、wait有界、取消协作式、rerun不等于resume |

专用项目库建表示例→注册DataService→替换占位符→运行现有测试或明确手工验收。平台只存作业管理，不存项目治理事实；私有凭据用环境变量。[操作流样例](flow-example.json)和[字段说明样本](node-specification.json)用于识别后端 OptFlow 的 `type/callParams`、依赖边和执行顺序。编辑器 `.api.json` 使用 Gateway 文档格式，生成或导入应查[当前类型](../../../locode-www/packages/editor-plugins/gateway/src/types.ts)。合同见 [contracts](../Description/contracts.md)、[jobs](../Description/jobs.md)、[governance](../Description/governance.md)。
