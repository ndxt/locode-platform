# TC-002 测试失败分析

## 问题描述

**测试用例：** TC-002 - 单个操作节点
**失败原因：** 返回数据类型验证失败
**错误信息：** `返回数据应该是列表 ==> expected: <true> but was: <false>`

## 期望 vs 实际

### 期望的返回结果

```java
// 测试代码期望
assertTrue(result.getResultData() instanceof java.util.List, "返回数据应该是列表");
```

**期望：**
- 返回数据类型：`java.util.List`
- 返回数据内容：`[{id:1, name:"Alice"}, {id:2, name:"Bob"}]`

### 实际的返回结果

```
返回类型: 0 (RETURN_OPT_DATA)
返回数据类型: java.util.HashMap
返回数据: {"data1":[{"id":1,"name":"Alice"},{"id":2,"name":"Bob"}]}
是否为 List: false
```

**实际：**
- 返回数据类型：`java.util.HashMap`
- 返回数据内容：`{"data1": [...]}`（包含节点 ID 作为 key）

## 根本原因分析

### 1. 返回结果的结构

当 `resultType=model` 时，BizOptFlowImpl 返回的是 **整个 bizData 对象**，而不是单个节点的数据。

```java
// BizOptFlowImpl.returnResult() 第 289 行
bizModel.getOptResult().setResultObject(bizModel.getBizData());
bizModel.getOptResult().setResultType(DataOptResult.RETURN_OPT_DATA);
```

### 2. bizData 的结构

bizData 是一个 Map，其中：
- **Key：** 节点 ID（如 "data1"）
- **Value：** 该节点的执行结果

```
{
  "data1": [{"id":1, "name":"Alice"}, {"id":2, "name":"Bob"}]
}
```

### 3. 为什么返回 HashMap 而不是 List

- defineData 节点创建的数据是 List：`[{...}, {...}]`
- 但这个 List 被存储在 bizData 中，key 为 "data1"
- 最终返回的是整个 bizData（HashMap），而不是 List

## 流程图解

```
JSON 定义
  ↓
start 节点
  ↓
defineData 节点 (id="data1")
  ├─ 创建数据：[{id:1, name:"Alice"}, {id:2, name:"Bob"}]
  └─ 存储到 bizData["data1"]
  ↓
results 节点 (resultType="model")
  ├─ 读取 bizData
  └─ 返回整个 bizData（HashMap）
  ↓
返回结果：{"data1": [...]}
```

## 解决方案

### 方案 1：修改测试验证（推荐）

**原因：** 这是正确的行为，测试验证不对

```java
// 修改前
assertTrue(result.getResultData() instanceof java.util.List, "返回数据应该是列表");

// 修改后
assertTrue(result.getResultData() instanceof java.util.Map, "返回数据应该是 Map");

// 进一步验证
java.util.Map<?, ?> resultMap = (java.util.Map<?, ?>) result.getResultData();
assertTrue(resultMap.containsKey("data1"), "应该包含 data1 节点");
java.util.List<?> data1 = (java.util.List<?>) resultMap.get("data1");
assertTrue(data1 instanceof java.util.List, "data1 应该是列表");
assertEquals(2, data1.size(), "data1 应该有 2 个元素");
```

### 方案 2：修改 JSON 使用 resultType=data

**原因：** 如果只想返回单个节点的数据

```json
{
  "callParams": {
    "resultType": "data",
    "returnData": "${data1}"
  }
}
```

这样会返回 `RETURN_DATA_AS_RAW` 类型，数据是 List。

### 方案 3：修改 JSON 使用 resultType=raw

**原因：** 如果想返回原始数据

```json
{
  "callParams": {
    "resultType": "raw",
    "returnData": "${data1}"
  }
}
```

## 建议

**采用方案 1**（修改测试验证），因为：

1. ✅ `resultType=model` 返回整个 bizData 是正确的设计
2. ✅ 这样可以看到所有节点的执行结果
3. ✅ 符合业务流程引擎的预期行为
4. ✅ 测试应该验证实际行为，而不是改变实现

## 修复代码

```java
@Test
public void testTC002_SingleDefineDataNode() throws Exception {
    // 准备
    OptApiInfo apiInfo = loadFlowFromJson("tc002_single_definedata.json");
    DataOptContext context = createContext();

    // 执行
    DataOptResult result = bizOptFlow.run(apiInfo, context);

    // 验证
    assertNotNull(result);
    assertFalse(result.hasErrors(), "流程不应该有错误");
    assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType(), "返回类型应该是数据集");
    assertNotNull(result.getResultData(), "返回数据不应该为空");
    
    // 修改：验证返回的是 Map（包含所有节点的结果）
    assertTrue(result.getResultData() instanceof java.util.Map, "返回数据应该是 Map");
    
    // 进一步验证：检查 data1 节点的数据
    java.util.Map<?, ?> resultMap = (java.util.Map<?, ?>) result.getResultData();
    assertTrue(resultMap.containsKey("data1"), "应该包含 data1 节点");
    java.util.List<?> data1 = (java.util.List<?>) resultMap.get("data1");
    assertTrue(data1 instanceof java.util.List, "data1 应该是列表");
    assertEquals(2, data1.size(), "data1 应该有 2 个元素");
}
```

## 总结

| 项目 | 期望 | 实际 | 原因 |
|------|------|------|------|
| 返回类型 | RETURN_OPT_DATA | RETURN_OPT_DATA | ✅ 正确 |
| 数据类型 | List | HashMap | ❌ 测试验证错误 |
| 数据结构 | `[...]` | `{"data1": [...]}` | ✅ 正确（包含节点 ID） |
| 数据内容 | 数组 | 数组（在 Map 中） | ✅ 正确 |

**结论：** 实现是正确的，测试验证需要调整以符合实际行为。
