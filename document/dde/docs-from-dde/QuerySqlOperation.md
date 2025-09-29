# QuerySqlOperation - SQL查询操作

## 操作名称
SQL查询操作

## 操作键值
`database`

## 描述
SQL数据库查询操作组件，用于执行SQL查询语句，从数据库中检索数据。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，默认为当前模型名称
- **sql** (string): SQL查询语句，必填
- **dataSource** (string): 数据源名称
- **fetchSize** (int): 每次获取记录数，默认1000

### 数据库连接参数
- **driverClassName** (string): 数据库驱动类名
- **url** (string): 数据库连接URL
- **username** (string): 用户名
- **password** (string): 密码

### 查询参数
- **parameters** (array): SQL参数值
- **timeout** (int): 查询超时时间（秒），默认30
- **maxRows** (int): 最大返回行数，默认10000

## 使用示例

### 基本查询
```json
{
  "id": "userList",
  "sql": "SELECT * FROM users WHERE status = 'active'",
  "dataSource": "mainDB"
}
```

### 带参数的查询
```json
{
  "id": "filteredUsers",
  "sql": "SELECT * FROM users WHERE department = ? AND create_time >= ?",
  "dataSource": "mainDB",
  "parameters": ["IT", "2024-01-01"]
}
```

### 复杂查询
```json
{
  "id": "salesReport",
  "sql": "SELECT d.name as dept_name, SUM(s.amount) as total_sales, COUNT(s.id) as order_count FROM sales s JOIN departments d ON s.dept_id = d.id WHERE s.sale_date BETWEEN ? AND ? GROUP BY d.id, d.name ORDER BY total_sales DESC",
  "dataSource": "salesDB",
  "parameters": ["2024-01-01", "2024-12-31"],
  "maxRows": 500
}
```

### 分页查询
```json
{
  "id": "pagedData",
  "sql": "SELECT * FROM products WHERE category = ? ORDER BY create_time DESC LIMIT ? OFFSET ?",
  "dataSource": "productDB",
  "parameters": ["electronics", 20, 0],
  "fetchSize": 20
}
```

### 多表关联查询
```json
{
  "id": "userOrders",
  "sql": "SELECT u.username, u.email, o.order_no, o.amount, o.order_date FROM users u INNER JOIN orders o ON u.id = o.user_id WHERE u.status = 'active' AND o.order_date >= ?",
  "dataSource": "mainDB",
  "parameters": ["2024-01-01"],
  "timeout": 60
}
```

## 支持的数据库类型
- **MySQL**: mysql-connector-java
- **PostgreSQL**: postgresql
- **Oracle**: ojdbc
- **SQL Server**: mssql-jdbc
- **SQLite**: sqlite-jdbc
- **H2**: h2database
- **达梦**: dm-jdbc
- **人大金仓**: kingbase

## SQL语句类型
- **SELECT**: 查询数据
- **WITH**: 公用表表达式
- **UNION**: 联合查询
- **子查询**: 嵌套查询
- **存储过程调用**: CALL procedure_name

## 参数绑定
```json
{
  "sql": "SELECT * FROM users WHERE id = ? AND name LIKE ? AND create_time BETWEEN ? AND ?",
  "parameters": [123, "%张%", "2024-01-01", "2024-12-31"]
}
```

## 数据源配置
```json
{
  "dataSourceConfig": {
    "name": "mainDB",
    "driverClassName": "com.mysql.cj.jdbc.Driver",
    "url": "jdbc:mysql://localhost:3306/testdb?useUnicode=true&characterEncoding=utf8",
    "username": "dbuser",
    "password": "dbpass",
    "maxActive": 20,
    "initialSize": 5,
    "maxWait": 60000,
    "testWhileIdle": true,
    "validationQuery": "SELECT 1"
  }
}
```

## 返回值
返回查询结果数据集，包含：
- **列名**: 查询字段列表
- **数据行**: 查询结果记录
- **行数**: 总记录数
- **执行时间**: 查询耗时

## 性能优化
- 使用合适的索引
- 限制返回行数
- 使用分页查询
- 避免SELECT *
- 优化JOIN查询
- 使用查询缓存

## 安全注意事项
- 使用参数化查询防止SQL注入
- 限制查询权限
- 避免返回敏感数据
- 监控查询性能
- 设置超时时间

## 错误处理
- 连接失败
- SQL语法错误
- 权限不足
- 查询超时
- 数据库锁定

## 监控和调试
- 查询执行时间
- 返回记录数
- 错误日志
- 慢查询分析