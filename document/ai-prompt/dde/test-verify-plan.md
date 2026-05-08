# DDE 测试验证计划

## 目标

验证所有 P0/P1/P2/P3 阶段测试用例是否正确编写，测试结果是否真正符合预期（而非"假通过"）。

## 验证方法论

测试"通过"不等于"正确"。常见的假通过场景：
1. **断言过弱** — 只检查 `assertNotNull` 而未验证具体值
2. **测试未触发目标逻辑** — JSON 流程配置错误导致走了不同分支
3. **Mock 过度** — Mock 掉了被测逻辑本身
4. **预期值写错** — 把实际错误结果当作预期值
5. **测试间依赖** — 单独运行失败，一起运行通过

---

## 第一阶段：运行全量测试并收集结果

### Step 1.1 — 编译并运行所有测试
```bash
cd locode-platform-core
mvn clean test -Dtest="BizOptFlow*Test" -Dsurefire.useFile=false 2>&1 | tee /tmp/test-all-output.txt
```

### Step 1.2 — 单独运行每个测试类（排除测试间依赖）
```bash
mvn test -Dtest="BizOptFlowBasicTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowBranchTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowLoopTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowReturnTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowExceptionTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowBranchExtendTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowLoopExtendTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowModuleCallTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowReturnExtendTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowExceptionExtendTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowDataFlowTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowDebugTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowNestedLoopTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowEdgeCaseTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowParameterRelyTest" -Dsurefire.useFile=false
mvn test -Dtest="BizOptFlowPerformanceTest" -Dsurefire.useFile=false
```

---

## 第二阶段：逐类审查测试质量

对每个测试类，检查以下维度：

### 2.1 断言充分性检查

| 检查项 | 说明 |
|--------|------|
| 是否验证了 resultType | 不能只检查 notNull，必须验证具体返回类型 |
| 是否验证了 resultData 内容 | 对于有数据返回的场景，必须验证数据结构和值 |
| 是否验证了 hasErrors() | 正常流程应为 false，异常流程应为 true |
| 是否验证了副作用 | 如循环次数、分支走向、数据覆盖等 |
| 负面断言 | 异常场景是否用 assertThrows 或检查错误信息 |

### 2.2 JSON 流程正确性检查

| 检查项 | 说明 |
|--------|------|
| 节点类型是否正确 | type 字段是否匹配引擎支持的类型 |
| 边的连接是否完整 | 是否有孤立节点、是否有 start 和 results |
| edgeType 是否正确 | T=时序依赖, P=参数依赖 |
| callParams 格式 | targetData 不带 ${}，data 用 __type__: "template" 包装 |
| 分支节点是否有 else | 除 TC-104 外，所有分支必须有 else |
| 循环节点参数 | forEach 需要 loopObject，range 需要 rangeBegin/End/Step |

### 2.3 测试与计划一致性检查

| 检查项 | 说明 |
|--------|------|
| 测试方法是否覆盖计划中的所有用例 | 对照 test-plan.md 逐条检查 |
| 测试逻辑是否匹配计划描述的预期行为 | 如 TC-104 应该抛异常而非正常返回 |
| 是否有多余的测试（不在计划中） | 确认额外测试的合理性 |

---

## 第三阶段：重点审查高风险测试

### 3.1 P1 循环扩展 (TC-203~209)

重点验证：
- TC-203: range 负步长 — 验证循环次数是否正确（begin=10, end=0, step=-2 应循环 5 次）
- TC-206: break — 验证循环确实提前终止，后续节点正常执行
- TC-207: continue — 验证跳过当前迭代但继续循环
- TC-208: maxLoopTimes — 验证超限时的异常处理
- TC-209: 空集合 — 验证循环体未执行但后续节点正常

### 3.2 P1 模块调用 (TC-301~306)

重点验证：
- TC-301: 是否真正调用了子模块逻辑（而非 Mock 掉了整个调用）
- TC-304: 模块不存在时是否正确抛出异常
- TC-305/306: 是否正确检查模块状态

### 3.3 P1 数据流转 (TC-701~704)

重点验证：
- TC-701: 栈数据隔离 — 模块调用前后栈数据是否真正恢复
- TC-704: 数据覆盖 — 同 ID 节点第二次执行是否覆盖第一次结果

### 3.4 P2 边界条件 (TC-801~803)

重点验证：
- TC-801: 空流程 — 引擎如何处理（异常 or 空结果）
- TC-802: 循环引用 — 是否有死循环保护
- TC-803: 孤立节点 — 是否被忽略

### 3.5 P2 调试模式 (TC-601~605)

重点验证：
- TC-601/602: 断点是否真正中断执行并返回调试数据
- TC-603: 调试数据结构是否包含 stepNo、currentNodeData

---

## 第四阶段：源码对照验证

对关键测试，阅读引擎源码确认测试逻辑与实现一致：

### 4.1 需要对照的源码文件
- `BizOptFlowImpl.java` — runStep() 中的分支/循环/模块调用逻辑
- `BizModel.java` — 数据存储和栈管理
- `DataOptContext.java` — 上下文数据传递
- `CycleOperation.java` — 循环实现（forEach/range/tree）
- `JumpCycleOperation.java` — break/continue 实现
- `BranchOperation.java` — 分支条件求值

### 4.2 关键验证点
1. **循环变量访问方式** — `${cycleNodeId}` 是否正确获取当前迭代值
2. **break/continue 实现机制** — 是通过异常还是返回值控制
3. **模块调用的栈隔离** — pushStack/popStack 是否正确配对
4. **调试模式的中断机制** — 断点命中后如何返回

---

## 第五阶段：修复与报告

### 5.1 问题分类
- **Critical**: 测试逻辑错误（断言了错误的预期值）
- **Major**: 断言不充分（通过但未验证关键行为）
- **Minor**: 代码风格或命名问题

### 5.2 输出物
- 每个测试类的验证结果表格
- 发现的问题列表及修复方案
- 最终验证通过的测试统计

---

## 执行顺序

```
Step 1: 全量运行测试，确认编译和基本通过情况
Step 2: 逐类审查 P0 测试（已验证过，快速过）
Step 3: 逐类审查 P1 测试（重点）
Step 4: 逐类审查 P2 测试（重点）
Step 5: 审查 P3 性能测试
Step 6: 源码对照验证高风险测试
Step 7: 修复发现的问题
Step 8: 重新运行全量测试确认
```

## 预计耗时

| 阶段 | 预计时间 |
|------|---------|
| 第一阶段：运行测试 | 5 分钟 |
| 第二阶段：逐类审查 | 30 分钟 |
| 第三阶段：重点审查 | 20 分钟 |
| 第四阶段：源码对照 | 15 分钟 |
| 第五阶段：修复与报告 | 视问题数量 |
| **总计** | **约 1-2 小时** |
