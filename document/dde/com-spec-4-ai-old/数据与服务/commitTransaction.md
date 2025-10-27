## 事务操作

### 接口参数描述

### 示例json 
```json 
{
	"id":"commitTransactionQXw9fRp1",
	"type":"commitTransaction",
	"x":200,
	"y":580,
	"properties":{
		"id":"commitTransactionQXw9fRp1",
		"type":"commitTransaction",
		"typeName":"事务操作",
		"isSource":false,
		"isBranch":false,
		"processName":"事务操作",
		"exceptionAsError":true,
		"optType":"commit",
		"commitType":"customSubmit",
		"databaseName":[
			"M5jRUEX2SamSy9YYsdWW_g"
		]
	},
	"text":{
		"x":200,
		"y":580,
		"value":"事务操作"
	}
}
```

---

# 事务提交 (TransactionCommitOperation)

## 中文名称
事务提交

## 基本信息
- **类名**: TransactionCommitOperation
- **操作名称**: COMMIT_TRANSACTION
- **包路径**: com.centit.dde.bizopt
- **实现接口**: BizOperation

## 功能描述
用于提交或回滚数据库事务，支持提交当前线程的所有事务或指定数据源的事务。该操作是数据一致性保障的关键组件，确保数据操作的原子性。

## 技术实现
- 基于AbstractSourceConnectThreadHolder进行事务管理
- 支持多数据源事务控制
- 使用线程本地存储管理数据库连接
- 集成元数据服务获取数据源信息

## 参数说明

### 输入参数
| 参数名 | 类型 | 必填 | 描述 | 默认值 |
|--------|------|------|------|--------|
| databaseName | JSONArray | 否 | 数据库代码数组，指定要操作的数据源 | 无（所有数据源） |
| optType | String | 否 | 操作类型：commit（提交）或rollback（回滚） | commit |

### 操作类型说明
- **commit**: 提交事务，使所有更改永久生效
- **rollback**: 回滚事务，撤销所有未提交的更改

### 输出结果
- 成功时返回操作的数据源数量
- 无指定数据源时提交所有数据源并返回1

## 使用示例

### 提交所有数据源事务
```json
{
    "optType": "commit"
}
```

### 提交指定数据源事务
```json
{
    "databaseName": ["db1", "db2", "db3"],
    "optType": "commit"
}
```

### 回滚所有数据源事务
```json
{
    "optType": "rollback"
}
```

### 回滚指定数据源事务
```json
{
    "databaseName": ["db1"],
    "optType": "rollback"
}
```

## 使用场景

### 批量数据操作后提交
```json
{
    "databaseName": ["userDB", "logDB"],
    "optType": "commit"
}
```

### 数据处理失败后回滚
```json
{
    "databaseName": ["mainDB"],
    "optType": "rollback"
}
```

### 跨多数据源操作提交
```json
{
    "databaseName": ["sourceDB", "targetDB", "auditDB"],
    "optType": "commit"
}
```

## 注意事项

1. **事务一致性**: 提交前确保所有相关数据操作已完成
2. **异常处理**: 建议在捕获异常时调用rollback操作
3. **连接管理**: 操作不会移除数据库连接，连接仍可继续使用
4. **线程安全**: 事务操作基于线程本地存储，线程间相互独立
5. **数据源验证**: 指定的数据源代码必须在元数据服务中存在
6. **性能考虑**: 及时提交事务可以释放数据库锁资源

## 事务管理最佳实践

### 正常流程
```json
// 1. 执行数据操作
// 2. 验证数据完整性
// 3. 提交事务
{
    "optType": "commit"
}
```

### 异常处理流程
```json
// 1. 检测到异常或数据不一致
// 2. 回滚事务
{
    "optType": "rollback"
}
```

### 分阶段提交
```json
// 阶段1：提交核心数据
{
    "databaseName": ["coreDB"],
    "optType": "commit"
}
// 阶段2：提交日志数据
{
    "databaseName": ["logDB"],
    "optType": "commit"
}
```

## 错误处理

- **数据源不存在**: 指定的数据库代码在元数据中找不到
- **事务异常**: 数据库事务提交或回滚失败
- **连接异常**: 数据库连接不可用或已关闭
- **权限异常**: 用户无权限执行事务操作

## 依赖项
- Centit元数据服务(SourceInfoMetadata)
- 数据源连接线程持有者(AbstractSourceConnectThreadHolder)
- 数据源信息实体(ResourceInfo)

## 相关操作
- RunSqlOperation: SQL执行操作
- PersistenceDBOperation: 数据库持久化操作
- QuerySqlOperation: SQL查询操作

## 技术细节

### 事务隔离级别
- 遵循各数据源配置的隔离级别
- 支持READ_COMMITTED、REPEATABLE_READ等

### 并发控制
- 基于数据库锁机制
- 支持悲观锁和乐观锁策略

### 故障恢复
- 支持事务日志记录
- 异常情况下自动回滚未提交事务
