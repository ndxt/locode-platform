# `@shenbi/schema`

`@shenbi/schema` 是整个仓库的类型与组件契约源头。后续新增功能时，凡是涉及页面 Schema、动作、组件契约、表达式上下文的类型定义，都应先看这个包。

## 这个包负责什么

- 定义页面 Schema 类型：
  - `PageSchema`
  - `SchemaNode`
  - `ColumnSchema`
  - `LoopDirective`
- 定义动作与表达式类型：
  - `ActionChain`
  - `JSExpression`
  - `JSFunction`
  - `ExpressionContext`
- 定义页面 / 接口上下文值 schema：
  - `ContextValueSchema`
  - 默认值推导、schema 合并、引用路径校验、类型兼容判断工具
- 定义组件契约：
  - `ComponentContract`
  - `builtinContracts`
  - `getBuiltinContract(...)`

## 对外入口

- 类型入口：`types/index.ts`
- 内置组件契约入口：`contracts/index.ts`
- 包导出：`@shenbi/schema`

## 当前冻结的契约

以下内容视为跨包稳定基线：

- `PageSchema` 及其嵌套结构
- `SchemaNode` / `ColumnSchema` / `LoopDirective`
- `ActionChain`
- `ExpressionContext`
- `ContextValueSchema`
- `ComponentContract`
- `builtinContracts` / `getBuiltinContract(...)`

`engine`、`editor-core`、`editor-ui`、`editor-plugins/*` 都依赖这些类型。这里的破坏性修改会放大到整个仓库。

## 变更规则

1. 优先做增量变更，避免重命名和删除字段。
2. 任何破坏性变更都必须同步检查：
   - `packages/engine/src/types/contracts.ts`
   - `packages/engine/README.md`
   - `docs/README.md`
3. 组件契约新增时，优先新增 contract 文件并补导出，不要直接在消费侧硬编码。
4. 页面 / 接口上下文的新字段必须优先复用 `ContextValueSchema`，不要在消费侧新增一套平行的类型描述。
5. 组件属性存在条件显隐、前置字段依赖或隐藏后重置规则时，先按 Setter 条件依赖规范扩展 `ContractProp`，不要在 Setter 或 Gateway 面板里写死字段名。

## Calendar 日期格模板契约

`Calendar.children` 是月视图日期格模板节点集合。模板表达式运行时可读取
`calendarDate`、`calendarInfo` 和 `originNode`；未配置 children 时保持 Ant Design 原生行为。
高级 `fullCellRender` 与模板同时存在时由模板优先，页面诊断会给出 warning。年视图月份格不套用
日期模板。

## Gateway Contract Props 约定

Gateway 节点 contract 的字段类型由基础 prop helper 表达，例如 `numberProp`、`textProp`、`booleanProp`、`enumProp`。如果某个基础字段需要支持“常量值 / 模板 / 变量”等复杂值切换，不要新增 `typedNumberProp`、`typedStringProp` 这类类型专用 helper，而是在基础 prop 上配置 `typedValueSetter`。

示例：

```ts
propEntry(
  'pageNo',
  numberProp('页码，默认1', {
    default: 1,
    dependsOn: { field: 'queryType', value: 'list' },
    setter: typedValueSetter({
      valueKinds: ['constant', 'template', 'variable'],
    }),
  }),
);
```

这里 `numberProp` 仍表示常量模式的值语义是 number；`typedValueSetter` 只表示编辑器允许把该字段切换为结构化复杂值。常量模式应保持基础类型直存，复杂模式继续使用 `{ __type__, value }` 结构。

## 上下文 Schema

`ContextValueSchema` 是页面上下文和 Gateway 接口上下文共享的字段描述语言，支持：

- `kind`: `string` / `number` / `boolean` / `object` / `array` / `any` / `void`
- `properties`、`items`、`required`
- `description`、`source`
- `allowUnknownChildren`

当前使用位置：

- `PageSchema.paramsSchema`
- `StateFieldDef.schema`
- `MethodDef.paramSchema`
- `MethodDef.returnSchema`
- `GatewayDocumentSchema.contextSchema.params`

兼容规则：

- 页面参数默认值仍保留在 `PageSchema.params`。
- State 旧字段 `type/default` 继续保留。
- Method 旧字段 `params` 继续保留，仍可作为参数顺序来源。
- Gateway 接口参数默认值仍保留在 `GatewayDocumentSchema.params`。
- Gateway 节点 schema 只读推导，不作为用户直接编辑的节点字段。

## 不负责什么

- 不负责编译、运行时和渲染逻辑，这些属于 `@shenbi/engine`
- 不负责编辑器状态和命令，这些属于 `@shenbi/editor-core`
- 不负责宿主 UI 和插件接线，这些属于 `@shenbi/editor-ui`

## 参考

- 跨包架构背景：[`document/frontpage/Description/architecture-overview.md`](../../../document/frontpage/Description/architecture-overview.md)
- 页面 / 接口上下文 Schema 设计：[`document/frontpage/Description/context-value-schema-design.md`](../../../document/frontpage/Description/context-value-schema-design.md)
- Setter 条件依赖与默认值规范：[`document/frontpage/Description/setter-conditional-dependency-spec.md`](../../../document/frontpage/Description/setter-conditional-dependency-spec.md)
- 旧的引擎/Schema 冻结说明：[`document/frontpage/Description/architecture-contract-freeze-v1.md`](../../../document/frontpage/Description/architecture-contract-freeze-v1.md)
