# Setter 条件依赖与默认值规范

状态：`Implemented / 冻结 v1（2026-09-16 复核：设计已完全落地）`  
适用范围：`ComponentContract.props`、Gateway 节点属性、`objectList` / `keyValueList` 行内字段  
目标：让属性面板能按前置字段取值显示或隐藏后续字段，并把默认值、重置策略和组件合约维护入口统一到一套可机读规范。

> **2026-09-16 复核**：§9 落地顺序已全部完成（SetterPanel 已消费 `isPropVisible` 语义，兼容旧
> `setter.dependsOn` 的逻辑在 `contract.ts`）；求值实现独立为
> `packages/schema/types/contract-visibility.ts`（`evaluateContractPropDependsOn`，§8 表已补）。
> SetterPanel.tsx 现约 1 万行，本文不维护行号级描述。

## 1. 设计结论

条件依赖属于组件属性契约，不属于具体 UI 控件。新规范推荐把 `dependsOn` 放在 `ContractProp` 顶层：

```ts
interface ContractProp {
  type: ContractValueType;
  required?: boolean;
  default?: unknown;
  enum?: ContractEnumValue[];
  description?: string;
  allowExpression?: boolean;
  setter?: ContractPropSetterType | ContractPropSetterConfig;
  dependsOn?: ContractPropDependsOn;
  resetOnHidden?: boolean | 'default' | 'remove';
}
```

当前 `ContractPropSetterConfig` 中已经有一个预留的 `dependsOn?: string`。落地实现时应兼容读取它，但新增组件不要继续把业务条件写进 `setter.dependsOn`。`setter` 只描述控件形态，例如 `enum`、`textarea`、`typedValue`、`objectList`；`dependsOn` 描述字段是否出现。

## 2. dependsOn 形态

```ts
type ContractPropDependsOn =
  | string
  | ContractPropCondition
  | { all: ContractPropDependsOn[] }
  | { any: ContractPropDependsOn[] }
  | { not: ContractPropDependsOn };

interface ContractPropCondition {
  field: string;
  op?: 'truthy' | 'falsy' | 'eq' | 'ne' | 'in' | 'notIn' | 'exists' | 'empty' | 'notEmpty';
  value?: unknown;
  values?: unknown[];
  scope?: 'props' | 'row' | 'document';
}
```

字段含义：

| 字段 | 含义 | 默认值 |
|------|------|--------|
| `dependsOn` | 控制当前属性是否显示。没有该字段时永远显示。 | `undefined` |
| `field` | 被依赖字段名，支持点路径，例如 `pagination.enabled`。 | 无 |
| `scope` | 查找依赖字段的位置。顶层属性用 `props`，`objectList` 行内字段用 `row`。 | `props`，行内字段默认 `row` |
| `op` | 判断方式。`value` 存在时默认 `eq`，`values` 存在时默认 `in`，否则默认 `truthy`。 | 自动推导 |
| `value` | `eq` / `ne` 的比较值。 | 无 |
| `values` | `in` / `notIn` 的候选值。 | 无 |
| `all` | 所有条件都满足才显示。 | 无 |
| `any` | 任一条件满足就显示。 | 无 |
| `not` | 条件取反。 | 无 |
| `resetOnHidden` | 字段隐藏后是否同步清理值。`true` 等同 `'default'`。 | `false` |

语义规则：

1. `dependsOn: 'enabled'` 等同于 `{ field: 'enabled', op: 'truthy' }`。
2. `{ field: 'queryType', value: 'list' }` 等同于 `{ field: 'queryType', op: 'eq', value: 'list' }`。
3. 条件不满足时 Setter 不渲染该字段，也不允许通过该字段控件提交值。
4. `resetOnHidden` 默认为 `false`，隐藏字段仍保留原值，避免仅切换 UI 时丢配置。
5. Gateway/API 这类会生成后端执行参数的字段，若隐藏值继续保留会改变运行结果，应显式设置 `resetOnHidden: 'default'` 或 `resetOnHidden: 'remove'`。
6. `resetOnHidden: 'default'` 表示隐藏时写回 `default`；如果没有 `default`，删除该属性。
7. `resetOnHidden: 'remove'` 表示隐藏时直接从 `props/config` 中移除该属性。

## 3. 示例一：Gateway.SqlQuery

`Gateway.SqlQuery` 对应迁移后的节点参数 fixture `packages/schema/contracts/gateway/fixtures/nodeCallParams/sqlQuery.json`。它是最典型的 API 节点条件显隐场景。

推荐字段说明：

