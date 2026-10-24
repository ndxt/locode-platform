# 结构探查 — Usage

## 输出结构

```json
{
  "databaseCode": "...",
  "schema": "...",
  "summary": {
    "dialect": "MySQL",
    "objectTotal": 12,
    "returned": 12,
    "totalKnown": true,
    "inaccessibleCount": 0,
    "inaccessibleObjects": [{ "name": "..", "part": "columns", "reason": ".." }],
    "objectDetailTruncated": 0,
    "elapsedMillis": 120
  },
  "tables": [
    {
      "name": "orders",
      "schema": null,
      "catalog": "test",
      "type": "TABLE",
      "remarks": null,
      "columns": [
        {
          "name": "id",
          "typeName": "BIGINT",
          "dataType": -5,
          "length": 20,
          "nullable": false,
          "defaultValue": null,
          "remarks": null,
          "ordinal": 1
        }
      ],
      "primaryKey": ["id"],
      "foreignKeys": [
        {
          "name": "..",
          "columnName": "..",
          "referencesSchema": "..",
          "referencesTable": "..",
          "referencesColumn": ".."
        }
      ],
      "indexes": [{ "name": "..", "unique": true, "columns": [".."] }],
      "truncatedDetails": ["columns"]
    }
  ],
  "tableCount": 12,
  "truncated": false
}
```

## 说明

`flattenDetails: true` 时在原结构之外增加下列字段（片段省略共同的资源/catalog/schema字段）：

```json
{
  "indexSummaries": [
    {
      "objectKey": "<native-object-key>",
      "tableName": "orders",
      "indexName": "PRIMARY",
      "unique": true,
      "columns": ["id"]
    }
  ],
  "indexColumns": [
    {
      "objectKey": "<native-object-key>",
      "tableName": "orders",
      "indexName": "PRIMARY",
      "columnName": "id",
      "ordinal": 1
    }
  ],
  "foreignKeyRelations": [],
  "detailIssues": [],
  "flatTruncated": false
}
```

四个附加数组共用 `maxFlatDetails` 总行预算，并非各自拥有完整上限。超限会同时反映在
`flatTruncated`、顶层 `truncated` 与 `summary.flatDetailTruncated`。结合
`summary.totalKnown/inaccessibleCount/objectDetailTruncated` 判断完整性；不得仅因为返回了
`tables` 就更新完整目录或退休缺席对象。治理组合见
[metadata-governance](../../recipes/metadata-governance.md)。

- 只读探查，不开启写；单个对象的列/主键/外键/索引无权限或异常时记入 `summary.inaccessibleObjects` 并继续处理其它对象，不整体失败、不泄露连接凭据。
- 资源必须存在且类型为关系型数据库（serviceType=D）；跨租户或未绑定资源不可读取（租户/应用资源授权校验）。
- 通用原语，不限于数据治理：可用于迁移前结构盘点、数据源文档化、Schema 比对等。
