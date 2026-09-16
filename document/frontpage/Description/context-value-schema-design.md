# 页面 / 接口上下文 Schema 统一设计

> 状态：已落地基础版（2026-09-16 复核：核心类型与端点均现行有效；此后新增的演进见
> `packages/schema/types/context-type-registry.ts`（上下文类型注册表）与
> `contract-visibility.ts`（契约可见性求值），属同一设计语言的延伸）

## 目标

页面上下文和接口上下文使用同一套参数、字段、路径和类型描述能力，便于后续统一做变量引用、传参校验、返回赋值校验和诊断提示。

这套基础设计以页面的“参数 / State / Method”作为可编辑模型，同时让 Gateway 接口沿用同一套 schema 语言。两侧的差异仍然保留：页面字段主要由用户定义，接口节点 schema 主要由数据源和节点配置只读推导。

## 核心类型

共享类型定义在 `packages/schema/types/context.ts`，统一通过 `@shenbi/schema` 导出。

`ContextValueSchema` 描述一个上下文值：

```ts
type ContextValueSchema = {
  kind: 'string' | 'number' | 'boolean' | 'object' | 'array' | 'any' | 'void';
  properties?: Record<string, ContextValueSchema>;
  items?: ContextValueSchema;
  required?: string[];
  description?: string;
  source?: {
    kind:
      | 'manual'
      | 'default-value'
      | 'metadata-table'
      | 'gateway-node'
      | 'method'
      | 'legacy'
      | 'request'
      | 'system';
    id?: string;
    label?: string;
  };
  allowUnknownChildren?: boolean;
};
```

配套工具覆盖四类基础能力：

- 从默认值推导 schema。
- 合并手工 schema 与默认值推导结果。
- 校验引用路径是否存在。
- 判断两个 schema 是否类型兼容。

## 页面上下文

页面 schema 采用兼容新增，不破坏旧字段。

| 位置 | 旧字段 | 新增字段 | 说明 |
|------|--------|----------|------|
| 页面参数 | `PageSchema.params` | `PageSchema.paramsSchema` | 默认值继续在 `params`，结构化类型在 `paramsSchema` |
| State | `StateFieldDef.type/default` | `StateFieldDef.schema` | 旧 `type/default` 保留，`schema` 用于字段树和路径校验 |
| Method | `MethodDef.params` | `MethodDef.paramSchema/returnSchema` | `params` 继续作为旧字段和顺序来源，输入输出用 schema 描述 |

页面编辑面板在新增参数、State、Method 时同步生成结构化 schema。旧数据仍能回显，缺少结构化字段时会从默认值或旧类型宽松推导。

页面诊断会优先使用结构化 schema 建索引，校验 `params.*`、`state.*`、`method` 入参等引用路径；旧字段只能提供根级兼容。

## Gateway 接口上下文

Gateway 文档同样采用兼容新增。

| 位置 | 字段 | 说明 |
|------|------|------|
| 接口参数默认值 | `GatewayDocumentSchema.params` | 继续作为接口参数默认值，保存到后端时仍落在 `extProps.params` |
| 接口参数 schema | `GatewayDocumentSchema.contextSchema.params` | 新增结构化参数定义，持久化在 `schemaProps.gatewayEditorDocument` |
| 节点输出 schema | 运行时推导 | 不由用户直接编辑，由节点配置、数据源或引用关系推导 |

Gateway 上下文面板中，接口参数是可编辑区；Session、Request、运行时和节点上下文是只读区。节点上下文展示来源优先级：

1. Query 节点按选中的元数据表推导字段 schema。
2. End 节点按 `returnData` 引用解析返回 schema。
3. 解析失败时降级为 `any` 或宽松 `object`，诊断可以继续提示来源缺失或引用失效。

## 元数据表 Schema 命令

locode-shell 注册命令：

```text
locode.database.getMetadataTableSchema
```

输入：

```ts
{
  tableId: string;
  applicationId?: string;
  resourceId?: string;
}
```

输出是 `ContextValueSchema`。命令复用现有元数据接口：

- `/res/meta/table/{tableId}`
- `/res/meta/columns/{tableId}`

字段类型映射规则：

| 元数据类型 | Context kind |
|------------|--------------|
| 数值型 | `number` |
| 布尔型 | `boolean` |
| JSON / 对象型 | `object` |
| 其他 | `string` |

命令带缓存；读取失败或空表时返回宽松 `object`，并允许未知子字段。

## 诊断与后续扩展

当前基础已经让页面和 Gateway 共享 schema 路径解析与类型兼容判断。后续可以继续在这层之上扩展：

- 页面调用接口时校验传参 key 是否存在。
- 页面调用接口时校验传参类型与接口 `contextSchema.params` 是否兼容。
- 接口返回值赋值到页面 state/params 时校验类型兼容。
- 更细粒度的错误文案和定位。

实现时应继续遵守两条边界：

1. `ContextValueSchema` 和路径 / 类型工具属于 `@shenbi/schema`。
2. Gateway 节点 schema 是推导结果，不作为用户直接手改的节点配置。
