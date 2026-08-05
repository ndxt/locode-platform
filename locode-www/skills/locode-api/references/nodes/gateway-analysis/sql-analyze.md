# SQL 分析

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SqlAnalyze`
- kind: `sql-analyze`
- nodeType: `sql-analyze`
- category: `gateway-analysis`
- description: 对 SQL 文本做纯计算的语义/引用分析，支持参数驱动 SQL 增强语法；不执行 SQL

## Config Props

- `sql`: string; required; setter=code(sql) - 待分析的 SQL 文本，字符串，必填；可以是普通 SQL 或参数驱动 SQL（支持 `{table:alias}` 外置过滤占位符、`[...]` 内置条件块两种增强语法）
- `dialect`: string; default=mysql; setter=text - 方言提示（mysql/postgresql/oracle 等，可选，当前主要用于结果标注；解析器保持通用语义，不据此执行 SQL）
- `defaultSchema`: string; default=; setter=text - 默认 schema 标注；不拼接进 SQL，不改变原文解析结果
- `sampleParams`: object; default={}; setter=mapTable - 示例参数 Map；提供时额外输出按这些参数翻译后的实际 SQL（translatedSampleSql），用于预览；不提供则只做全展开静态分析
- `expandOnly`: boolean; default=false - 为 true 时只返回增强语法全展开后的 SQL（resolvedSql），不做语句类型/表/列等结构分析
- `name`/`description`/`exceptionAsError`/`logLevel`/`retryCount`/`retryInterval`/`retryBackoff`: 节点公共属性

## Ports

### Inputs

- `params`: 参数; object

### Outputs

- `result`: 分析结果; object

## 输出结构（expandOnly=false）

```json
{
  "parseSuccess": true,
  "statementType": "SELECT",
  "subType": null,
  "sourceTables": [{ "name": "orders", "alias": "o" }],
  "targetTables": ["account"],
  "columns": [{ "name": "id", "alias": null, "expression": "id" }],
  "conditionColumns": ["a.col"],
  "aggregates": ["count"],
  "parameters": ["userCode", "minAmt"],
  "paramDrivenElements": [
    {
      "type": "brace|square",
      "raw": "..",
      "tableAlias": {},
      "required": false,
      "referencedParams": [],
      "statementFragment": ".."
    }
  ],
  "resolvedSql": "展开后的 SQL",
  "dialect": "mysql",
  "defaultSchema": null,
  "translatedSampleSql": "（提供 sampleParams 时才有）",
  "warnings": []
}
```

> `statementType`: SELECT / INSERT / UPDATE / DELETE / MERGE / WITH(CTE) / UNKNOWN。`subType`: INSERT_SELECT / UPDATE_FROM / MERGE 等。

## 说明

- 纯计算，不连接数据库、不执行 SQL；不可解析处写入 `warnings`，**不伪造**源表/目标表/字段引用。
- SQL 文本硬上限 256KB；日志只记录脱敏后的 SQL 和参数名，不记录 SQL 参数原值或敏感片段。
- 通用原语：可用于 API 文档生成（参数/表引用）、查询影响评估、SQL 血缘等。