| 字段 | 类型 | 默认值 | Setter | dependsOn | 含义 |
|------|------|--------|--------|-----------|------|
| `databaseId` | `string` | `''` | `commandEnum` | 无 | 数据库资源 ID，必填。 |
| `querySql` | `string` | `''` | `textarea` | 无 | 参数驱动 SQL。 |
| `firstRowAsObject` | `boolean` | `false` | checkbox | 无 | `true` 时只返回首行对象，`false` 时返回列表。 |
| `offlineFile` | `boolean` | `false` | checkbox | `{ field: 'firstRowAsObject', value: false }` | 是否把列表查询结果输出为离线文件。 |
| `offlineFileFormat` | `enum` | `'csv'` | `enum` | `{ field: 'offlineFile', value: true }` | 离线文件格式，只有输出离线文件时显示。 |
| `isPaging` | `boolean` | `false` | checkbox | `{ field: 'firstRowAsObject', value: false }` | 是否分页，仅列表结果显示。 |
| `isReturnPageInfo` | `boolean` | `false` | checkbox | `all(firstRowAsObject=false, isPaging=true)` | 是否返回分页信息，仅分页列表显示。 |
| `isAppendRequestParams` | `boolean` | `false` | checkbox | 无 | 是否把 HTTP 请求参数追加到查询参数。 |
| `queryParams` | `any` | `list-as-map` 空数组 | `typedValue` | 无 | SQL 查询参数。 |
| `extraFilters` | `any` | `list-as-map` 空数组 | `typedValue` | 无 | 额外过滤条件，可先不在默认面板中突出。 |

示例契约片段：

```ts
const sqlQueryProps = {
  databaseId: textProp('数据库资源 ID，必填', {
    default: '',
    required: true,
    setter: {
      type: 'commandEnum',
      commandId: 'locode.database.listBoundResourceOptions',
    },
  }),
  querySql: {
    type: 'string',
    default: '',
    required: true,
    description: '查询 SQL：参数驱动 SQL，字符串',
    setter: { type: 'textarea' },
  },
  firstRowAsObject: booleanProp('仅返回首行对象，否则返回列表', {
    default: false,
  }),
  offlineFile: booleanProp('是否将查询结果输出为离线文件', {
    default: false,
    dependsOn: { field: 'firstRowAsObject', value: false },
    resetOnHidden: 'default',
  }),
  offlineFileFormat: enumProp('离线文件格式', [
    { value: 'csv', label: 'CSV' },
    { value: 'json', label: 'JSON' },
    { value: 'excel', label: 'Excel' },
  ], {
    default: 'csv',
    setter: 'enum',
    dependsOn: { field: 'offlineFile', value: true },
    resetOnHidden: 'default',
  }),
  isPaging: booleanProp('是否分页', {
    default: false,
    dependsOn: { field: 'firstRowAsObject', value: false },
    resetOnHidden: 'default',
  }),
  isReturnPageInfo: booleanProp('是否返回分页信息', {
    default: false,
    dependsOn: {
      all: [
        { field: 'firstRowAsObject', value: false },
        { field: 'isPaging', value: true },
      ],
    },
    resetOnHidden: 'default',
  }),
};
```

说明：上面按字段语义处理，即返回首行对象时不显示分页和离线文件相关设置。如果产品最终确认规则是相反值，只改 `dependsOn.value`，不需要改 Setter 渲染逻辑。

## 4. 示例二：Gateway.Query

`Gateway.Query` 目前已经有 `queryType=get|list`，但 UI 还没有通用条件显隐。推荐改成：

| 字段 | 类型 | 默认值 | dependsOn | 含义 |
|------|------|--------|-----------|------|
| `tableId` | `string` | `''` | 无 | 元数据表 ID，必填。 |
| `queryType` | `enum` | `'get'` | 无 | `get` 返回单对象，`list` 返回列表。 |
| `withChildrenDeep` | `number` | `1` | `{ field: 'queryType', value: 'get' }` | 级联查询深度，仅单对象查询显示。 |
| `isReturnPageInfo` | `boolean` | `false` | `{ field: 'queryType', value: 'list' }` | 是否返回分页数据，仅列表查询显示。 |
| `queryParams` | `any` | `list-as-map` 空数组 | 无 | 查询条件和分页参数。 |

保存层仍可保留当前保护逻辑：当 `queryType !== 'list'` 时把 `isReturnPageInfo` 重置为 `false`。UI 显隐负责体验，保存层兜底负责兼容旧数据。

## 5. 示例三：Gateway.LoopStart

`cycleType` 决定后续字段组：

| 字段 | 类型 | 默认值 | dependsOn | 含义 |
|------|------|--------|-----------|------|
| `cycleType` | `enum` | `'forEach'` | 无 | 循环方式。 |
| `loopObject` | `string` | `''` | `{ field: 'cycleType', values: ['forEach', 'traverseTree'] }` | 遍历对象。 |
| `rangeBegin` | `number` | `0` | `{ field: 'cycleType', value: 'range' }` | range 起始值。 |
| `rangeEnd` | `number` | `0` | `{ field: 'cycleType', value: 'range' }` | range 结束值。 |
| `rangeStep` | `number` | `1` | `{ field: 'cycleType', value: 'range' }` | range 步长。 |
| `traverseType` | `enum` | `'depthFirst'` | `{ field: 'cycleType', value: 'traverseTree' }` | 树遍历方式。 |
| `childrenField` | `string` | `'children'` | `{ field: 'cycleType', value: 'traverseTree' }` | 子节点字段名。 |

