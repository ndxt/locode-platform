# 结构探查

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SchemaInspect`
- kind: `schema-inspect`
- nodeType: `schema-inspect`
- category: `gateway-analysis`
- description: 探查数据源的表/视图、列、主键、外键、索引结构；只读（JDBC DatabaseMetaData 跨库），不依赖元数据表、不开启写

## Config Props

- `databaseId`: string; required; setter=commandEnum - 数据库资源ID，必填
- `catalog`: string; default=; setter=text - catalog 名过滤（MySQL 中 catalog 即 database）；省略探查所有 catalog，MySQL 跨库时用此项限定单库
- `schema`: string; default=; setter=text - schema 名过滤；省略时探查当前连接可访问的全部 schema（系统库默认排除）
- `objectName`: string; default=%; setter=text - 对象名过滤，支持 % 通配，默认 %
- `objectTypes`: string; default=TABLE; setter=text - 对象类型，逗号分隔，如 TABLE,VIEW；默认 TABLE
- `maxObjects`: number; default=200 - 最大对象数，默认 200，上限 2000；超过截断并标记 truncated=true
- `maxDetailsPerObject`: number; default=500 - 单个对象每种明细(列/索引/外键)的采集上限，默认 500，上限 5000；超过截断并在该对象 truncatedDetails 标记对应类型
- `includeColumns`: boolean; default=true - 是否输出列、主键
- `includeIndexes`: boolean; default=true - 是否输出索引
- `includeForeignKeys`: boolean; default=true - 是否输出外键
- `includeSystemSchema`: boolean; default=false - 是否包含 information_schema/mysql/pg_catalog 等系统 schema
- `name`/`description`/`exceptionAsError`/`logLevel`/`retryCount`/`retryInterval`/`retryBackoff`: 节点公共属性

## Ports

### Inputs

- `params`: 参数; object

### Outputs

- `result`: 结构信息; object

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

- 只读探查，不开启写；单个对象的列/主键/外键/索引无权限或异常时记入 `summary.inaccessibleObjects` 并继续处理其它对象，不整体失败、不泄露连接凭据。
- 资源必须存在且类型为关系型数据库（serviceType=D）；跨租户或未绑定资源不可读取（租户/应用资源授权校验）。
- 通用原语，不限于数据治理：可用于迁移前结构盘点、数据源文档化、Schema 比对等。
