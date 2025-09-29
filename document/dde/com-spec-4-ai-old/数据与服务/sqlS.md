## 执行SQL

### 接口参数描述
/**
* 执行SQL，可以创建表、删除表等操作
* @param {string} *databaseName - 数据库ID 
* @param {string} *sql - 待执行的SQL，格式可以是 “参数驱动的SQL”
* @param {string} *sourceType - 参数来源，两种参数来源：1.参数来源为自定义参数 paramSource，参数名称为parameterList；2.参数来源为数据集 customSource
* @param {string[]} parameterList - 待执行的SQL参数 sourceType == paramSource 时有效; 格式为：[{"key":"参数名称","value":"参数值"},{"key":"参数名称","value":"参数值"}]
* @param {string} source - 待执行的SQL参数数据集 sourceType == customSource 时有效
* @param {boolean} appendRequest - 是否将客户端的请求参数追加到SQL语句的参数中
* @returns 返回sql语句的执行结果，不同的sql语句执行结果类型不同，返回结果格式不同
  function sqlS({databaseName, sql}) {}
*/

### 示例json 
```json 
{
	"id":"sqlSSL2Q9kgy",
	"type":"sqlS",
	"x":200,
	"y":340,
	"properties":{
		"id":"sqlSSL2Q9kgy",
		"type":"sqlS",
		"typeName":"执行SQL",
		"isSource":false,
		"isBranch":false,
		"processName":"执行SQL",
		"exceptionAsError":true,
		"appendRequest":true,
		"databaseName":"M5jRUEX2SamSy9YYsdWW_g",
		"sql":"INSERT INTO file_info (\n    file_show_path,\n    parent_folder,\n    os_id,\n    opt_tag,\n    opt_method,\n    opt_id,\n    library_id,\n    index_state,\n    file_unit,\n    file_type,\n    file_store_path,\n    file_state,\n    file_size,\n    attached_file_md5,\n    file_owner,\n    file_name,\n    file_md5,\n    file_id,\n    file_Desc,\n    encrypt_type,\n    download_times,\n    create_time,\n    created,\n    auth_code,\n    attached_type,\n    attached_store_path\n) VALUES (\n    '展示路径示例',\n    '父目录ID',\n    '操作系统ID',\n    '操作标签',\n    '操作方法',\n    '操作ID',\n    '库ID',\n    '索引状态',\n    '文件单位',\n    '文件类型',\n    '存储路径',\n    '文件状态',\n    1024,\n    '附加文件MD5',\n    '文件所有者',\n    '文件名称',\n    '文件MD5',\n    '文件唯一标识',\n    '文件描述',\n    '加密类型',\n    0,\n    NOW(),\n    '创建人',\n    '认证码',\n    '附加类型',\n    '附加存储路径'\n);",
		"parameterList":[
          {"key": "file_name", "value": "文件名称"},
          {"key": "file_id", "value": "文件唯一标识"}
		],
		"sourceType":"paramSource",
		"source":"__request_body"
	},
	"text":{
		"x":200,
		"y":340,
		"value":"执行SQL"
	}
}
```

---

# 执行SQL操作 (RunSqlOperation)

## 操作名称
执行SQL操作

## 操作标识
`sqlS`

## 功能描述
在指定数据库中执行SQL语句，支持参数化查询和批量操作。可以执行INSERT、UPDATE、DELETE等DML语句。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| id | String | 是 | 目标数据集名称 |
| databaseName | String | 是 | 数据库连接标识 |
| sql | String | 是 | 要执行的SQL语句 |
| sourceType | String | 否 | 参数来源类型："customSource"或"dataSet" |
| source | String | 部分 | 源数据集名称（sourceType为dataSet时） |
| parameterList | JSONArray | 部分 | 自定义参数列表（sourceType为customSource时） |

### 参数来源类型

