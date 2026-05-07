# BizOptFlowImpl.run() 方法测试用例生成计划

## 一、方法分析

### 1.1 核心职责
`BizOptFlowImpl.run()` 是业务流程引擎的核心执行方法，负责：
- 加载业务流定义（JSON 结构）
- 按照节点依赖关系执行流程
- 处理各类节点类型（控制节点、操作节点）
- 管理数据流转和上下文
- 事务管理（提交/回滚）

### 1.2 关键流程
```
run() 
  ├─ runInner()
  │   ├─ 初始化 BizModel 和 DataOptContext
  │   ├─ runModule()
  │   │   └─ runStep() 循环执行
  │   │       ├─ 返回节点 (results)
  │   │       ├─ 分支节点 (branch)
  │   │       ├─ 循环节点 (cycle)
  │   │       ├─ 模块调用 (callModule)
  │   │       └─ 普通操作节点
  │   └─ 返回 DataOptResult
  ├─ 事务提交 (commitAndRelease)
  └─ 异常处理 (rollbackAndRelease)
```

### 1.3 支持的节点类型
**控制节点：**
- `start` - 开始节点
- `results` - 返回结果节点
- `branch` - 分支节点
- `cycle` - 循环节点（forEach/range/traverseTree）
- `jumpCycle` - 循环跳出（break/continue）
- `finishCycle` - 循环结束
- `callModule` - 模块调用

**操作节点：** 70+ 种（query、update、http、script、map、filter 等）

### 1.4 关键特性
- 支持参数依赖 (P) 和时序依赖 (T)
- 支持条件表达式和分支判断
- 支持嵌套循环和树形遍历
- 支持调试模式（断点、步进）
- 支持异常处理和错误恢复
- 支持多种返回结果类型

---

## 二、测试用例分类

### 2.1 基础流程测试 (Basic Flow)
| 用例ID | 测试场景 | 输入 | 预期输出 | 优先级 |
|--------|--------|------|--------|--------|
| TC-001 | 最小化流程 | start → results | 成功返回空结果 | P0 |
| TC-002 | 单个操作节点 | start → query → results | 返回查询结果 | P0 |
| TC-003 | 多个顺序节点 | start → query → map → results | 依次执行，返回最终结果 | P0 |
| TC-004 | 参数依赖传递 | query(P) → map(使用query结果) | 参数正确传递 | P0 |

### 2.2 分支控制测试 (Branch Control)
| 用例ID | 测试场景 | 输入 | 预期输出 | 优先级 |
|--------|--------|------|--------|--------|
| TC-101 | 单条件分支 | branch(expr=true) → nodeA | 执行 nodeA | P0 |
| TC-102 | 多条件分支 | branch(expr1=false, expr2=true) → nodeB | 执行 nodeB | P0 |
| TC-103 | else 分支 | branch(所有expr=false) → else分支 | 执行 else 分支 | P0 |
| TC-104 | 分支无匹配 | branch(所有expr=false, 无else) | 抛出异常 | P1 |
| TC-105 | 分支表达式求值 | branch(expr="${__last_return.code}==0") | 正确求值 | P1 |

### 2.3 循环控制测试 (Loop Control)
| 用例ID | 测试场景 | 输入 | 预期输出 | 优先级 |
|--------|--------|------|--------|--------|
| TC-201 | forEach 循环 | cycle(forEach, list=[1,2,3]) | 循环3次 | P0 |
| TC-202 | range 循环 | cycle(range, begin=0, end=5, step=1) | 循环5次 | P0 |
| TC-203 | range 负步长 | cycle(range, begin=10, end=0, step=-2) | 循环6次 | P1 |
| TC-204 | 树形遍历(深度优先) | cycle(traverseTree, depthFirst) | 按深度优先遍历 | P1 |
| TC-205 | 树形遍历(广度优先) | cycle(traverseTree, breadthFirst) | 按广度优先遍历 | P1 |
| TC-206 | break 跳出循环 | cycle → ... → jumpCycle(break) | 立即退出循环 | P1 |
| TC-207 | continue 继续循环 | cycle → ... → jumpCycle(continue) | 跳过当前，继续下一次 | P1 |
| TC-208 | 循环次数限制 | cycle(maxLoopTimes=10, 实际100次) | 抛出异常 | P1 |
| TC-209 | 空集合循环 | cycle(forEach, list=[]) | 不执行循环体 | P1 |
| TC-210 | 嵌套循环 | cycle1 → cycle2 → ... | 正确处理嵌套 | P2 |

