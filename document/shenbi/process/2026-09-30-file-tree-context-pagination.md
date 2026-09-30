# 文件树有界投影（CONTEXT-15）

实际 Trace 的大返回归因把 file_tree list 列为优先减量项：attempt-21 首轮后该结果
77444 字符、估算 23731 token。原合同同时输出递归树和 flatNodes，存在重复表达。

现在只输出一份平铺 nodes，删除 flatNodes 和 children；每个节点保留稳定 ID、parentId、
path、remoteId 和 sortOrder。默认 50 项、最多 100 项，nodePage 提供全目录 total、筛选后
matched、returned、nextOffset。pathPrefix 只匹配精确路径及其子孙，不能纳入同前缀兄弟。
翻页携带同一 expectedRevision；版本改变则拒绝混合枚举，重新从 offset 0 开始。
非法筛选/分页/版本参数在后台 I/O 前拒绝，不把类型错误静默变成全目录读取。

活动调用、公开类型、测试和 Skills 同步更新，没有保留旧输出兼容副本。Skills 另明确
Markdown 计划不能替代运行时任务账本、不得通过无关 mkdir/rmdir 探测保存通道。
这些指导不是跨参数的全局有效进展守卫，VERTICAL-PROGRESS-001 仍待确定性回归和现场验证。

## 验证

新增四项回归覆盖 137 个节点完整分母/三页无重复、兄弟目录隔离与真实身份、版本变化拒绝、
非法输入写前拒绝。首次回归发现 handler 静默丢弃数值 pathPrefix，已修复并补充版本类型反例。
最终 MCP 521 通过、1 项既有跳过；包类型、浏览器边界、58 个工作区包构建和 Skills 检查通过。
隔离工作树的全 vendor check 因 cwd 依赖链接缺失未通过，不作为通过证据；首次测试与另一个
会清理 dist 的构建并发造成加载失败，串行重跑后通过，没有为此增加产品代码。

同一真实后台 revision 1029、133 个节点，使用隔离编译后的公共 service，经已有认证客户端
只读适配器测量。三页全部稳定 ID 与原结果逐项一致，前后版本相同，写入数 0：

| 返回 | 紧凑 JSON 字符 | UTF-8 字节 | 范围 |
| --- | ---: | ---: | --- |
| 原全量重复合同 | 46005 | 55253 | 133 个节点 |
| 新默认页 | 9533 | 11309 | 50/133，下一页明确 |
| 新评测目录页 | 2705 | 2965 | 10/10，无下一页 |

默认页字节减少 79.53%，限定目录页减少 94.63%。完整枚举需要三页；这里没有宣称三页总成本、
历史 Trace 全结果或整项任务 token 的相同比例收益，也没有把隔离 service 测量当作 Agent
实际加载。首次只读请求 500 与后台 Redis connection reset 同时发生；一次有界重试成功。
原始测量见 [同版本证据](agent-evaluation/vertical-001/file-tree-same-version-size.json)。

下一步按仓库同步重建流程加载，在固定 glm-5.3 条件下继续有界五域批次，采集真实返回规模、
有效进展、完整需求与运行验收；stage/diff/Read 的历史大返回继续按证据处理。
