# 测试计划

locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/BizOptFlowImpl.java 是一个可视化的业务流程引擎，其中的run方法运行业务流，
业务流为一个一定义的json结构，参见 locode-ai-support/src/main/resources/template/optNodeSpecification.json 
示例参见 locode-ai-support/src/main/resources/template/optFlowExample.json
业务流中的节点 参见 locode-ai-support/src/main/resources/template/optNodeList.json
每个节点的参数参见 locode-ai-support/src/main/resources/template/nodeCallParams
————————————————
现在我想做的事如何 编写一个测试用例，来验证 BizOptFlowImpl 中的 run 方法。请分析并形成测试用例生成计划 写入到  document/ai-prompt/dde/test-plan.md 中

# 测试P0阶段开发

执行 document/ai-prompt/dde/test-plan.md 中 P0阶段开发：
1. 用 json 文件来 初始化 IOptApiInfo（OptApiInfo）对象， 以便于手动调整
2. 测试业务量流程中 不要有数据库持久化的节点，这个需要依赖资源的配置， 数据可以通过 defineData 节点创建

# 运行测试用例

我们来分析 | TC-002 | 单个操作节点 | Failure | 返回数据类型验证失败（期望 List，实际 JSONObject） |  告诉我 期望的是什么返回结果？ 实际的返回 结果又是什么？ 

# 测试P1阶段开发前准备

P0阶段的 TC-202 (range 循环) 存在的问题 已经手动修复
注释：业务流定义中  "targetData": "${data1}",  这样写法是不对的 targetData 
作为 leftValue（赋值对象，等号左边的值，前面误写为rightValue已经修复）它本身只能是一个变量，所以应该直接写为 "targetData": "data1", 这个我已经手工修复
另外 在 测试用例中 的
"data": "{\"status\":\"success\",\"code\":0,\"message\":\"分支条件为真\"}"
应该更改为 json格式而不是json格式的字符串
"data": {"status":"success","code":0,"message":"分支条件为真"}
这个需要你（ai）修改一下

在开始测试P1阶段开发前再次运行P0阶段的测试用例，将测试结果更新到 document/ai-prompt/dde/P0_TEST_COMPLETION_SUMMARY.md 中

# 测试P1阶段开发

请根据前面document/ai-prompt/dde/P0_TEST_COMPLETION_SUMMARY.md 的信息，扩展 P1 和 P2 阶段的测试：
- 添加更复杂的循环场景 (嵌套循环、break/continue)
- 添加模块调用测试
- 添加更多异常处理场景
- 添加性能和压力测试

# 切换到opencode进行测试阶段P1开发

请认真阅读 document/ai-prompt/dde/test-plan.md 中的测试计划
进行 测试阶段P1的开发
开发的规范和习惯要和P0阶段保持一致


请继续完成测试阶段P2的开发，并将测试结果写入到 document/ai-prompt/dde/P2_TEST_COMPLETION_SUMMARY.md

请继续完成测试阶段P3的开发，并将测试结果写入到 document/ai-prompt/dde/P3_TEST_COMPLETION_SUMMARY.md


# 添加一个参数依赖流转测试

我们再次阅读 locode-ai-support/src/main/resources/template/optNodeSpecification.json 注意到 26行
"edgeType": "P/T 依赖类型； P parameter参数依赖， T time时序依赖， 默认为T",
我们前面测试都是T时序依赖，就是 前面一个节点执行完执行下一个节点， 每个节点后续也只有一个节点。
但是 参数依赖不一样，比如 我们可以创建两个 defineData 节点，然后调用一个 join 节点 将他们连接起来
如果用 参数依赖 就是 s -> d1, s -> d2, d1 -> j, d2 ->j, j->r
其中一共有5个节点
s 为开始节点 start 
d1 为第1个 defineData
d2 为第2个 defineData
j 为join节点
r 为result返回节点

请构建这样的一个测试用例 测试 参数依赖业务处理流，并将测试结果写入到 document/ai-prompt/dde/PARAMETER_RELY_TEST_SUMMARY.md

在测试计划document/ai-prompt/dde/test-plan.md中也添加这个测试内容


# 测试验证

我用opencode 根据 document/ai-prompt/dde/test-plan.md 完成了所有的测试代码的编写，居然没有发现测试不通的问题，
请帮我再次检查一下所有测试用例是否正确编写，测试结果是否真的都符合预期。
请先给出执行计划，并写入到 document/ai-prompt/dde/test-verify-plan.md
