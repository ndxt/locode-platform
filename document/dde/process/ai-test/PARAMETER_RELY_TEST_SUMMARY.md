# 参数依赖（P边）流转测试完成总结

> 阶段状态：✅ 已完成  
> 完成日期：2026-05-07  
> 测试通过率：3/3（100%）  
> 全量回归：62/62（100%）

---

## 一、总体成果

| 维度 | 数量 |
|------|------|
| 新增测试类 | 1 个 |
| 测试方法总数 | 3 个 |
| 新增 JSON 流程文件 | 1 个 |
| 全部测试通过 | ✅ 3/3 |
| P0+P1+P2+P3+参数依赖回归 | ✅ 62/62 |

---

## 二、背景

在 `optNodeSpecification.json` 第 26 行定义了边的依赖类型：

```
"edgeType": "P/T 依赖类型； P parameter参数依赖， T time时序依赖， 默认为T"
```

之前的测试全部使用 **T 时序依赖**（前序节点执行完 → 后续节点执行，线性串行）。
本次测试聚焦 **P 参数依赖**：一个节点可以依赖多个前置节点，只有所有前置节点完成后才执行。

---

## 三、测试用例清单

### 3.1 TC-706a: 双参数依赖 + Join

| 项目 | 内容 |
|------|------|
| 用例ID | TC-706 |
| 测试方法 | `testTC706_ParameterRelyJoin` |
| JSON 流程文件 | `tc706_parameter_rely.json` |
| 流程结构 | `start →[P]→ d1, start →[P]→ d2, d1 →[P]→ join1, d2 →[P]→ join1, join1 →[T]→ results` |

**节点说明**：
- `start`：开始节点
- `d1`：定义左表 `[{"id":1,"name":"Alice","dept":"HR"}, {"id":2,"name":"Bob","dept":"IT"}, {"id":3,"name":"Charlie","dept":"IT"}]`
- `d2`：定义右表 `[{"dept":"HR","salary":8000}, {"dept":"IT","salary":12000}, {"dept":"FIN","salary":9000}]`
- `join1`：join 节点，inner join，连接键 `dept`
- `results`：返回所有数据集（model）

**验证要点**：
- ✅ `d1` 和 `d2` 的 `indegree=1`（仅依赖 start），并行入栈执行
- ✅ `join1` 的 `indegree=2`（依赖 d1 和 d2），等待两者都完成后才执行
- ✅ join 结果包含 3 条记录（HR×1 + IT×2）
- ✅ join 结果同时包含左表字段（name）和右表字段（salary）

### 3.2 TC-706b: 双参数依赖 + 赋值操作

| 项目 | 内容 |
|------|------|
| 测试方法 | `testTC706_ParameterRelyParallelExecution` |
| 流程结构 | `start →[P]→ d1, start →[P]→ d2, d1 →[P]→ assign1, d2 →[P]→ assign1, assign1 →[T]→ results` |

**验证要点**：
- ✅ assign1 等待 d1 和 d2 都完成后执行
- ✅ assign1 可以通过模板语法引用 d2 数据集（`=d2`）
- ✅ d1 和 d2 各自独立存在于 bizData 中

### 3.2 TC-706c: 三路参数依赖 + 二级 Join

| 项目 | 内容 |
|------|------|
| 测试方法 | `testTC706_ThreeWayParameterRely` |
| 流程结构 | `start →[P]→ d1, start →[P]→ d2, start →[P]→ d3, d1→join1, d2→join1, join1→join2, d3→join2, join2→results` |

**节点说明**：
- `d1`: `[{"id":1,"name":"A"}]`
- `d2`: `[{"id":1,"score":85}]`
- `d3`: `[{"id":1,"grade":"B"}]`
- `join1`: d1 inner join d2，连接键 id
- `join2`: join1 inner join d3，连接键 id

**验证要点**：
- ✅ `join1` 的 `indegree=2`（依赖 d1、d2）
- ✅ `join2` 的 `indegree=2`（依赖 join1、d3）
- ✅ 三路 join 结果 1 条记录，包含 name、score、grade 三个来源的字段
- ✅ 多级参数依赖链正确工作：d3 可以与 join1 的结果（包含 d1+d2）进行 join

---

## 四、技术要点

### 4.1 P 边的入度计数

在 `DataOptStep.mapData()` 中（`DataOptStep.java:60-63`），只有 `edgeType="P"` 的边会增加目标节点的 `indegree`：

```java
if("P".equals(linkEdge.getEdgeType())) {
    OptNode nextNode = nodeMap.get(linkEdge.getTargetNodeId());
    nextNode.setIndegree(nextNode.getIndegree() + 1);
}
```

`T` 边不影响 indegree，目标节点 indegree 保持默认值 0。

### 4.2 参数依赖的调度机制

在 `DataOptStep.completeOptNode()` 中（`DataOptStep.java:150-176`），当节点完成后遍历所有出边：

- **indegree ≤ 1**（含默认 0）：直接推入执行栈
- **indegree > 1**（多参数依赖）：使用 `preparingNode` 计数器
  - 首次到达：记录剩余依赖数 = `indegree - 1`
  - 后续到达：递减计数，减至 0 时推入执行栈

### 4.3 执行顺序保证

对于 `start →[P]→ d1, start →[P]→ d2`：
1. start 完成 → d1（indegree=1）和 d2（indegree=1）都推入栈
2. 栈是 LIFO 结构，d2 先入栈后出栈，d1 后入栈先出栈
3. 实际执行顺序：d1 → d2（取决于入栈顺序，但两者并行性不影响正确性）
4. 两者都完成后，join1（indegree=2）才被推入栈

### 4.4 P 边与 T 边可以混合使用

同一个节点可以同时有 P 边和 T 边的入边。`T` 边不增加 indegree，只有 `P` 边增加。但 `completeOptNode` 遍历所有出边时不区分 edgeType——只要目标节点入度满足就推入。

---

## 五、文件清单

### 5.1 新增文件

| 文件 | 说明 |
|------|------|
| `BizOptFlowParameterRelyTest.java` | 参数依赖测试类（3 个方法） |
| `tc706_parameter_rely.json` | 双 defineData + join 参数依赖流程 |

### 5.2 修改文件

| 文件 | 修改内容 |
|------|---------|
| `test-plan.md` | 在 2.8 数据流转测试表中添加 TC-706 用例行 |

---

## 六、回归验证

```
P0: 15/15 通过 ✅
P1: 21/21 通过 ✅
P2: 10/10 通过 ✅
P3:  7/ 7 通过 ✅
参数依赖: 3/3 通过 ✅  (新增)
调试工具类: 6/6 通过 ✅
总计: 62/62 通过 ✅
```

---

## 七、累计测试覆盖总览

| 阶段 | 测试类 | 测试方法 | JSON 流程文件 | 通过率 |
|------|--------|---------|-------------|--------|
| P0 | 7 | 15 | 13 | 100% |
| P1 | 6 | 21 | 20 | 100% |
| P2 | 3 | 10 | 3 | 100% |
| P3 | 1 | 7 | 0 | 100% |
| 参数依赖 | 1 | 3 | 1 | 100% |
| 调试工具 | 5 | 6 | 0 | 100% |
| **累计** | **23** | **62** | **37** | **100%** |
