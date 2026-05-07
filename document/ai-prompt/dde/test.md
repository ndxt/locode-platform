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
