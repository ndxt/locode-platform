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
| TC-506 | 事务回滚 | 流程中途异常 | 调用 rollbackAndRelease | P0 |
| TC-507 | 事务提交 | 流程正常完成 | 调用 commitAndRelease | P0 |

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

| 阶段 | 任务 | 工期 | 负责人 |
|------|------|------|--------|
| 1 | 搭建测试框架和基础设施 | 2天 | - |
| 2 | 实现 P0 优先级用例 (TC-001~004, 101~103, 201~202, 301~302, 401~403, 501~507) | 3天 | - |
| 3 | 实现 P1 优先级用例 | 3天 | - |
| 4 | 实现 P2 优先级用例 | 2天 | - |
| 5 | 性能和压力测试 | 1天 | - |
| 6 | 测试报告和优化 | 1天 | - |

---

## 七、参考资源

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