### 2.4 模块调用测试 (Module Call)
| 用例ID | 测试场景 | 输入 | 预期输出 | 优先级 |
|--------|--------|------|--------|--------|
| TC-301 | 调用子模块 | callModule(apiId=xxx) | 返回子模块结果 | P0 |
| TC-302 | 传递参数给子模块 | callModule(requestParams={...}) | 参数正确传递 | P0 |
| TC-303 | 子模块返回错误 | callModule(子模块返回error) | 处理错误响应 | P1 |
| TC-304 | 调用不存在的模块 | callModule(apiId=invalid) | 抛出异常 | P1 |
| TC-305 | 调用已删除的模块 | callModule(apiId=deleted) | 抛出异常 | P1 |
| TC-306 | 调用定时任务模块 | callModule(taskType=timer) | 抛出异常 | P1 |
| TC-307 | 模块上下文隔离 | 两个callModule | 各自独立的栈数据 | P2 |

### 2.5 返回结果测试 (Return Result)
| 用例ID | 测试场景 | 输入 | 预期输出 | 优先级 |
|--------|--------|------|--------|--------|
| TC-401 | 返回全部数据集 | results(resultType=model) | 返回所有 bizData | P0 |
| TC-402 | 返回状态 | results(resultType=state) | 返回 {code:0, msg:success} | P0 |
| TC-403 | 返回指定数据集 | results(resultType=data, returnData=nodeId) | 返回指定节点数据 | P0 |
| TC-404 | 返回原始数据 | results(resultType=raw) | 返回未处理的原始数据 | P1 |
| TC-405 | 返回文件 | results(resultType=file) | 返回文件对象 | P1 |
| TC-406 | 返回错误信息 | results(resultType=error) | 返回错误响应 | P1 |
| TC-407 | 返回调试信息 | results(resultType=dump) | 返回内部数据结构 | P2 |
| TC-408 | 返回数据不存在 | results(returnData=invalid) | 抛出异常 | P1 |

### 2.6 异常处理测试 (Exception Handling)
| 用例ID | 测试场景 | 输入 | 预期输出 | 优先级 |
|--------|--------|------|--------|--------|
| TC-501 | 节点执行异常 | 节点抛出异常 | 记录日志，根据 exceptionAsError 处理 | P0 |
| TC-502 | 异常作为错误 | exceptionAsError=true | 捕获异常，设置错误状态 | P0 |
| TC-503 | 异常传播 | exceptionAsError=false | 异常向上传播 | P0 |
| TC-504 | exitWhenError=true | 任何节点出错 | 立即停止，回滚事务 | P1 |
| TC-505 | exitWhenError=false | 节点出错 | 继续执行后续节点 | P1 |
| TC-506 | 事务回滚 | 流程中途异常 | 调用 rollbackAndRelease | P1 |

### 2.7 调试模式测试 (Debug Mode)
| 用例ID | 测试场景 | 输入 | 预期输出 | 优先级 |
|--------|--------|------|--------|--------|
| TC-601 | 按节点ID断点 | runType=debug, debugId=nodeId | 在指定节点返回调试数据 | P2 |
| TC-602 | 按步数断点 | runType=debug, breakStepNo=5 | 在第5步返回调试数据 | P2 |
| TC-603 | 调试数据结构 | 断点返回 | 包含 stepNo、currentNodeData、dump | P2 |
| TC-604 | 日志级别 debug | logLevel=debug | 记录详细日志 | P2 |
| TC-605 | 日志级别 info | logLevel=info | 记录基本日志 | P2 |

### 2.8 数据流转测试 (Data Flow)
| 用例ID | 测试场景 | 输入 | 预期输出 | 优先级 |
|--------|--------|------|--------|--------|
| TC-701 | 栈数据隔离 | 模块调用前后 | 栈数据正确恢复 | P1 |
| TC-702 | 会话数据传递 | 多个节点 | 会话数据正确传递 | P1 |
| TC-703 | 请求参数传递 | 多个节点 | 请求参数正确传递 | P1 |
| TC-704 | 数据集覆盖 | 同ID节点执行两次 | 后执行覆盖前执行 | P1 |
| TC-706 | 参数依赖(P边)流转 | start→d1(P), start→d2(P), d1→join(P), d2→join(P), join→results(T) | join 节点等待所有参数依赖完成后执行，结果包含左右表字段 | P1 |