| sourceType | 说明 |
|------------|------|
| customSource | 使用自定义参数列表 |
| dataSet | 使用数据集作为参数来源（支持批量操作） |

## 使用示例

### 基本SQL执行
```json
{
  "id": "updateResult",
  "databaseName": "mainDB",
  "sql": "UPDATE users SET status = 'active' WHERE user_id = :userId",
  "sourceType": "customSource",
  "parameterList": [
    {"key": "userId", "value": "${targetUserId}"}
  ]
}
```

### 插入数据
```json
{
  "id": "insertResult",
  "databaseName": "businessDB",
  "sql": "INSERT INTO orders (order_code, customer_id, amount, create_time) VALUES (:orderCode, :customerId, :amount, NOW())",
  "sourceType": "customSource",
  "parameterList": [
    {"key": "orderCode", "value": "${orderCode}"},
    {"key": "customerId", "value": "${customerId}"},
    {"key": "amount", "value": "${orderAmount}"}
  ]
}
```

### 批量操作
```json
{
  "id": "batchUpdateResult",
  "databaseName": "mainDB",
  "sql": "UPDATE products SET price = :newPrice WHERE product_id = :productId",
  "sourceType": "dataSet",
  "source": "priceUpdateList"
}
```

### 删除操作
```json
{
  "id": "deleteResult",
  "databaseName": "logDB",
  "sql": "DELETE FROM operation_logs WHERE create_time < :cutoffDate",
  "sourceType": "customSource",
  "parameterList": [
    {"key": "cutoffDate", "value": "${cleanupDate}"}
  ]
}
```

### 复杂更新操作
```json
{
  "id": "complexUpdate",
  "databaseName": "crmDB",
  "sql": "UPDATE customers SET last_visit = :visitTime, visit_count = visit_count + 1 WHERE customer_code = :customerCode AND status = 'active'",
  "sourceType": "dataSet",
  "source": "visitRecords"
}
```

## 批量操作数据格式
当使用dataSet作为参数来源时，数据集应包含多行数据，每行对应一次SQL执行：

```json
[
  {
    "productId": "P001",
    "newPrice": 199.99
  },
  {
    "productId": "P002",
    "newPrice": 299.99
  },
  {
    "productId": "P003",
    "newPrice": 399.99
  }
]
```

## SQL语句示例

### 参数化查询
```sql
-- 使用命名参数
UPDATE users SET
  email = :email,
  phone = :phone,
  update_time = NOW()
WHERE user_code = :userCode

-- 条件删除
DELETE FROM temp_data
WHERE session_id = :sessionId
  AND create_time < :expireTime

-- 批量插入
INSERT INTO user_roles (user_code, role_code, grant_time)
VALUES (:userCode, :roleCode, :grantTime)
```

## 返回值
返回受影响的记录总数，同时会在指定数据集中保存SQL查询信息。

## 连接配置
需要在元数据中预先配置数据库连接信息：

```json
{
  "sourceId": "mainDB",
  "sourceName": "主业务数据库",
  "sourceType": "database",
  "sourceUrl": "jdbc:mysql://localhost:3306/business",
  "username": "db_user",
  "password": "db_password",
  "driverClassName": "com.mysql.cj.jdbc.Driver"
}
```

## 注意事项
1. **连接配置**：必须预先在系统中配置数据库连接信息
2. **SQL类型**：主要用于DML操作（INSERT、UPDATE、DELETE），不建议用于查询
3. **参数化查询**：使用:参数名的方式进行参数绑定，防止SQL注入
4. **批量操作**：使用dataSet可以批量执行相同SQL的多次操作
5. **事务处理**：每次操作都在独立事务中执行
6. **错误处理**：SQL执行错误会中断操作并返回错误信息
7. **权限控制**：需要确保数据库用户有相应的操作权限
8. **性能考虑**：大批量操作时注意数据库性能影响
9. **参数类型**：参数会自动进行类型转换
10. **连接复用**：使用连接池机制，支持并发操作