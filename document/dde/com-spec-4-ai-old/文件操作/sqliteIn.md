## sqlite导入

### 接口参数描述

### 示例json 
```json 
{
	"id":"sqliteInLuhetJ0A",
	"type":"sqliteIn",
	"x":200,
	"y":4380,
	"properties":{
		"id":"sqliteInLuhetJ0A",
		"type":"sqliteIn",
		"typeName":"sqlite导入",
		"isSource":true,
		"isBranch":false,
		"processName":"sqlite导入",
		"exceptionAsError":true,
		"source":"metadataQuerysfrpU65L",
		"readType":"multiAsMap",
		"tableNames":"table1,table2,table3"
	},
	"text":{
		"x":200,
		"y":4380,
		"value":"sqlite导入"
	}
}
```

---

# SQLite数据导入 (SqliteImportOperation)

## 中文名称
SQLite数据导入

## 基本信息
- **类名**: SqliteImportOperation
- **操作名称**: SQLITE_IN
- **包路径**: com.centit.dde.bizopt
- **实现接口**: BizOperation

## 功能描述
用于从SQLite数据库文件中导入数据，支持单表导入、多表导入和自定义SQL查询导入三种模式。该操作可以将SQLite数据库中的数据读取到数据处理引擎中进行后续操作。

## 技术实现
- 使用SQLite JDBC驱动连接数据库文件
- 支持临时数据库文件创建和清理
- 通过JDBC元数据获取表结构信息
- 使用JSON格式存储和传输数据

## 参数说明

### 输入参数
| 参数名 | 类型 | 必填 | 描述 | 默认值 |
|--------|------|------|------|--------|
| id | String | 是 | 输出数据集的唯一标识符 | 无 |
| source | String | 是 | 源数据集名称（SQLite文件数据集） | 无 |
| readType | String | 否 | 读取模式 | allAsMap |
| tableName | String | 条件必填 | 表名（readType为singleAsList时必填） | 无 |
| querySQL | String | 条件必填 | 自定义SQL查询语句（readType为sqlAsList时必填） | 无 |
| tableNames | String | 条件必填 | 表名列表，逗号分隔（readType为multiAsMap时必填） | 无 |

### 读取模式说明
- **singleAsList**: 读取单个表的数据，返回JSON数组格式
- **sqlAsList**: 使用自定义SQL语句查询数据，返回JSON数组格式
- **multiAsMap**: 读取指定的多个表，返回以表名为键的JSON对象
- **allAsMap**: 读取所有表（默认），返回以表名为键的JSON对象

### 输出结果
- 成功时返回读取的记录数量
- 数据存储在指定的数据集中，格式根据readType而定

## 使用示例

### 读取单个表
```json
{
    "id": "tableData",
    "source": "sqliteFile",
    "readType": "singleAsList",
    "tableName": "users"
}
```

### 使用自定义SQL查询
```json
{
    "id": "queryResult",
    "source": "sqliteFile",
    "readType": "sqlAsList",
    "querySQL": "SELECT id, name FROM users WHERE age > 18"
}
```

### 读取指定多个表
```json
{
    "id": "multipleTables",
    "source": "sqliteFile",
    "readType": "multiAsMap",
    "tableNames": "users,orders,products"
}
```

### 读取所有表（默认模式）
```json
{
    "id": "allTables",
    "source": "sqliteFile",
    "readType": "allAsMap"
}
```

## 注意事项

1. **文件安全**: 支持的SQLite文件会被临时复制到系统的sqlite目录下处理
2. **资源管理**: 操作完成后会自动清理临时数据库文件
3. **连接管理**: 使用try-with-resources确保数据库连接正确关闭
4. **SQL注入防护**: 表名会经过QueryUtils.trimSqlIdentifier处理
5. **内存使用**: 大表数据会全部加载到内存中，需注意内存使用
6. **字符编码**: 支持UTF-8编码的SQLite数据库文件

## 错误处理

- **604**: 数据源不存在
- **701**: 必填字段为空（tableName、querySQL、tableNames）
- **SQL异常**: 数据库连接或查询失败
- **IO异常**: 文件读取或写入失败

## 依赖项
- SQLite JDBC驱动
- Centit数据库工具库
- FastJSON2 JSON处理库

## 相关操作
- SqliteExportOperation: SQLite数据导出
- ReadObjectFileOperation: 通用文件读取
- QuerySqlOperation: SQL查询操作