### 2.9 边界条件测试 (Edge Cases)
| 用例ID | 测试场景 | 输入 | 预期输出 | 优先级 |
|--------|--------|------|--------|--------|
| TC-801 | 空流程 | nodes=[], edges=[] | 异常或空结果 | P2 |
| TC-802 | 循环引用 | 节点A→B→A | 检测并处理 | P2 |
| TC-803 | 孤立节点 | 节点无入边无出边 | 不执行或异常 | P2 |
| TC-804 | 大数据集循环 | 100万条记录循环 | 性能和内存测试 | P3 |
| TC-805 | 深层嵌套 | 10层嵌套循环 | 栈溢出检测 | P3 |

### 2.10 集成测试 (Integration)
| 用例ID | 测试场景 | 输入 | 预期输出 | 优先级 |
|--------|--------|------|--------|--------|
| TC-901 | 完整业务流 | optFlowExample.json | 按示例流程执行 | P0 |
| TC-902 | 多数据库操作 | query + update + commit | 事务一致性 | P1 |
| TC-903 | 外部服务调用 | http 节点 + 其他操作 | 正确集成 | P1 |
| TC-904 | 文件处理流程 | fileLoad → process → fileSave | 文件正确处理 | P1 |

---

## 三、测试数据准备

### 3.1 基础测试数据
```json
{
  "minimalFlow": {
    "nodes": [
      {"id": "start", "type": "start"},
      {"id": "results", "type": "results", "callParams": {"resultType": "state"}}
    ],
    "edges": [
      {"sourceNodeId": "start", "targetNodeId": "results", "edgeType": "T"}
    ]
  },
  
  "queryFlow": {
    "nodes": [
      {"id": "start", "type": "start"},
      {"id": "query1", "type": "query", "callParams": {"databaseId": "...", "tableId": "..."}},
      {"id": "results", "type": "results", "callParams": {"resultType": "model"}}
    ],
    "edges": [...]
  }
}
```

### 3.2 Mock 数据
- Mock 数据库查询结果
- Mock HTTP 服务响应
- Mock 文件系统操作
- Mock Redis 操作

### 3.3 测试数据库
- 创建测试表和测试数据
- 或使用 H2 内存数据库

---

## 四、测试实现策略

### 4.1 测试框架
- **单元测试**：JUnit 5 + Mockito
- **集成测试**：Spring Boot Test + TestContainers
- **性能测试**：JMH

### 4.2 Mock 策略
```java
// Mock BizOperation 接口
@Mock
private BizOperation mockOperation;

// Mock DAO 接口
@Mock
private OptApiInfoDao optApiInfoDao;

// Mock 文件服务
@Mock
private FileInfoOpt fileInfoOpt;
```

### 4.3 测试结构
```
src/test/java/net/locode/platform/dde/engine/impl/
├── BizOptFlowImplBasicTest.java          // TC-001 ~ TC-004
├── BizOptFlowImplBranchTest.java         // TC-101 ~ TC-105
├── BizOptFlowImplLoopTest.java           // TC-201 ~ TC-210
├── BizOptFlowImplModuleCallTest.java     // TC-301 ~ TC-307
├── BizOptFlowImplReturnTest.java         // TC-401 ~ TC-408
├── BizOptFlowImplExceptionTest.java      // TC-501 ~ TC-507
├── BizOptFlowImplDebugTest.java          // TC-601 ~ TC-605
├── BizOptFlowImplDataFlowTest.java       // TC-701 ~ TC-704
├── BizOptFlowImplEdgeCaseTest.java       // TC-801 ~ TC-805
└── BizOptFlowImplIntegrationTest.java    // TC-901 ~ TC-904
```

### 4.4 关键测试方法模板
```java
@Test
public void testBasicFlow() {
    // 1. 准备测试数据
    IOptApiInfo optApiInfo = createTestFlow(...);
    DataOptContext context = new DataOptContext(Locale.CHINA);
    
    // 2. 执行
    DataOptResult result = bizOptFlow.run(optApiInfo, context);
    
    // 3. 验证
    assertNotNull(result);
    assertEquals(DataOptResult.RETURN_CODE_AND_MESSAGE, result.getResultType());
    assertFalse(result.hasErrors());
}
```

---

## 五、验证点清单

