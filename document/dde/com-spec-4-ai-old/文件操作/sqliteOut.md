## sqlite导出

### 接口参数描述

### 示例json 
```json 
{
	"id":"sqliteOut4Zuzlq3o",
	"type":"sqliteOut",
	"x":200,
	"y":4460,
	"properties":{
		"id":"sqliteOut4Zuzlq3o",
		"type":"sqliteOut",
		"typeName":"sqlite导出",
		"isSource":true,
		"isBranch":false,
		"processName":"sqlite导出",
		"exceptionAsError":true,
		"source":"metadataQuerysfrpU65L",
		"dataModel":"listAsTable",
		"fileName":"sqllite.db",
		"tableName":"tableName1",
		"primaryKey":"id"
	},
	"text":{
		"x":200,
		"y":4460,
		"value":"sqlite导出"
	}
}
```

---

# SQLite导出操作 (SqliteExportOperation)

## 操作名称
SQLite导出操作

## 操作标识
`sqliteOut`

## 功能描述
将数据集导出为SQLite数据库文件。支持单表导出和多表导出两种模式，可以自定义主键配置。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| id | String | 是 | - | 目标数据集名称 |
| source | String | 是 | - | 源数据集名称 |
| dataModel | String | 否 | "listAsTable" | 数据模型 |
| fileName | String | 否 | 自动生成 | 文件名，支持表达式 |
| tableName | String | 部分 | - | 表名（单表模式时必填） |
| primaryKey | String | 否 | - | 主键字段名 |
| defaultPrimaryKey | String | 否 | "id" | 默认主键（多表模式） |
| primaryKeyMap | JSONArray | 否 | - | 主键映射配置（多表模式） |

### 数据模型说明

| dataModel | 说明 |
|-----------|------|
| listAsTable | 单表模式，将数据列表导出为一个表 |
| multiTables | 多表模式，将对象属性作为多个表导出 |

### 主键映射格式（多表模式）
```json
[
  {"tableName": "users", "primaryKey": "user_id"},
  {"tableName": "orders", "primaryKey": "order_id"},
  {"tableName": "products", "primaryKey": "product_code"}
]
```

## 使用示例

### 单表导出
```json
{
  "id": "sqliteFile",
  "source": "userData",
  "dataModel": "listAsTable",
  "tableName": "users",
  "primaryKey": "user_id",
  "fileName": "用户数据.db"
}
```

### 多表导出
```json
{
  "id": "databaseFile",
  "source": "businessData",
  "dataModel": "multiTables",
  "defaultPrimaryKey": "id",
  "primaryKeyMap": [
    {"tableName": "users", "primaryKey": "user_id"},
    {"tableName": "orders", "primaryKey": "order_id"}
  ],
  "fileName": "业务数据库"
}
```

### 复合主键
```json
{
  "id": "sqliteDB",
  "source": "complexData",
  "tableName": "user_roles",
  "primaryKey": "user_id,role_id",
  "fileName": "用户角色关系.db"
}
```

### 自动文件名
```json
{
  "id": "exportDB",
  "source": "reportData",
  "tableName": "monthly_report",
  "primaryKey": "report_id"
}
```

## 数据格式示例

### 单表模式数据
```json
[
  {
    "user_id": 1,
    "user_name": "张三",
    "email": "zhang@example.com",
    "create_time": "2024-01-01"
  },
  {
    "user_id": 2,
    "user_name": "李四",
    "email": "li@example.com",
    "create_time": "2024-01-02"
  }
]
```

### 多表模式数据
```json
{
  "users": [
    {
      "user_id": 1,
      "user_name": "张三",
      "email": "zhang@example.com"
    }
  ],
  "orders": [
    {
      "order_id": "ORD001",
      "user_id": 1,
      "amount": 299.99,
      "status": "paid"
    }
  ],
  "products": [
    {
      "product_code": "P001",
      "product_name": "商品A",
      "price": 99.99
    }
  ]
}
```

## SQLite数据库结构

### 单表模式生成的表结构
```sql
CREATE TABLE users (
  user_id INTEGER PRIMARY KEY,
  user_name TEXT,
  email TEXT,
  create_time TEXT
);
```

### 多表模式生成的表结构
```sql
-- 用户表
CREATE TABLE users (
  user_id INTEGER PRIMARY KEY,
  user_name TEXT,
  email TEXT
);

-- 订单表
CREATE TABLE orders (
  order_id TEXT PRIMARY KEY,
  user_id INTEGER,
  amount REAL,
  status TEXT
);

-- 产品表
CREATE TABLE products (
  product_code TEXT PRIMARY KEY,
  product_name TEXT,
  price REAL
);
```

## 数据类型映射

| JSON类型 | SQLite类型 |
|----------|------------|
| 数字 | INTEGER/REAL |
| 字符串 | TEXT |
| 布尔值 | INTEGER |
| 日期 | TEXT |
| 对象/数组 | TEXT（JSON格式） |

## 表名处理
多表模式下的表名处理规则：

1. **直接匹配**：属性名直接作为表名
2. **驼峰转换**：将驼峰命名转换为下划线格式
3. **大小写处理**：统一处理大小写转换
4. **特殊字符**：处理包含下划线的属性名

## 主键配置
- **单一主键**：直接指定字段名
- **复合主键**：使用逗号分隔多个字段
- **自动主键**：如果不指定，SQLite会自动创建rowid
- **类型推断**：根据数据自动推断主键类型

## 文件名处理
- **表达式支持**：fileName参数支持表达式语法
- **自动生成**：未指定时使用"yyyyMMDD_HHmm.db"格式
- **扩展名处理**：自动添加.db扩展名
- **临时文件**：使用临时目录生成文件后传输

## 返回值
返回生成的SQLite文件大小，SQLite数据库文件会保存为FileDataSet到指定的目标数据集中。

## 性能考虑
1. **内存使用**：大数据量时注意内存消耗
2. **临时文件**：在临时目录中创建数据库文件
3. **事务处理**：每个表的数据在单独事务中写入
4. **索引优化**：主键自动创建索引

## 注意事项
1. **数据源要求**：源数据集必须存在且包含有效数据
2. **表名有效性**：确保表名符合SQLite命名规范
3. **主键唯一性**：主键值必须在表中唯一
4. **数据类型**：复杂对象会被序列化为JSON字符串
5. **文件清理**：临时文件会在操作完成后自动清理
6. **并发安全**：支持多线程并发操作
7. **路径权限**：确保有临时目录的写入权限
8. **数据完整性**：确保数据结构的一致性
9. **SQLite限制**：遵循SQLite的数据类型和表名限制
10. **表达式计算**：fileName中的表达式会在生成前计算