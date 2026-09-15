# M1 表达式与函数引用契约（ONT-M1-002）

> 任务：ONT-M1-002 定义表达式和函数引用契约
> 状态：待评审（初稿 2026-09-08）
> 关联：[ontology-schema-v1.json](../../../../locode-platform-core/src/main/resources/ontology/ontology-schema-v1.json)（expression/computed/preconditions/effects 字段）、[m1/ontology-diagnostics-codes.md](./ontology-diagnostics-codes.md)（ONT-SEC-501/ONT-REF-202）、方案 §6.1 禁止字段

## 1. 决策：复用 centit VariableFormula，本体表达式为其受限子集

平台现有表达式求值引擎为 `com.centit.support.compiler.VariableFormula`，已在 MetaObject、数据校验规则（CheckRule）、DDE 中使用。**本体表达式复用同一引擎**，不新造语法；本体层只定义"受限子集 + 静态校验"：

- 校验器在本体 JSON 保存/发布前对全部表达式做**静态检查**（变量域、函数白名单、禁止 token），不执行；
- 运行期由 Action/Function 门面在服务端求值（M5），表达式永远不作为数据传给前端或 Agent 执行；
- 校验规则（CheckRule）与本体表达式的差异：CheckRule 面向单表数据校验，变量是表字段；本体表达式面向对象语义，变量是对象属性/actor/参数/上下文。

## 2. 使用位置

| 位置（Schema 路径） | 用途 | 求值时机 |
| --- | --- | --- |
| `computed.expression`（属性） | 派生属性计算（derived=true） | 对象查询时（只读） |
| `functions[].implementation.expression` | Function 实现（kind=expression） | 被调用时（只读） |
| `actions[].preconditions[].expression` | 动作前置条件 | preview/execute 前（只读） |
| `actions[].effects[].to` | 效果赋值右侧值 | execute 中（可变更上下文，见 §5） |
| `actions[].idempotency.key` | 幂等键表达式 | execute 中（只读） |
| `policies[].condition` | 策略附加条件 | 权限评估时（只读） |

## 3. 可引用变量域（白名单）

| 前缀 | 含义 | 示例 | 边界 |
| --- | --- | --- | --- |
| `target.` | 目标对象属性 | `target.amount > 10000` | 只读；属性必须是本体已定义属性 |
| `actor.` | 当前操作者 | `actor.hasRole('order_manager')`、`actor.userCode`、`actor.topUnit` | 由服务端注入，不可伪造 |
| `params.` | 动作参数 | `params.comment != null` | 仅限该动作 parameters 已声明参数 |
| `context.` | 运行上下文 | `context.topUnit`、`context.applicationId`、`context.moduleId`、`context.now`、`context.today` | 租户/应用/模块边界值，不含跨租户数据 |

明确不可引用：其他对象实例的字段（关系遍历）、来源表原始列名（绕过语义层）、请求级对象（request/session）、全局静态变量。关系相关的计算只能经登记 Function 封装（如 `countOf('order.items')`），v1 不支持 `target.items[i].price` 这类路径遍历。

## 4. 函数引用与白名单

表达式中只允许两类函数：

1. **本体 Function**：`functions[].id`（如 `calc-order-risk(...)`），调用本体内定义的只读函数；
2. **内置白名单**（FunctionRegistry 初始登记，版本化管理）：

| 函数 | 签名 | 说明 |
| --- | --- | --- |
| `hasRole` | `hasRole(roleCode)` | 经 `actor.hasRole` 使用，等价语义 |
| `inUnit` | `inUnit(unitCode)` | 当前用户是否属于指定机构 |
| `now` / `today` | `now()`、`today()` | 服务端时间 |
| `dateDiff` | `dateDiff(unit, d1, d2)` | 日期差 |
| `coalesce` | `coalesce(a, b, ...)` | 空值回退 |
| `round` / `len` / `concat` | 基础函数 | 同 VariableFormula 语义 |
| `countOf` | `countOf(linkId)` | 关系统计（只读，经来源绑定求值） |
| `sumOf` | `sumOf(linkId, propertyId)` | 关系聚合（只读） |

未登记函数一律拒绝（诊断 ONT-SEC-501 / ONT-REF-202）。`eval`、`exec`、`sql`、`query`、`call`、`new`、`import` 作为保留标识符，出现在表达式中即拒绝。

## 5. 纯读 / 可变更标记

- Schema 层 `expression.readonly` 默认 `true`；Function 与 computed 中的表达式**必须**只读（ADR-2：Function 只读，Action 是唯一写入口）；
- `effects[].to` 是唯一允许"可变更上下文"的位置：右侧表达式仍是纯读求值，赋值动作由 Action 执行器完成——表达式本身不得包含任何写语义；
- 所有表达式为**无状态**求值：同一输入在同一求值上下文结果一致（now/today 除外，审计需记录求值时间）。

## 6. 禁止内容（静态校验拒绝，ONT-SEC-501）

- 原始 SQL 片段（`SELECT/INSERT/UPDATE/DELETE/DROP` 等关键字作为独立 token 出现）；
- 任意 JavaScript / Java（`function(`、`=>`、`new `、`.exec(`、`Runtime`、`Class.forName`）；
- 未登记函数调用与未知变量前缀（§3 之外的前缀）；
- 凭据内容（password/token/secret/key 字面量赋值形态）与未登记 service URL；
- 跨租户变量（显式引用其他 topUnit 的字面量变量表达式）；
- 未经脱敏的生产实例数据字面量。

## 7. 非法样例（校验器负例，对应任务验收）

| 样例 | 拒绝原因 | 诊断 |
| --- | --- | --- |
| `deleteOrder(target.orderNo)` | 未登记函数 | ONT-SEC-501 |
| `user.name == '张三'` | 未知变量前缀 `user.` | ONT-SEC-501 |
| `target.amount; DROP TABLE f_order` | 原始 SQL / 任意脚本 | ONT-SEC-501 |
| `(x) => x * 2` | 任意 JavaScript | ONT-SEC-501 |
| `context.topUnit == 'T999' && target.amount > 0` | 跨租户字面量边界 | ONT-SEC-501 |
| `target.items[0].price * 2` | 关系路径遍历（v1 不支持） | ONT-SEC-501（提示改用 sumOf/countOf） |
| `calc-order-risk2(target)` | 未在本体 functions 登记的函数 | ONT-REF-202 |
| `params.remark ~ /secret/` | 凭据字面量形态 | ONT-SEC-501 |

## 8. 函数目录接口草案

```java
// net.locode.platform.ontology.runtime.FunctionRegistry（M5 实现，M1 仅定契约）
public interface FunctionRegistry {
    /** 登记的内置函数元数据（名称、签名、只读性、版本） */
    List<FunctionMeta> listBuiltinFunctions();
    /** 校验表达式中的函数引用是否全部已登记（本体 Function + 内置白名单） */
    List<String> findUnregisteredFunctions(String expression, Set<String> ontologyFunctionIds);
}
```

M3 增加 MCP 只读工具 `ontology.listFunctions` 暴露同一目录（名称、签名、说明、版本），供 Agent 在生成表达式时引用；Agent 生成的表达式同样经静态校验，不享受豁免。