### 5.1 功能验证
- [ ] 节点按正确顺序执行
- [ ] 参数正确传递
- [ ] 分支条件正确判断
- [ ] 循环正确迭代
- [ ] 返回结果格式正确
- [ ] 异常正确处理

### 5.2 性能验证
- [ ] 单个节点执行时间 < 100ms
- [ ] 1000个节点流程 < 5s
- [ ] 内存占用 < 500MB

### 5.3 事务验证
- [ ] 成功时提交
- [ ] 失败时回滚
- [ ] 连接正确释放

### 5.4 日志验证
- [ ] 关键步骤有日志
- [ ] 错误信息完整
- [ ] 调试信息详细

---

## 六、执行计划

### 6.1 P0 阶段 - 已完成 ✅

| 阶段 | 任务 | 状态 | 完成时间 |
|------|------|------|--------|
| P0 | 搭建测试框架和基础设施 | ✅ 完成 | 2026-05-07 |
| P0 | 实现基础用例 (TC-001~004, 101~103, 201~202, 401~403, 501~507) | ✅ 完成 | 2026-05-07 |
| P0 | 修复 TC-202 Range 循环问题 | ✅ 完成 | 2026-05-07 |

**P0 成果**:
- ✅ 14/14 测试用例通过 (100% 成功率)
- ✅ 8 个测试类
- ✅ 14 个 JSON 流程文件
- ✅ 完整的技术规范文档

### 6.2 P1 阶段 - 计划中 📋

| 用例范围 | 测试数量 | 优先级 | 预计工期 |
|---------|---------|--------|---------|
| 分支控制扩展 (TC-104~105) | 2 | P1 | 1天 |
| 循环控制扩展 (TC-203~209) | 7 | P1 | 2天 |
| 模块调用 (TC-301~306) | 6 | P1 | 2天 |
| 返回结果扩展 (TC-404~408) | 5 | P1 | 1天 |
| 异常处理扩展 (TC-504~505) | 2 | P1 | 1天 |
| 数据流转 (TC-701~704) | 4 | P1 | 1天 |
| **P1 小计** | **27** | - | **8天** |

### 6.3 P2 阶段 - 计划中 📋

| 用例范围 | 测试数量 | 优先级 | 预计工期 |
|---------|---------|--------|---------|
| 嵌套循环 (TC-210) | 1 | P2 | 1天 |
| 模块上下文隔离 (TC-307) | 1 | P2 | 1天 |
| 返回调试信息 (TC-407) | 1 | P2 | 0.5天 |
| 调试模式 (TC-601~605) | 5 | P2 | 2天 |
| 边界条件 (TC-801~803) | 3 | P2 | 1.5天 |
| 集成测试 (TC-901~904) | 4 | P2 | 2天 |
| **P2 小计** | **15** | - | **8天** |

### 6.4 P3 阶段 - 性能测试 📋

| 用例范围 | 测试数量 | 优先级 | 预计工期 |
|---------|---------|--------|---------|
| 大数据集循环 (TC-804) | 1 | P3 | 1天 |
| 深层嵌套 (TC-805) | 1 | P3 | 1天 |
| 性能基准测试 | 5+ | P3 | 2天 |
| 压力测试 | 5+ | P3 | 2天 |
| **P3 小计** | **12+** | - | **6天** |

### 6.5 总体时间表

| 阶段 | 开始日期 | 结束日期 | 工期 | 状态 |
|------|---------|---------|------|------|
| P0 | 2026-04-30 | 2026-05-07 | 7天 | ✅ 完成 |
| P1 | 2026-05-08 | 2026-05-16 | 8天 | 📋 计划中 |
| P2 | 2026-05-17 | 2026-05-25 | 8天 | 📋 计划中 |
| P3 | 2026-05-26 | 2026-06-01 | 6天 | 📋 计划中 |
| **总计** | - | - | **29天** | - |

---

---

## 七、P1 阶段详细计划

### 7.1 分支控制扩展 (TC-104~105)

#### TC-104: 分支无匹配异常
**目标**: 验证分支节点在所有条件都不满足且无 else 分支时的异常处理

