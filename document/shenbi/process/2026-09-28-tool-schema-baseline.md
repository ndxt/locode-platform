# ToolSearch 工具规模测试口径修正

关联：[能力与效率实施计划](2026-09-28-agent-capability-efficiency-review.md) P0-0 / P0-1。

Pi原用例把初始请求的全部基础工具，与仅有领域工具的定义集合比较，分子分母范围不同；后者还包含RuntimeTool专用字段，未完全对应ModelRequest.tools。保持原0.6阈值，改用同registry、同配置、同用户文本下的两份实际模型适配器请求：默认按需加载，以及已有executionPolicy.allowedTools=['*']的严格全可见路径。

测试先验证完整集合、名称无重复、共同基础工具schema逐项一致，再比较相同ModelRequest.tools字段的JSON字符数；保留激活最多8项、领域工具实际执行1次的检查。没有新增生产开关或降低通过标准。

| 固定fixture中的请求 | 工具数 | ModelRequest.tools JSON字符 |
| --- | ---: | ---: |
| 默认首轮 | 14 | 10,967 |
| ToolSearch激活后 | 22（其中领域工具8） | 16,875 |
| 严格全可见首轮 | 34（其中领域工具20） | 25,727 |

默认首轮为完整集合的42.63%，低于原60%阈值；旧分母14,761仅含领域工具，不能用于相同范围比较。本批修正评测口径，不声称新实现减少了工具schema。以上也不等于完整HTTP请求、token估算或真实模型费用；测试只运行内存脚本模型。

权限超时回归同时修正了测试时序：原用例依赖真实20 ms壁钟，整套并行负载下可在进入权限等待前耗尽执行时限，正确地产生AGENT_TIMEOUT，而非用例要覆盖的权限租约到期。现在仅在该测试内控制Date及计时器，先接收真实permission_request并确认waiting_permission，再验证19 ms仍等待、20 ms准确到期。保留maxRunMs=20、AGENT_PERMISSION_TIMEOUT及waiting_permission期待；没有更改产品分类、授权逻辑或增加兼容代码。

验证：ToolSearch定向1/1、Pi全套81/81；权限超时定向1/1、所在runtime文件41/41通过。最后统一验证在`locode-www/vendor/claude-lib`执行：`pnpm -r check`、`pnpm check:browser`、`pnpm -r build`、`pnpm test:exports`均通过；受控时序修改冻结后只运行一次`pnpm test`，62个文件、754/754通过。上述定向与全套用例存在重叠，不累加为独立总数。

首轮753/754及隔离权限测试通过的原始日志保留，最终日志为`shenbi-final-round-root-test-final-20260928.log`（本机临时目录）；没有通过反复重试筛选绿色结果。本批仅修改测试与文档，不包含真实模型调用或业务现场验收。
