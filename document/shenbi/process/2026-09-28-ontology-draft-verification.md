# CROSS-EVIDENCE-4：本体草稿验证适配器

模块级 `.ontology.json` 现在进入与页面、接口、流程和数据库相同的版本证据账本。它独立读取后台文档，保留真实 fileId/fileType/moduleId，并将逻辑 ontologyId 留在 definition 中。宿主解析时传入本地版本及完整正文，避免将模型语义 ID 当成保存身份。

验证读取整个模块的合并草稿与完整组版本表，确认所选文档版本属于该表，再调用后台只读语义诊断。诊断后重新读取文档、版本表与合并草稿；观察到身份、内容或版本变化时拒绝采用这次诊断，等待重新验证。这样可绑定上下游内容和诊断对应的版本，但不是跨资源原子快照。

实际值形状为 `{definition,revisions,mergedContentSha256,diagnostics}`，跨域检查可引用 `/definition/...`。出现 error 诊断时 valid=false；warning 保留在证据中。后台保存必然改写的 version.number/baseVersion/state 与两类 review 回执不作为冻结写入意图，实际回读仍全部保留，必要时可显式检查。其他字段不清洗、不替换。

## 验证

- 修复前 10 个定向用例全部失败，原适配器不支持本体路径。
- 修复后扩展为 15/15：覆盖原生身份、逻辑身份保留、宿主版本、跨应用/模块拒绝、错误/畸形诊断、警告可见、诊断期间身份/正文/版本变化、文档未包含于组版本表。
- MCP 整包 381 通过、1 项既有跳过；vendor 892/892、Skills 29/29；包类型检查与 browser check 通过。
- 完整构建与构建后 exports 通过。尚未用真实模型执行这一新增适配器，现场证据在五域切片中采集。

这些测试验证适配器和确定性夹具；没有把模拟返回的空诊断当成真实业务模型验收。应用级共享本体适配、发布审批、实现绑定的实际行为、业务流程终态仍分别未验证。下一批由真实 Agent 生成独立五域切片，再进行后台与运行验收；既有 TestOnt01 业务完成状态不作为这批成功证据。

## 现场整合补漏 CROSS-EVIDENCE-4A

本批已以 cb6354b0b 推送。随后独立HTTP探针发现公共readFile遗漏moduleId，原测试mock遮蔽了真实读取链路；已单独修复并补充4项HTTP链路反例，MCP385通过1跳过、包check/build通过。真实后台现在可返回绑定版本的语义诊断；原文档诊断有错误时valid=false，不清洗为通过。五域评测因此主动中断一次、保留检查点，详见[VERTICAL-HOST-001](agent-evaluation/vertical-001/observations.md)。