**测试流程**:
```json
{
  "nodes": [
    {"id": "start", "type": "start"},
    {"id": "data1", "type": "defineData", "callParams": {"jsonValue": "{\"value\":5}"}},
    {"id": "branch1", "type": "branch"},
    {"id": "assign1", "type": "assignment", "callParams": {"targetData": "data1", "data": {"__type__": "template", "value": {"result":"branch1"}}}},
    {"id": "results", "type": "results", "callParams": {"resultType": "model"}}
  ],
  "edges": [
    {"sourceNodeId": "start", "targetNodeId": "data1", "edgeType": "T"},
    {"sourceNodeId": "data1", "targetNodeId": "branch1", "edgeType": "T"},
    {"sourceNodeId": "branch1", "targetNodeId": "assign1", "stepOrder": "1", "edgeType": "T", "expression": "data1.value > 10"},
    {"sourceNodeId": "branch1", "targetNodeId": "assign1", "stepOrder": "2", "edgeType": "T", "expression": "data1.value < 0"}
  ]
}
```

**预期结果**: 抛出 "no_follow_up_node" 异常

**验证点**:
- ✓ 异常类型正确
- ✓ 异常消息包含分支节点 ID
- ✓ 流程中断，不继续执行

#### TC-105: 分支表达式求值
**目标**: 验证分支条件表达式的正确求值

**测试场景**:
1. 使用上一个节点的返回值: `${__last_return.code}==0`
2. 使用循环变量: `${cycle1} > 5`
3. 使用复杂表达式: `${data1.score >= 60 && data1.score < 90}`
4. 使用函数调用: `${length(data1.items) > 0}`

**验证点**:
- ✓ 表达式正确求值
- ✓ 执行正确的分支
- ✓ 支持多种数据类型

### 7.2 循环控制扩展 (TC-203~209)

#### TC-203: Range 负步长
**目标**: 验证 range 循环支持负步长

**测试流程**:
```json
{
  "callParams": {
    "cycleType": "range",
    "rangeBegin": "10",
    "rangeEnd": "0",
    "rangeStep": "-2"
  }
}
```

**预期结果**: 循环 6 次 (10, 8, 6, 4, 2, 0)

#### TC-204~205: 树形遍历
**目标**: 验证树形遍历的深度优先和广度优先两种方式

**测试数据**:
```json
{
  "data": [
    {
      "id": 1,
      "name": "root",
      "children": [
        {"id": 2, "name": "child1", "children": [{"id": 4, "name": "grandchild1"}]},
        {"id": 3, "name": "child2"}
      ]
    }
  ]
}
```

**验证点**:
- ✓ 深度优先: 1 → 2 → 4 → 3
- ✓ 广度优先: 1 → 2 → 3 → 4

#### TC-206~207: Break/Continue
**目标**: 验证循环中的 break 和 continue 语句

**TC-206 Break**:
```json
{
  "nodes": [
    {"id": "cycle1", "type": "cycle", "callParams": {"cycleType": "range", "rangeBegin": "0", "rangeEnd": "10"}},
    {"id": "assign1", "type": "assignment"},
    {"id": "branch1", "type": "branch"},
    {"id": "jumpCycle1", "type": "jumpCycle", "callParams": {"endType": "break"}},
    {"id": "finishCycle1", "type": "finishCycle"}
  ]
}
```

**预期结果**: 当条件满足时立即退出循环

**TC-207 Continue**:
```json
{
  "callParams": {"endType": "continue"}
}
```

**预期结果**: 跳过当前迭代，继续下一次循环

#### TC-208: 循环次数限制
**目标**: 验证 maxLoopTimes 参数的限制

**测试流程**:
```json
{
  "callParams": {
    "cycleType": "range",
    "rangeBegin": "0",
    "rangeEnd": "100",
    "maxLoopTimes": "10"
  }
}
```

**预期结果**: 抛出 "cycle_max_loop_exceeded" 异常

#### TC-209: 空集合循环
**目标**: 验证空集合循环的处理

**测试流程**:
```json
{
  "callParams": {
    "cycleType": "forEach",
    "loopObject": "[]"
  }
}
```

**预期结果**: 不执行循环体，直接进入 finishCycle

### 7.3 模块调用 (TC-301~306)

#### TC-301~302: 基础模块调用
**目标**: 验证模块调用的基本功能

**测试流程**:
```json
{
  "nodes": [
    {"id": "start", "type": "start"},
    {"id": "callModule1", "type": "callModule", "callParams": {"apiId": "sub-module-id"}},
    {"id": "results", "type": "results"}
  ]
}
```

**验证点**:
- ✓ 子模块正确执行
- ✓ 参数正确传递
- ✓ 返回结果正确

#### TC-303: 子模块返回错误
**目标**: 验证子模块返回错误时的处理

