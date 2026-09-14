# DDE 引擎优化设计：节点重试（retry）+ 错误分支（复用现有机制）

> 范围：**A1 节点级重试**（引擎改动，低风险）+ **A2 错误分支**（复用现有 `branch` + `__last_error`/`__last_return`，**零引擎改动**）。
> 明确**不做**：通用节点 timeout、onError 跳转、边属性系统、`DataOptStep` 拓扑并行重构。
> 状态：A1 实施中，A2 已确认为现有能力（文档说明 + 注释明确）。

---

## 1. 背景

DDE 当前异常处理只有 `isExceptionAsError`（节点级）+ `exitWhenError`（API 级）：节点抛异常时要么吞成错误响应、要么中断整个流程，**没有重试自愈、也没有便捷的错误分流**。

经分析，这两个短板可以分别用最小改动解决：
- **重试**：加一个节点级通用属性 + 包装层（A1）。
- **错误分流**：**DDE 早已具备** `__last_return`（每节点更新的最近响应）和 `__last_error`（最近一次错误）两个内置变量，用现有 `branch` 节点引用即可，无需新增任何机制（A2）。

---

## 2. A1：节点级重试（retry）

### 2.1 节点通用属性（与 `name`/`exceptionAsError`/`logLevel` 同级）

| 属性 | 类型 | 默认 | 说明 |
|------|------|------|------|
| `retryCount` | int | 0 | 失败重试次数（0=不重试） |
| `retryInterval` | long(ms) | 1000 | 首次重试间隔 |
| `retryBackoff` | double | 2.0 | 指数退避系数（间隔 = retryInterval × backoffⁱ ± jitter） |

`OptNode`（`locode-platform-adaptor` `model/OptNode.java`）构造函数从 `nodeJson` 取这 3 个字段（仿 `exceptionAsError`/`logLevel`）。

### 2.2 执行逻辑（包装层，不改任何 Operation）

`BizOptFlowImpl` 新增私有方法，包在 `runOneStepOpt` 第 470 行 `opt.runOpt(...)` 外：

```java
private ResponseData runOptWithRetry(BizOperation opt, BizModel m, OptNode node, DataOptContext ctx) throws Exception {
    int attempts = node.getRetryCount() + 1;
    Exception last = null;
    for (int i = 0; i < attempts; i++) {
        try {
            return opt.runOpt(m, node, ctx);
        } catch (Exception e) {
            last = e;
            if (!isRetryable(e) || i == attempts - 1) break;   // 不可重试 / 最后一次，不再等
            Thread.sleep(calcBackoff(node.getRetryInterval(), node.getRetryBackoff(), i));
        }
    }
    throw last;   // 交回原有 catch（isExceptionAsError / __last_error 记录）
}
```

`runOneStepOpt` 把 `responseData = opt.runOpt(...)` 改为 `responseData = runOptWithRetry(opt, ...)`，其余（日志、错误包装、`setStepResponse`）完全不变 → 对现有逻辑零侵入。

### 2.3 错误分类（`isRetryable`）

只对瞬时错误重试，避免对业务/致命错误无意义重试：

| 异常 | 重试 | 理由 |
|------|:--:|------|
| `java.io.IOException` 及子类（连接/读取超时） | ✅ | 网络/瞬时 |
| `ObjectException` 网络类 code | ✅ | 瞬时 |
| `ObjectException` 业务码（`DATA_NOT_FOUND`、`PARAMETER_NOT_CORRECT`、`FUNCTION_NOT_SUPPORT` 等） | ❌ | 业务错误 |
| 其他 `RuntimeException` | ❌ | 未知/可能致命 |

> 待确认：可重试的 `ObjectException` code 具体清单（核对 `com.centit.support.common.ObjectException` 常量）。建议先实现"IOException 可重试 + 其余不重试"的最小版本，后续按需扩展。

### 2.4 退避 + jitter
```java
// 间隔 = base * (backoff ^ i) + random(-20%, +20%)
long calcBackoff(long base, double backoff, int i) {
    long raw = (long)(base * Math.pow(backoff, i));
    long jitter = (long)(raw * 0.2);
    return Math.max(0, raw + ThreadLocalRandom.current().nextLong(-jitter, jitter + 1));
}
```

### 2.5 适用节点
通用——任何节点配了 `retryCount>0` 即生效。最受益：`http` / `query` / `sqlWrite` / `esQuery` / `esWrite` / `redisRead` 等外部 I/O 节点。

