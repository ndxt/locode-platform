# SQL 分析 — Usage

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