**预期结果**: 
- 如果 exceptionAsError=true: 中断流程
- 如果 exceptionAsError=false: 继续执行

#### TC-304~306: 异常情况
**TC-304**: 调用不存在的模块 → 抛出异常
**TC-305**: 调用已删除的模块 → 抛出异常
**TC-306**: 调用定时任务模块 → 抛出异常

### 7.4 返回结果扩展 (TC-404~408)

#### TC-404: 返回原始数据
**目标**: 验证 resultType=raw 的返回

**测试流程**:
```json
{
  "callParams": {
    "resultType": "raw",
    "returnData": "nodeId"
  }
}
```

**预期结果**: 返回指定节点的原始数据

#### TC-405: 返回文件
**目标**: 验证文件返回类型

**预期结果**: 返回文件对象，包含文件路径和元数据

#### TC-406: 返回错误信息
**目标**: 验证错误返回类型

**预期结果**: 返回错误响应，包含错误代码和消息

#### TC-408: 返回数据不存在
**目标**: 验证返回不存在的数据时的异常

**预期结果**: 抛出异常

### 7.5 异常处理扩展 (TC-504~505)

#### TC-504: exitWhenError=true
**目标**: 验证任何节点出错时立即停止

**测试流程**:
```json
{
  "apiInfo": {
    "exitWhenError": true
  },
  "nodes": [
    {"id": "node1", "type": "operation", "exceptionAsError": true},
    {"id": "node2", "type": "operation"}
  ]
}
```

**预期结果**: node1 出错时，node2 不执行，流程中断

#### TC-505: exitWhenError=false
**目标**: 验证节点出错时继续执行

**预期结果**: node1 出错时，node2 继续执行

### 7.6 数据流转 (TC-701~704)

#### TC-701: 栈数据隔离
**目标**: 验证模块调用前后栈数据的隔离和恢复

**测试流程**:
```
主模块: 设置 stackData1
  ├─ 调用子模块: 修改 stackData
  └─ 返回主模块: stackData1 恢复
```

**验证点**:
- ✓ 子模块有独立的栈数据
- ✓ 子模块修改不影响主模块
- ✓ 返回后栈数据正确恢复

#### TC-702~704: 数据传递
**TC-702**: 会话数据传递 - 验证会话数据在多个节点间正确传递
**TC-703**: 请求参数传递 - 验证请求参数在多个节点间正确传递
**TC-704**: 数据集覆盖 - 验证同 ID 节点执行两次时的覆盖行为

---

## 八、P2 阶段详细计划

### 8.1 嵌套循环 (TC-210)

**目标**: 验证嵌套循环的正确执行

**测试流程**:
```json
{
  "nodes": [
    {"id": "cycle1", "type": "cycle", "callParams": {"cycleType": "range", "rangeBegin": "0", "rangeEnd": "3"}},
    {"id": "cycle2", "type": "cycle", "callParams": {"cycleType": "range", "rangeBegin": "0", "rangeEnd": "2"}},
    {"id": "assign1", "type": "assignment"},
    {"id": "finishCycle2", "type": "finishCycle"},
    {"id": "finishCycle1", "type": "finishCycle"}
  ]
}
```

**预期结果**: 外层循环 3 次，内层循环 2 次，共执行 6 次

**验证点**:
- ✓ 循环变量正确隔离
- ✓ 嵌套深度支持 (至少 3 层)
- ✓ 内层 break/continue 不影响外层

### 8.2 模块上下文隔离 (TC-307)

**目标**: 验证多个模块调用的上下文隔离

**测试流程**:
```
主模块:
  ├─ 调用模块A: 修改 contextA
  ├─ 调用模块B: 修改 contextB
  └─ 验证 contextA 和 contextB 独立
```

**验证点**:
- ✓ 各模块有独立的执行上下文
- ✓ 模块间不相互影响
- ✓ 返回后上下文正确恢复

### 8.3 调试模式 (TC-601~605)

#### TC-601: 按节点 ID 断点
**目标**: 在指定节点处中断并返回调试数据

**测试流程**:
```java
DataOptContext context = new DataOptContext(Locale.CHINA);
context.setRunType("debug");
context.setDebugId("nodeId");
```

**预期结果**: 在指定节点返回调试数据

#### TC-602: 按步数断点
**目标**: 在第 N 步处中断

**测试流程**:
```java
context.setBreakStepNo(5);
```

**预期结果**: 在第 5 步返回调试数据