## 6. 示例四：Form.Item

通用页面组件也使用同一套规则。`Form.Item` 可把必填和提示文案拆成可视化字段：

| 字段 | 类型 | 默认值 | dependsOn | 含义 |
|------|------|--------|-----------|------|
| `required` | `boolean` | `false` | 无 | 是否必填。 |
| `requiredMessage` | `string` | `''` | `{ field: 'required', value: true }` | 必填校验提示。 |
| `dependencies` | `array` | `[]` | 无 | 表单项依赖字段。 |

`requiredMessage` 最终仍应序列化到 `rules`，因此落地时可继续由 Setter 的 `FormItemRulesField` 做转换，但显隐条件应来自契约而不是硬编码。

## 7. 示例五：Table

`Table` 的典型场景是先选择是否分页，再配置分页对象：

| 字段 | 类型 | 默认值 | dependsOn | 含义 |
|------|------|--------|-----------|------|
| `paginationEnabled` | `boolean` | `true` | 无 | 是否启用分页。 |
| `pagination` | `object` | `{ pageSize: 10 }` | `{ field: 'paginationEnabled', value: true }` | 分页配置对象。 |
| `rowSelection` | `object` | `undefined` | 无 | 行选择配置。 |

如果继续保持当前 `pagination: false | object` 的 `oneOf` 形态，也可以只在结构化 Setter 中提供一个内部开关；条件判断规则仍复用本规范。

## 8. 其他组件修改文件在哪里

按职责分层修改，不要在消费侧复制组件业务规则。

| 修改目标 | 主要文件 | 说明 |
|----------|----------|------|
| 条件依赖类型 | `packages/schema/types/contract.ts` | 增加 `ContractPropDependsOn`、`resetOnHidden`，并兼容旧的 `setter.dependsOn`。 |
| 条件依赖求值 | `packages/schema/types/contract-visibility.ts` | `evaluateContractPropDependsOn` 等求值实现（2026-09-16 补录）。 |
| AntD / 页面组件契约 | `packages/schema/contracts/page/*` | Button、Input、Form.Item、Table 等普通组件按领域归档，根同名旧路径已删除。 |
| Gateway/API 节点契约 | `packages/schema/contracts/gateway/` | Gateway 节点属性、端口、默认值、`dependsOn` 按节点领域归档，根同名旧路径已删除。 |
| Gateway 节点参数 fixture 对齐 | `packages/schema/contracts/gateway/fixtures/nodeCallParams/*.json` | 确认字段名、默认值和业务语义，前端合约不要臆造不存在的字段。 |
| Setter 渲染实现 | `packages/editor-plugins/setter/src/SetterPanel.tsx` | 普通属性 `entries.map` 和结构化字段 `columns.map` 都要过滤隐藏字段。 |
| Setter 测试 | `packages/editor-plugins/setter/src/SetterPanel.test.tsx` | 覆盖顶层字段、`objectList` 行内字段、隐藏后 reset 策略。 |
| Gateway 配置面板 | `packages/editor-plugins/gateway/src/components/GatewayConfigPanel.tsx` | 只保留 Gateway 专属兼容和保存兜底，不再写 UI 显隐规则。 |
| Gateway 诊断 | `packages/editor-plugins/gateway/src/gateway-diagnostics.ts` | 隐藏字段不应触发 required 或 commandEnum 诊断，除非旧数据仍会被提交。 |
| Gateway 测试 | `packages/editor-plugins/gateway/src/components/GatewayConfigPanel.test.tsx`、`packages/editor-plugins/gateway/src/gateway-diagnostics.test.ts` | 覆盖节点配置面板和诊断行为。 |
| Setter 文案 | `packages/editor-plugins/setter/src/locales/zh-CN.json`、`packages/editor-plugins/setter/src/locales/en-US.json` | 新增字段 label / description 时补国际化文案。 |
| 契约测试 | `packages/schema/contracts/gateway/index.test.ts`、`packages/schema/contracts/prop-structure.test.ts` | 校验契约字段、默认值、依赖字段存在性。 |

## 9. 落地顺序

1. 先扩展 `packages/schema/types/contract.ts`，只加字段，不破坏现有契约。
2. 在 `SetterPanel.tsx` 实现 `isPropVisible(...)`，同时用于顶层 `entries.map` 和行内 `columns.map`。
3. 增加隐藏字段 reset 策略，默认保留旧值。
4. 先给 `Gateway.SqlQuery`、`Gateway.Query`、`Gateway.LoopStart` 补契约和测试。
5. 再推广到 `Form.Item`、`Table` 等通用组件。
6. 最后按 `packages/schema/contracts/page/*` 和 `packages/schema/contracts/gateway/*` 批量补其他组件。
