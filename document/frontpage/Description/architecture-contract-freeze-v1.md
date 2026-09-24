# Shenbi 接口契约冻结（M0-2）

版本：`v1.0.0`  
冻结日期：`2026-02-20`

> **状态（2026-09-16）**：冻结使命（MVP-1 并行开发）已完成。七个接口仍然存在且 Source of Truth
> 路径正确（四个 mock 文件也都在），但接口已增量演进（如 `CompiledNode` 新增 `compiledPropNodes`、
> `CompiledColumn` 新增 `dynamicConfig`）——"并行期间禁止改动"的时态已结束；后续增量扩展沿用
> §变更规则 2 的兼容策略，并同步更新 `contracts.ts` 与对应 mock。

本文档对应 [`architecture-overview.md`](./architecture-overview.md) 第五节，作为并行开发的契约基线。

## Source Of Truth

唯一类型来源文件：

- `packages/engine/src/types/contracts.ts`
- `packages/schema/types/index.ts`

在 MVP-1 并行开发期间，以下接口字段视为冻结，不允许随意增删改名：

- `CompiledExpression`
- `CompiledColumn`
- `CompiledLoop`
- `CompiledNode`
- `StateAction`
- `PageRuntime`
- `ComponentResolver`

## 契约范围

1. 编译层输出 -> 渲染层输入  
`CompiledNode` 及其嵌套结构（`compiledChildren/compiledSlots/compiledColumns/loop`）。

2. 运行时 -> 渲染层  
`PageRuntime`（`state/dispatch/executeActions/getContext/computed/dialogPayloads/registerRef`）。

可选 `fetcher` 保留宿主 HTTP 适配器并传递到嵌套 Model 的动作和数据源；
省略时仍沿用原有默认 fetch 行为，现有页面 Schema 和 mock 无需新增字段。

3. 组件解析  
`ComponentResolver`（`resolve/register/registerAll/has`）。

## 变更规则

1. 任何契约变更必须同时更新：
本文档（`document/frontpage/Description/architecture-contract-freeze-v1.md`）、`packages/engine/src/types/contracts.ts`、`document/frontpage/process/archive/history-phase-2-plan.md`（若影响任务依赖）。
2. 契约变更必须附带兼容策略（例如新增字段默认值、旧字段废弃期）。
3. 并行阶段内禁止破坏性改动（重命名、删除、语义反转）。

## M0-3 Mock 对齐文件

用于 Worker A/B 独立开发联调的 mock：

- `packages/engine/src/__mocks__/compiled-node.ts`
- `packages/engine/src/__mocks__/runtime.ts`
- `packages/engine/src/__mocks__/resolver.ts`
- `packages/engine/src/__mocks__/page-schema.ts`

这些 mock 的目标是稳定接口，而不是提供最终行为实现。