#### TC-603: 调试数据结构
**目标**: 验证调试数据包含的信息

**预期结果**: 包含以下信息:
- stepNo: 当前步数
- currentNodeData: 当前节点数据
- dump: 完整的内部数据结构

#### TC-604~605: 日志级别
**TC-604**: logLevel=debug - 记录详细日志
**TC-605**: logLevel=info - 记录基本日志

### 8.4 边界条件 (TC-801~803)

#### TC-801: 空流程
**目标**: 验证空流程的处理

**测试流程**:
```json
{"nodes": [], "edges": []}
```

**预期结果**: 抛出异常或返回空结果

#### TC-802: 循环引用
**目标**: 验证循环引用的检测

**测试流程**:
```
节点A → 节点B → 节点A
```

**预期结果**: 检测到循环引用，抛出异常

#### TC-803: 孤立节点
**目标**: 验证孤立节点的处理

**测试流程**:
```
节点A → 节点B
节点C (无入边无出边)
```

**预期结果**: 节点 C 不执行，或抛出异常

### 8.5 集成测试 (TC-901~904)

#### TC-901: 完整业务流
**目标**: 验证完整的业务流程

**测试流程**: 使用真实的业务流程定义

**验证点**:
- ✓ 所有节点正确执行
- ✓ 数据正确流转
- ✓ 返回结果正确

#### TC-902: 多数据库操作
**目标**: 验证事务一致性

**测试流程**:
```
query → update → commit
```

**验证点**:
- ✓ 成功时提交
- ✓ 失败时回滚
- ✓ 数据一致性

#### TC-903: 外部服务调用
**目标**: 验证 HTTP 节点集成

**测试流程**:
```
http 节点 → 其他操作 → 返回结果
```

#### TC-904: 文件处理流程
**目标**: 验证文件操作集成

**测试流程**:
```
fileLoad → process → fileSave
```

---

## 九、P3 阶段详细计划 (性能和压力测试)

### 9.1 大数据集循环 (TC-804)

**目标**: 验证大数据集循环的性能

**测试场景**:
- 循环 100 万条记录
- 每条记录执行 5 个操作

**性能指标**:
- 执行时间: < 30 秒
- 内存占用: < 1GB
- CPU 占用: < 80%

**验证点**:
- ✓ 不出现 OOM 异常
- ✓ 性能在可接受范围内
- ✓ 结果正确

### 9.2 深层嵌套 (TC-805)

**目标**: 验证深层嵌套循环的支持

**测试场景**:
- 10 层嵌套循环
- 每层 2 次迭代

**预期结果**: 共执行 2^10 = 1024 次

**验证点**:
- ✓ 不出现栈溢出
- ✓ 结果正确

### 9.3 性能基准测试

**测试场景**:
1. 单个节点执行时间
2. 100 个节点流程执行时间
3. 1000 个节点流程执行时间
4. 内存占用随节点数增长的趋势
5. CPU 占用随并发数增长的趋势

**性能目标**:
- 单个节点: < 10ms
- 100 节点: < 1s
- 1000 节点: < 10s
- 内存: 线性增长，< 2GB

### 9.4 压力测试

**测试场景**:
1. 并发执行 100 个流程
2. 并发执行 1000 个流程
3. 长时间运行 (8 小时)
4. 内存泄漏检测

**验证点**:
- ✓ 无内存泄漏
- ✓ 无死锁
- ✓ 无数据竞争
- ✓ 性能稳定

---

## 十、P1/P2/P3 测试基础设施

### 10.1 测试类结构

```
src/test/java/net/locode/platform/dde/engine/impl/
├── P0 阶段 (已完成)
│   ├── BizOptFlowTestBase.java
│   ├── BizOptFlowBasicTest.java
│   ├── BizOptFlowBranchTest.java
│   ├── BizOptFlowLoopTest.java
│   ├── BizOptFlowReturnTest.java
│   └── BizOptFlowExceptionTest.java
│
├── P1 阶段 (计划中)
│   ├── BizOptFlowBranchExtendTest.java (TC-104~105)
│   ├── BizOptFlowLoopExtendTest.java (TC-203~209)
│   ├── BizOptFlowModuleCallTest.java (TC-301~306)
│   ├── BizOptFlowReturnExtendTest.java (TC-404~408)
│   ├── BizOptFlowExceptionExtendTest.java (TC-504~505)
│   └── BizOptFlowDataFlowTest.java (TC-701~704)
│
├── P2 阶段 (计划中)
│   ├── BizOptFlowNestedLoopTest.java (TC-210)
│   ├── BizOptFlowModuleContextTest.java (TC-307)
│   ├── BizOptFlowDebugTest.java (TC-601~605)
│   ├── BizOptFlowEdgeCaseTest.java (TC-801~803)
│   └── BizOptFlowIntegrationTest.java (TC-901~904)
│
└── P3 阶段 (计划中)
    ├── BizOptFlowPerformanceTest.java (TC-804~805)
    ├── BizOptFlowBenchmarkTest.java (性能基准)
    └── BizOptFlowStressTest.java (压力测试)
```