---

## 3. A2：错误分支（复用现有 branch + 内置变量，零引擎改动）

### 3.1 现有能力：`__last_return` / `__last_error`

经代码核对（`DataOptResult.setStepResponse` + `BizModel.getDataSet`），DDE 已内置两个流程级变量，**可被任意表达式引用**（解析路径：`BizModelJSONTransform.getVarValue` → `fetchRootData` → `BizModel.getDataSet`）：

- **`__last_return`**：`setStepResponse`（每个节点执行后都调用）每节点更新 `lastResponse` → 即"最近一个执行节点的响应"。
- **`__last_error`**：节点响应 `code` 非 `RESULT_OK`(0) 且非 `HTTP_OK`(200) 时，累积进 `errorList`；`__last_error` 取最后一个 → 即"最近一次出错的响应"。**无错时返回 `successResponse`（`code=RESULT_OK` 的成功响应）**。
- **判断"是否出错"的标准**：`code` 既不是 `RESULT_OK` 也不是 `HTTP_OK` 即为出错（与 `setStepResponse` 的判错逻辑一致）。

### 3.2 用法：可能出错的节点后接一个 branch

无需 onError 跳转、无需边属性。直接用现有 `branch` 节点判断 `__last_error`：

```
[http 节点(可能失败)] ──► [branch: __last_error.code != 0]
                              ├─ true  ──► [错误处理: 记录日志/降级/默认值] ──► 继续
                              └─ false ──► [正常流程]
```

branch 表达式示例：
- `__last_error.code != 0` —— 上一节点出错（`__last_error` 无错时 code=0/RESULT_OK）
- `__last_error.code == 500` —— 上一节点返回 500
- `__last_error.code >= 400` —— 上一节点返回 4xx/5xx

> 与 onError 跳转/边属性相比，这种方式**更灵活**（可按错误码分流到多个分支），代价是用户需多放一个 branch 节点（实际场景完全可接受）。

### 3.3 `__last_error` 语义明确化（注释）

`BizModel.getDataSet` 的 `__last_error` 分支加注释，明确：
- 无错时返回 `successResponse`（`code=RESULT_OK`）；
- `RESULT_OK`(0) 与 `HTTP_OK`(200) 均视为"无错"（与 `DataOptResult.setStepResponse` 判错一致）。

---

## 4. 通用节点 timeout（不做）

通用 timeout 需要 `Future.get(timeout)` + 中断阻塞 I/O，而 Java 中断 http/JDBC 阻塞调用**不可靠**，与"低风险"目标相悖。本期：
- **不**做引擎级通用 timeout；
- 依赖各节点自身 timeout 参数：`http` 已有 `timeOut`；`query`/`sqlWrite` 可加 JDBC `queryTimeout`（可靠）。

---

## 5. 落地步骤

1. **A1 后端**：`OptNode` 加 3 字段；`BizOptFlowImpl` 加 `runOptWithRetry`/`isRetryable`/`calcBackoff`，替换 `runOneStepOpt` 第 470 行。
2. **A1 前端**：`gatewayCommonNodeProps` 加 `retryCount`/`retryInterval`/`retryBackoff`。
3. **A2**：`BizModel.getDataSet` 的 `__last_error` 分支加注释明确语义（代码逻辑不变）。
4. **验证**：后端编译；http 节点配 retry 模拟瞬时失败验证；branch + `__last_error.code` 验证错误分支。

---

## 6. 文件清单

| 文件 | 模块 | 改动 |
|------|------|------|
| `model/OptNode.java` | adaptor | 加 retryCount/retryInterval/retryBackoff 字段 |
| `engine/impl/BizOptFlowImpl.java` | core | runOptWithRetry/isRetryable/calcBackoff；runOneStepOpt 第 470 行包装 |
| `model/BizModel.java` | adaptor | `__last_error` 分支加注释（逻辑不变） |
| `contracts/gateway/props.ts` | locode-www | gatewayCommonNodeProps 加 retry 三属性 |

---

## 7. 后续展望（不在本期）

- **可重试错误码扩展**：按 `ObjectException` 常量细化 `isRetryable`。
- **并行循环（cycle multi-instance）**：爬虫/批处理核心刚需，下一期主题。
- **熔断 / Saga 补偿 / 拓扑并行执行**：长期。