### 10.2 JSON 流程文件结构

```
src/test/resources/flows/
├── P0 阶段 (已完成)
│   ├── tc001_minimal.json
│   ├── tc002_single_definedata.json
│   ├── tc003_sequential.json
│   ├── tc004_param_dependency.json
│   ├── tc101_branch_true.json
│   ├── tc102_branch_multi.json
│   ├── tc103_branch_else.json
│   ├── tc201_foreach.json
│   ├── tc202_range.json
│   ├── tc401_return_model.json
│   ├── tc402_return_state.json
│   ├── tc403_return_data.json
│   ├── tc501_exception_as_error.json
│   └── tc507_transaction.json
│
├── P1 阶段 (计划中)
│   ├── tc104_branch_no_match.json
│   ├── tc105_branch_expression.json
│   ├── tc203_range_negative_step.json
│   ├── tc204_tree_depth_first.json
│   ├── tc205_tree_breadth_first.json
│   ├── tc206_break.json
│   ├── tc207_continue.json
│   ├── tc208_max_loop_times.json
│   ├── tc209_empty_collection.json
│   ├── tc301_call_module.json
│   ├── tc302_module_params.json
│   ├── tc303_module_error.json
│   ├── tc304_module_not_found.json
│   ├── tc305_module_deleted.json
│   ├── tc306_module_timer.json
│   ├── tc404_return_raw.json
│   ├── tc405_return_file.json
│   ├── tc406_return_error.json
│   ├── tc408_return_not_exist.json
│   ├── tc504_exit_when_error_true.json
│   ├── tc505_exit_when_error_false.json
│   ├── tc701_stack_isolation.json
│   ├── tc702_session_data.json
│   ├── tc703_request_params.json
│   └── tc704_data_override.json
│
├── P2 阶段 (计划中)
│   ├── tc210_nested_loop.json
│   ├── tc307_module_context.json
│   ├── tc601_debug_by_id.json
│   ├── tc602_debug_by_step.json
│   ├── tc801_empty_flow.json
│   ├── tc802_circular_reference.json
│   ├── tc803_isolated_node.json
│   ├── tc901_complete_business.json
│   ├── tc902_multi_db.json
│   ├── tc903_http_integration.json
│   └── tc904_file_process.json
│
└── P3 阶段 (计划中)
    ├── tc804_large_dataset.json
    ├── tc805_deep_nesting.json
    └── performance_*.json (多个性能测试)
```

### 10.3 Mock 和测试工具

**P1 阶段需要的 Mock**:
- Mock 模块调用 (callModule)
- Mock 数据库操作 (query, update)
- Mock HTTP 服务 (http 节点)
- Mock 文件操作 (fileLoad, fileSave)

**P2 阶段需要的工具**:
- 调试工具 (断点、步进)
- 性能分析工具 (JProfiler, YourKit)
- 内存泄漏检测 (JProfiler)

**P3 阶段需要的工具**:
- 性能基准测试 (JMH)
- 压力测试工具 (JMeter, Gatling)
- 监控工具 (Prometheus, Grafana)

---

## 十一、参考资源

- **流程定义示例**：`optFlowExample.json`
- **节点规范**：`optNodeSpecification.json`
- **节点列表**：`optNodeList.json`
- **节点参数**：`nodeCallParams/*.json` (90+ 个文件)
- **源代码**：`BizOptFlowImpl.java` (600+ 行)
- **相关类**：
  - `BizModel` - 业务模型
  - `DataOptContext` - 执行上下文
  - `DataOptResult` - 执行结果
  - `OptNode` - 节点定义
  - `DataOptStep` - 步骤管理
- **P0 完成总结**: `P0_TEST_COMPLETION_SUMMARY.md`
