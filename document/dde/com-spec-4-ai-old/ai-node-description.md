# AI Node JavaScript Function Documentation

本文档提供低代码平台所有 AI 节点的 JavaScript 函数完整文档。这些函数按功能分类组织，提供数据处理、服务集成、工作流管理和文件操作等能力。

## 目录

- [API 信息配置](#api-信息配置)
- [内部逻辑 (Internal Logic)](#内部逻辑-internal-logic)
- [数据与服务 (Data & Services)](#数据与服务-data--services)
- [平台数据与服务 (Platform Data & Services)](#平台数据与服务-platform-data--services)
- [工作流引擎 (Workflow Engine)](#工作流引擎-workflow-engine)
- [文件操作 (File Operations)](#文件操作-file-operations)

---

## API 信息配置

### api-info

```javascript
/**
 * 接口API基本信息配置
 * @param {string} *optCode - 操作代码
 * @param {string} *optId - 操作ID
 * @param {string} *osId - 操作系统ID
 * @param {string} *packetDesc - 接口描述
 * @param {string} *packetId - 接口ID
 * @param {string} *packetName - 接口名称
 * @param {array} *packetParams - 接口参数配置数组，每项包含paramName、paramLabel、paramType、paramDefaultValue等
 * @param {array} packetTag - 接口标签数组
 * @param {string} requestBodyType - 请求体类型，如"file"
 * @param {string} routeUrl - 路由URL
 * @param {string} taskCron - 定时任务cron表达式
 * @param {string} taskType - 任务类型 1:GET 2:POST 3:PUT 4:DELETE 5:kafka 6:定时任务 7:子任务
 * @param {number} logLevel - 日志级别 1:ERROR 2:INFO 3:DEBUG
 * @param {number} bufferFreshPeriod - 缓存刷新周期
 * @param {number} bufferFreshPeriodType - 缓存刷新周期类型
 * @param {string} fallBackLevel - 降级级别
 * @param {boolean} needRollback - 是否需要回滚
 * @param {boolean} isDisable - 是否禁用
 * @param {boolean} isValid - 是否有效
 * @param {object} exProps - 扩展属性
 * @returns API配置对象
 */
function apiInfo({optCode, optId, osId, packetDesc, packetId, packetName, packetParams, packetTag, requestBodyType, routeUrl, taskCron, taskType, logLevel, bufferFreshPeriod, bufferFreshPeriodType, fallBackLevel, needRollback, isDisable, isValid, exProps}) {}
```

---

## 内部逻辑 (Internal Logic)

### analyse

```javascript
/**
 * 跨行计算
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} *exconfig - 分组字段配置，每项包含groupName
 * @param {array} *sortconfig - 排序字段配置，每项包含order（asc/desc）
 * @param {array} *configfield - 新增字段配置，每项包含columnName、cName、expression
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 跨行计算结果数据集，记录条数等于数据来源数据集的记录条数
 */
function analyse({source, exconfig, sortconfig, configfield, exceptionAsError}) {}
```

### append

```javascript
/**
 * 添加派生字段
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} *config - 派生字段配置，每项包含columnName、cName、expression
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 不生成新的数据集，会更改数据源数据集，在原数据集中添加新字段
 */
function append({source, config, exceptionAsError}) {}
```

### assignment

```javascript
/**
 * 数据赋值操作，用于在不同数据集之间进行数据复制、属性设置、追加和合并等操作
 * @param {string} *target - 赋值目标数据集名称
 * @param {string} *source - 数据来源数据集名称
 * @param {string} assignType - 赋值类型：assign(直接赋值)、property(对属性赋值)、append(追加元素)、merge(合并属性)，默认为assign
 * @param {string} formula - 取值表达式，默认为"."表示取全部数据
 * @param {string} attributeName - 属性名称，当assignType为property时必填，支持嵌套属性路径
 * @returns {number} 返回处理的数据记录数量
 */
function assignment({target, source, assignType, formula, attributeName}) {}
```

### builtIn

```javascript
/**
 * 内置操作工具类，提供数据处理流程中常用的基础操作功能
 * @param {string} *source - 源数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {array} config - 操作配置，包含columnName和expression的映射配置
 * @param {string} operationType - 操作类型：map(数据映射)、append(数据追加)、filter(数据过滤)、sort(数据排序)、group(数据分组)等
 * @param {string} condition - 过滤条件表达式（当operationType为filter时）
 * @param {array} orderBy - 排序配置（当operationType为sort时）
 * @returns {number} 返回处理的数据记录数量
 */
function builtInOperation({source, id, config, operationType, condition, orderBy}) {}
```

### check

```javascript
/**
 * 数据校验操作，用于对数据集进行规则校验，确保数据质量和完整性
 * @param {string} *source - 要校验的源数据集名称
 * @param {array} *checkRuleMsg - 校验规则配置数组，每项包含ruleId、ruleName、checkRule、ruleDesc、errorMessage
 * @returns {object} 返回校验结果，包含校验通过的记录数和校验失败的详细信息
 */
function check({source, checkRuleMsg}) {}
```

### clear

```javascript
/**
 * 清空指定数据集的数据内容，用于释放内存或重置数据状态
 * @param {string|array} *source - 要清空的数据集名称，可以是单个数据集名称或数据集名称数组
 * @returns {number} 返回清空的数据集数量
 */
function clear({source}) {}
```

### compareSource

```javascript
/**
 * 对象比较操作，用于比较两个数据集或对象的差异
 * @param {string} *leftSource - 左数据集名称
 * @param {string} *rightSource - 右数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {array} compareFields - 比较字段列表
 * @param {string} compareType - 比较类型：equal(相等比较)、diff(差异比较)、deep(深度比较)，默认equal
 * @param {boolean} ignoreCase - 是否忽略大小写，默认false
 * @returns {object} 返回比较结果，包含相同、不同和新增的记录
 */
function objectCompare({leftSource, rightSource, id, compareFields, compareType, ignoreCase}) {}
```

### cross

```javascript
/**
 * 交叉制表（行转列）
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} *RowField - 行字段配置，每项包含primaryKey1
 * @param {array} *ColumnsField - 列字段配置，每项包含primaryKey2
 * @param {string} concatStr - 列头连接符，默认为"_"
 * @param {boolean} isOldField - 是否保留旧字段名称
 * @param {number} statisticalType - 统计方式，是否追加统计列
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 转换后的交叉制表数据集
 */
function cross({source, RowField, ColumnsField, concatStr, isOldField, statisticalType, exceptionAsError}) {}
```

### decipher

```javascript
/**
 * 数据解密操作，支持多种解密算法和模式
 * @param {string} *source - 源数据集名称，包含需要解密的数据
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *algorithm - 解密算法：AES、DES、3DES、RSA、SM4、BASE64
 * @param {string} *key - 解密密钥
 * @param {string} mode - 加密模式：ECB、CBC、CFB、OFB
 * @param {string} padding - 填充方式：PKCS5Padding、PKCS7Padding、NoPadding
 * @param {string} iv - 初始化向量（CBC模式需要）
 * @param {string} charset - 字符编码，默认UTF-8
 * @returns {number} 返回解密处理的数据记录数量
 */
function decipher({source, id, algorithm, key, mode, padding, iv, charset}) {}
```

### defineJsonData

```javascript
/**
 * 创建和定义JSON格式数据，用于生成静态或动态的JSON数据结构
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {object|array} jsonData - 要定义的JSON数据
 * @param {string} jsonTemplate - JSON模板字符串
 * @param {string} dataSource - 数据源引用
 * @param {object} variables - 模板变量
 * @param {boolean} useTemplate - 是否使用模板模式，默认false
 * @returns {number} 返回生成的JSON数据记录数量
 */
function defineJsonData({id, jsonData, jsonTemplate, dataSource, variables, useTemplate}) {}
```

### desensitize

```javascript
/**
 * 数据脱敏
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} *fieldOptList - 脱敏字段列表，每项包含columnName、desensitizeOpt（脱敏类型：chineseName、idCard、phone、address、email、bankCard、account、password）
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 不生成新的数据集，会修改原始数据中的敏感数据
 */
function desensitize({source, fieldOptList, exceptionAsError}) {}
```

### encrypt

```javascript
/**
 * 数据加密操作，支持多种加密算法和模式，用于对敏感数据进行加密保护
 * @param {string} *source - 源数据集名称，包含需要加密的数据
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *algorithm - 加密算法：AES、DES、3DES、RSA、SM4、BASE64
 * @param {string} *key - 加密密钥
 * @param {string} mode - 加密模式：ECB、CBC、CFB、OFB
 * @param {string} padding - 填充方式：PKCS5Padding、PKCS7Padding、NoPadding
 * @param {string} iv - 初始化向量（CBC模式需要）
 * @param {string} charset - 字符编码，默认UTF-8
 * @returns {number} 返回加密处理的数据记录数量
 */
function encrypt({source, id, algorithm, key, mode, padding, iv, charset}) {}
```

### filter

```javascript
/**
 * 数据过滤
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} *configfield - 过滤条件配置，每项包含paramValidateRegex（条件表达式）、cName、dataType、isStatData
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 返回过滤后的新数据集，是数据源的子集
 */
function filter({source, configfield, exceptionAsError}) {}
```

### intersect

```javascript
/**
 * 数据集交集操作，计算多个数据集的交集
 * @param {string} *target - 目标数据集名称
 * @param {array} *sources - 源数据集名称列表
 * @param {array} compareFields - 比较字段列表，用于判断记录是否相同
 * @param {string} intersectType - 交集类型：inner(内交集)、outer(外交集)，默认inner
 * @returns {number} 返回交集中的记录数量
 */
function intersectDataSet({target, sources, compareFields, intersectType}) {}
```

### join

```javascript
/**
 * 数据集连接操作，用于关联多个数据集
 * @param {string} *target - 目标数据集名称
 * @param {string} *leftSource - 左数据集名称
 * @param {string} *rightSource - 右数据集名称
 * @param {string} joinType - 连接类型：inner(内连接)、left(左连接)、right(右连接)、full(全连接)，默认inner
 * @param {array} *joinConditions - 连接条件，包含left和right字段对应关系
 * @param {array} selectFields - 选择字段列表
 * @returns {number} 返回连接后的记录数量
 */
function joinData({target, leftSource, rightSource, joinType, joinConditions, selectFields}) {}
```

### js

```javascript
/**
 * 执行内部脚本，支持JavaScript和Python脚本对业务模型进行自定义处理
 * @param {string} *valuejs - 脚本代码内容，必须包含runOpt(bizModel)函数
 * @param {string} id - 目标数据集名称，默认为"js"
 * @param {string} scriptType - 脚本类型：js(JavaScript)、python(Python)，默认js
 * @returns {object} 返回脚本执行结果
 */
function js({valuejs, id, scriptType}) {}
```

### map

```javascript
/**
 * 字段映射
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} *config - 字段映射配置，每项包含columnName、expression、dataType、isStatData
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 返回映射生成的新数据集，数据条目数量与数据源一致
 */
function map({source, config, exceptionAsError}) {}
```

### minus

```javascript
/**
 * 数据集差集操作，计算数据集的差集（从第一个数据集中减去其他数据集的数据）
 * @param {string} *target - 目标数据集名称
 * @param {string} *leftSource - 左数据集名称（被减数）
 * @param {array} *rightSources - 右数据集名称列表（减数）
 * @param {array} compareFields - 比较字段列表，用于判断记录是否相同
 * @returns {number} 返回差集中的记录数量
 */
function minusDataSet({target, leftSource, rightSources, compareFields}) {}
```

### signature

```javascript
/**
 * 数字签名验证操作，用于验证数字签名的有效性
 * @param {string} *source - 源数据集名称，包含待验证的签名数据
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *algorithm - 签名算法：RSA、DSA、ECDSA
 * @param {string} *publicKey - 公钥内容或公钥文件路径
 * @param {string} signatureField - 签名字段名
 * @param {string} dataField - 原始数据字段名
 * @param {string} encoding - 字符编码，默认UTF-8
 * @returns {boolean} 返回签名验证结果
 */
function signatureVerify({source, id, algorithm, publicKey, signatureField, dataField, encoding}) {}
```

### sort

```javascript
/**
 * 数据排序
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} *config - 排序字段配置，每项包含columnName、orderBy（asc/desc）
 * @param {boolean} nullAsFist - 空值排在前面
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 不生成新的数据集，只对数据来源内部的数据进行排序
 */
function sort({source, config, nullAsFist, exceptionAsError}) {}
```

### sortAsTree

```javascript
/**
 * 树形排序（深度优先排序）
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {string} *parentExpress - 父级字段表达式
 * @param {string} *childExpress - 子级字段表达式
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 不返回新数据集，对数据来源中的数据列表进行深度优先树形排序
 */
function sortAsTree({source, parentExpress, childExpress, exceptionAsError}) {}
```

### stat

```javascript
/**
 * 分组统计
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} exconfig - 分组字段配置，每项包含columnName
 * @param {array} *config - 统计方式配置，每项包含columnName、cName、statType（min、max、mean、sum、sumSq、sumLog、prod、geometricMean、variance、concat、gather、count）
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 返回统计结果数据集
 */
function stat({source, exconfig, config, exceptionAsError}) {}
```

### toTree

```javascript
/**
 * 创建树形对象
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {string} *parentExpress - 父级字段表达式
 * @param {string} *childExpress - 子级字段表达式
 * @param {string} childrenFiled - 子属性名称，默认为"children"
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 返回树形结构数据集，如果没有root则返回树林（多个树的列表）
 */
function toTree({source, parentExpress, childExpress, childrenFiled, exceptionAsError}) {}
```

### union

```javascript
/**
 * 上下合并（数据集合并）
 * @param {string} *source1 - 待合并数据①，第一个数据集
 * @param {string} *source2 - 待合并数据②，第二个数据集
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 生成一个新的数据集，将两个数据集中的数据合并到一起
 */
function union({source1, source2, exceptionAsError}) {}
```

---

## 数据与服务 (Data & Services)

### commitTransaction

```javascript
/**
 * 事务提交操作，用于提交数据库事务
 * @param {string} transactionId - 事务ID，不填则提交当前事务
 * @param {boolean} rollbackOnError - 发生错误时是否回滚，默认true
 * @returns {boolean} 返回事务提交是否成功
 */
function transactionCommit({transactionId, rollbackOnError}) {}
```

### database

```javascript
/**
 * SQL数据库查询操作，用于执行SQL查询语句，从数据库中检索数据
 * @param {string} *sql - SQL查询语句
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} dataSource - 数据源名称
 * @param {number} fetchSize - 每次获取记录数，默认1000
 * @param {string} driverClassName - 数据库驱动类名
 * @param {string} url - 数据库连接URL
 * @param {string} username - 用户名
 * @param {string} password - 密码
 * @returns {array} 返回查询结果数据列表
 */
function database({sql, id, dataSource, fetchSize, driverClassName, url, username, password}) {}
```

### esQuery

```javascript
/**
 * Elasticsearch数据查询操作，用于从Elasticsearch集群中查询和检索数据
 * @param {string} *indexName - 索引名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} queryType - 查询类型，默认search
 * @param {object} query - 查询条件（DSL格式）
 * @param {array} sort - 排序条件
 * @param {number} from - 起始位置，默认0
 * @param {number} size - 返回记录数，默认10
 * @param {array} fields - 返回字段列表
 * @returns {array} 返回查询结果数据列表
 */
function esQuery({indexName, id, queryType, query, sort, from, size, fields}) {}
```

### esWrite

```javascript
/**
 * Elasticsearch数据写入操作，用于向Elasticsearch集群中插入、更新或删除数据
 * @param {string} *source - 源数据集名称
 * @param {string} *indexName - 索引名称
 * @param {string} operation - 操作类型：index(插入或更新文档)、create(创建新文档)、update(更新现有文档)、delete(删除文档)，默认index
 * @param {string} idField - 文档ID字段名，默认为"id"
 * @param {string} docType - 文档类型（ES7+已废弃）
 * @returns {number} 返回处理的文档数量
 */
function esWrite({source, indexName, operation, idField, docType}) {}
```

### http

```javascript
/**
 * HTTP服务调用操作，用于调用REST API、Web服务和HTTP接口
 * @param {string} *url - 请求URL
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} method - HTTP方法：GET、POST、PUT、DELETE、PATCH、HEAD、OPTIONS，默认GET
 * @param {string} requestType - 请求类型：json、form、multipart、xml、text，默认json
 * @param {object} headers - 请求头
 * @param {object} params - URL参数
 * @param {object} body - 请求体数据
 * @returns {object} 返回HTTP响应数据
 */
function http({url, id, method, requestType, headers, params, body}) {}
```

### kafkaSCZ

```javascript
/**
 * Kafka生产者操作，向Kafka主题发送消息数据
 * @param {string} *source - 源数据集名称，包含要发送的消息数据
 * @param {string} *databaseId - Kafka服务配置ID
 * @param {string} *topic - Kafka主题名称
 * @param {string} keyField - 消息键字段名
 * @param {string} valueField - 消息值字段名
 * @param {number} partition - 指定分区号
 * @param {boolean} async - 是否异步发送，默认false
 * @returns {number} 返回发送的消息数量
 */
function kafkaProducer({source, databaseId, topic, keyField, valueField, partition, async}) {}
```

### kafkaXF

```javascript
/**
 * Kafka消费者操作，从Kafka主题中消费消息数据
 * @param {string} *databaseId - Kafka服务配置ID
 * @param {string} *topic - Kafka主题名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} groupId - 消费者组ID
 * @param {number} timeout - 消费超时时间（毫秒），默认5000
 * @param {number} maxRecords - 最大消费记录数，默认100
 * @param {string} offsetReset - 偏移量重置策略：earliest、latest，默认latest
 * @returns {array} 返回消费到的消息列表
 */
function kafkaConsumer({databaseId, topic, id, groupId, timeout, maxRecords, offsetReset}) {}
```

### metadata

```javascript
/**
 * 元数据操作，用于管理和操作系统元数据信息
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} operation - 操作类型：query(查询)、create(创建)、update(更新)、delete(删除)
 * @param {string} metadataType - 元数据类型：table(数据表)、field(字段)、service(服务)、datasource(数据源)
 * @param {object} metadata - 元数据对象
 * @param {object} queryCondition - 查询条件
 * @returns {object} 返回元数据操作结果
 */
function metadata({id, operation, metadataType, metadata, queryCondition}) {}
```

### metadataQuery

```javascript
/**
 * 元数据查询操作，用于查询系统中的元数据信息
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *queryType - 查询类型：table(数据表)、field(字段)、service(服务)、datasource(数据源)
 * @param {object} queryCondition - 查询条件
 * @param {string} catalogCode - 目录代码
 * @param {string} schemaName - 模式名称
 * @param {string} tableName - 表名
 * @returns {array} 返回查询到的元数据列表
 */
function metadataQuery({id, queryType, queryCondition, catalogCode, schemaName, tableName}) {}
```

### metadataUpdate

```javascript
/**
 * 元数据更新操作，用于更新系统中的元数据信息
 * @param {string} *metadataId - 元数据ID
 * @param {object} *updateData - 更新数据对象
 * @param {string} updateType - 更新类型：replace(替换)、merge(合并)，默认merge
 * @param {boolean} validateData - 是否验证数据，默认true
 * @returns {boolean} 返回更新是否成功
 */
function metadataUpdate({metadataId, updateData, updateType, validateData}) {}
```

### persistence

```javascript
/**
 * 数据库持久化操作，用于将数据集数据保存到数据库中
 * @param {string} *source - 源数据集名称
 * @param {string} *databaseName - 数据库连接标识
 * @param {string} *tableName - 目标表名
 * @param {string} operationType - 操作类型：insert(插入)、update(更新)、delete(删除)、merge(合并)，默认insert
 * @param {array} keyFields - 主键字段列表（update和delete操作必填）
 * @param {object} fieldMapping - 字段映射配置
 * @param {boolean} truncateFirst - 是否先清空表数据，默认false
 * @param {number} batchSize - 批处理大小，默认1000
 * @returns {number} 返回处理的记录数量
 */
function persistenceDatabase({source, databaseName, tableName, operationType, keyFields, fieldMapping, truncateFirst, batchSize}) {}
```

### redisRead

```javascript
/**
 * Redis数据读取操作，从Redis中读取数据到数据集
 * @param {string} *redisService - Redis服务配置ID
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *key - Redis键名
 * @param {string} operation - 操作类型：get(获取字符串)、hgetall(获取哈希)、lrange(获取列表)、smembers(获取集合)，默认get
 * @param {number} start - 列表操作的起始索引
 * @param {number} end - 列表操作的结束索引
 * @returns {object} 返回从Redis读取的数据
 */
function redisRead({redisService, id, key, operation, start, end}) {}
```

### redisWrite

```javascript
/**
 * Redis数据写入操作，将数据集数据写入Redis
 * @param {string} *source - 源数据集名称
 * @param {string} *redisService - Redis服务配置ID
 * @param {string} *key - Redis键名
 * @param {string} operation - 操作类型：set(设置字符串)、hset(设置哈希)、lpush(列表左推入)、sadd(集合添加)，默认set
 * @param {number} expire - 过期时间（秒），0表示不过期
 * @param {string} valueField - 值字段名（从数据集中获取值）
 * @returns {number} 返回写入的记录数量
 */
function redisWrite({source, redisService, key, operation, expire, valueField}) {}
```

### sqlS

```javascript
/**
 * 执行SQL语句
 * @param {string} *databaseName - 数据库连接标识
 * @param {string} *sql - 要执行的SQL语句，支持命名参数格式(:paramName)
 * @param {string} sourceType - 参数来源类型，可选值：customSource(自定义参数)、dataSet(数据集参数，支持批量操作)
 * @param {string} source - 源数据集名称，当sourceType为dataSet时必填
 * @param {array} parameterList - 自定义参数列表，当sourceType为customSource时必填，格式：[{key: '参数名', value: '参数值'}]
 * @returns {number} 返回受影响的记录总数
 */
function executeSQL({databaseName, sql, sourceType, source, parameterList}) {}
```

---

## 平台数据与服务 (Platform Data & Services)

### dictionary

```javascript
/**
 * 数据字典查询和操作，用于获取系统中的数据字典信息
 * @param {string} *id - 目标数据集名称
 * @param {string} catalogCode - 字典类别代码
 * @param {string} fieldCode - 字典字段代码
 * @param {object} extraCondition - 额外查询条件
 * @param {boolean} includeSubItems - 是否包含子项，默认为true
 * @param {boolean} orderByCode - 是否按代码排序，默认为true
 * @param {string} lang - 语言代码，用于多语言支持
 * @returns {array} 返回字典数据列表
 */
function dictionary({id, catalogCode, fieldCode, extraCondition, includeSubItems, orderByCode, lang}) {}
```

### logRead

```javascript
/**
 * 操作日志查询，用于查询操作执行的历史日志
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} logLevel - 日志级别过滤：DEBUG、INFO、WARN、ERROR
 * @param {string} startTime - 开始时间
 * @param {string} endTime - 结束时间
 * @param {string} operationType - 操作类型过滤
 * @param {string} userCode - 用户代码过滤
 * @param {number} pageSize - 每页记录数，默认100
 * @param {number} pageNo - 页号，默认1
 * @returns {array} 返回查询到的日志记录列表
 */
function optLogQuery({id, logLevel, startTime, endTime, operationType, userCode, pageSize, pageNo}) {}
```

### logWrite

```javascript
/**
 * 操作日志记录，用于记录操作执行的日志信息
 * @param {string} logLevel - 日志级别：DEBUG、INFO、WARN、ERROR，默认INFO
 * @param {string} *message - 日志消息
 * @param {string} operationType - 操作类型
 * @param {object} logData - 日志数据对象
 * @param {string} userCode - 操作用户代码
 * @returns {boolean} 返回日志记录是否成功
 */
function optLog({logLevel, message, operationType, logData, userCode}) {}
```

### msgRegister

```javascript
/**
 * 序列号生成器（消息服务注册器）
 * @param {string} method - 获取方式：1=直接生成 2=预览
 * @param {string} *codeCode - 类别代码，序列号的名称
 * @param {string} *owner - 归属人或机构，与类别代码一起构成序列号的生成空间
 * @param {string} period - 循环周期：年/月/日/周/无，按照周期循环生成
 * @param {string} baseDate - 指定的基准时间，循环序列号对应的基准时间
 * @param {string} noField - 流水号字段，返回结果中表示流水号的字段名
 * @param {string} template - 流水号模板，字符串模板，可引用BizModel中的数据和参数
 * @returns 返回包含序列号信息的JSON对象，包括no、owner、codeCode、baseDate、lsh等字段
 */
function msgRegister({method, codeCode, owner, period, baseDate, noField, template}) {}
```

### msgSend

```javascript
/**
 * 邮件发送操作，用于发送电子邮件
 * @param {string} *sendType - 发送类型，通常为"M"表示邮件
 * @param {array} *recipients - 收件人列表，邮箱地址数组
 * @param {string} *subject - 邮件主题
 * @param {string} *content - 邮件内容
 * @param {array} cc - 抄送人列表
 * @param {array} bcc - 密送人列表
 * @param {array} attachments - 附件列表
 * @param {string} contentType - 内容类型：text、html，默认text
 * @param {string} sender - 发件人邮箱
 * @returns {boolean} 返回邮件发送是否成功
 */
function mail({sendType, recipients, subject, content, cc, bcc, attachments, contentType, sender}) {}
```

### optflow

```javascript
/**
 * 操作流水号生成操作，用于生成唯一的序列号
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *sequenceCode - 序列号代码
 * @param {string} format - 序列号格式，支持占位符如{yyyy}{MM}{dd}{序号}
 * @param {number} increment - 增量值，默认1
 * @param {number} resetCycle - 重置周期：1(每日)、2(每月)、3(每年)、0(不重置)，默认0
 * @returns {string} 返回生成的序列号
 */
function optflowSerialNumber({id, sequenceCode, format, increment, resetCycle}) {}
```

### session

```javascript
/**
 * 会话数据操作，用于管理用户会话中的数据
 * @param {string} operation - 操作类型：get(获取)、set(设置)、remove(删除)、clear(清空)
 * @param {string} key - 数据键名
 * @param {object} value - 数据值（设置操作时必填）
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @returns {object} 返回会话数据操作结果
 */
function sessionData({operation, key, value, id}) {}
```

### unit

```javascript
/**
 * 机构过滤操作，用于根据机构权限过滤数据
 * @param {string} *source - 源数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} unitField - 机构字段名，默认为"unitCode"
 * @param {string} userCode - 用户代码，默认为当前用户
 * @param {boolean} includeSubUnits - 是否包含下级机构，默认true
 * @param {array} excludeUnits - 排除的机构代码列表
 * @returns {number} 返回过滤后的记录数量
 */
function unitFilter({source, id, unitField, userCode, includeSubUnits, excludeUnits}) {}
```

### user

```javascript
/**
 * 用户过滤操作，用于根据用户权限过滤数据
 * @param {string} *source - 源数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} userField - 用户字段名，默认为"userCode"
 * @param {string} userCode - 用户代码，默认为当前用户
 * @param {array} roleFilter - 角色过滤列表
 * @param {string} filterType - 过滤类型：include(包含)、exclude(排除)，默认include
 * @returns {number} 返回过滤后的记录数量
 */
function userFilter({source, id, userField, userCode, roleFilter, filterType}) {}
```

### workday

```javascript
/**
 * 工作日计算操作，用于计算工作日相关的日期
 * @param {string} startDate - 开始日期
 * @param {number} workDays - 工作日天数
 * @param {string} operation - 操作类型：add(增加工作日)、subtract(减去工作日)、count(计算工作日数量)、check(检查是否为工作日)
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {array} holidays - 节假日列表
 * @param {array} workingDays - 工作日列表（1-7，周一到周日），默认[1,2,3,4,5]
 * @returns {string|number|boolean} 根据操作类型返回日期、天数或布尔值
 */
function workDay({startDate, workDays, operation, id, holidays, workingDays}) {}
```

---

## 工作流引擎 (Workflow Engine)

### createWorkflow

```javascript
/**
 * 创建工作流实例，用于启动业务流程
 * @param {string} *workflowCode - 工作流代码
 * @param {string} flowInstDesc - 流程实例描述
 * @param {string} unitCode - 单位代码
 * @param {string} userCode - 用户代码
 * @param {object} flowParams - 流程参数对象，包含title、priority、deadline、businessKey、variables等
 * @returns {string} 返回创建的工作流实例ID
 */
function createWorkflow({workflowCode, flowInstDesc, unitCode, userCode, flowParams}) {}
```

### deleteWorkflow

```javascript
/**
 * 删除工作流实例，用于终止或删除指定的工作流实例
 * @param {string} *flowInstId - 工作流实例ID
 * @param {string} deleteType - 删除类型：terminate(终止流程)、delete(物理删除)、suspend(挂起流程)
 * @param {string} reason - 删除原因
 * @param {string} userCode - 操作用户代码
 * @param {boolean} forceDelete - 强制删除，默认false
 * @param {boolean} checkPermission - 检查权限，默认true
 * @returns {boolean} 返回删除操作是否成功
 */
function deleteWorkflow({flowInstId, deleteType, reason, userCode, forceDelete, checkPermission}) {}
```

### flowTeamVar

```javascript
/**
 * 工作流团队和变量管理操作，用于管理工作流的参与人员和流程变量
 * @param {string} *flowInstId - 工作流实例ID
 * @param {string} operation - 操作类型：addTeam(添加团队)、removeTeam(移除团队)、setVariable(设置变量)、getVariable(获取变量)
 * @param {array} teamMembers - 团队成员列表
 * @param {string} roleCode - 角色代码
 * @param {object} variables - 流程变量对象
 * @param {string} variableName - 变量名称
 * @param {object} variableValue - 变量值
 * @returns {object} 返回操作结果
 */
function manageFlowTeamAndVar({flowInstId, operation, teamMembers, roleCode, variables, variableName, variableValue}) {}
```

### instNodesWorkFlow

```javascript
/**
 * 工作流实例节点操作，用于获取工作流实例的节点信息
 * @param {string} *flowInstId - 工作流实例ID
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} nodeType - 节点类型过滤：current(当前节点)、completed(已完成节点)、pending(待处理节点)、all(所有节点)
 * @param {boolean} includeHistory - 是否包含历史节点，默认true
 * @returns {array} 返回工作流节点信息列表
 */
function workFlowInstNodes({flowInstId, id, nodeType, includeHistory}) {}
```

### managerWorkflow

```javascript
/**
 * 工作流任务管理操作，用于管理工作流任务的分配和处理
 * @param {string} *flowInstId - 工作流实例ID
 * @param {string} operation - 操作类型：assign(分配任务)、claim(认领任务)、release(释放任务)、delegate(委托任务)、complete(完成任务)
 * @param {string} taskId - 任务ID
 * @param {string} userCode - 用户代码
 * @param {string} assigneeUser - 被分配用户代码
 * @param {string} opinion - 处理意见
 * @param {object} variables - 任务变量
 * @returns {boolean} 返回操作是否成功
 */
function workFlowTaskManager({flowInstId, operation, taskId, userCode, assigneeUser, opinion, variables}) {}
```

### submitWorkflow

```javascript
/**
 * 提交工作流操作，用于提交工作流任务到下一个节点
 * @param {string} *flowInstId - 工作流实例ID
 * @param {string} *nodeInstId - 节点实例ID
 * @param {string} userCode - 操作用户代码
 * @param {string} opinion - 审批意见
 * @param {object} variables - 流程变量
 * @param {array} nextNodes - 下一个节点列表
 * @param {boolean} autoComplete - 是否自动完成，默认false
 * @returns {boolean} 返回提交是否成功
 */
function submitWorkFlow({flowInstId, nodeInstId, userCode, opinion, variables, nextNodes, autoComplete}) {}
```

### userTaskWorkflow

```javascript
/**
 * 工作流用户任务操作，用于查询和处理用户的工作流任务
 * @param {string} userCode - 用户代码，默认为当前用户
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} taskType - 任务类型：todo(待办任务)、done(已办任务)、all(所有任务)，默认todo
 * @param {string} workflowCode - 工作流代码过滤
 * @param {number} pageSize - 每页记录数，默认10
 * @param {number} pageNo - 页号，默认1
 * @returns {array} 返回用户工作流任务列表
 */
function workFlowUserTask({userCode, id, taskType, workflowCode, pageSize, pageNo}) {}
```

---

## 文件操作 (File Operations)

### SSD

```javascript
/**
 * 文档报告生成操作，用于根据模板和数据生成各种格式的报告文档
 * @param {string} *source - 数据源名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} templateId - 模板ID
 * @param {string} templatePath - 模板文件路径
 * @param {string} outputFormat - 输出格式：DOC、DOCX、PDF、HTML
 * @param {object} templateData - 模板数据
 * @param {string} templateType - 模板类型：freemarker、velocity、word
 * @param {string} encoding - 文件编码，默认UTF-8
 * @param {string} fileName - 输出文件名
 * @param {object} watermark - 水印设置
 * @param {object} pageSettings - 页面设置
 * @returns File文件对象
 */
function SSD({source, id, templateId, templatePath, outputFormat, templateData, templateType, encoding, fileName, watermark, pageSettings}) {}
```

### csv

```javascript
/**
 * CSV文件读取操作，用于读取CSV格式文件的数据到数据集中
 * @param {string} *source - 源文件数据集名称或文件路径
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} delimiter - 分隔符，默认为逗号","
 * @param {string} encoding - 文件编码，默认UTF-8
 * @param {boolean} hasHeader - 是否包含表头，默认true
 * @param {number} skipLines - 跳过的行数，默认0
 * @param {array} columnNames - 列名数组（当hasHeader为false时使用）
 * @returns {array} 返回读取的CSV数据列表
 */
function readCsv({source, id, delimiter, encoding, hasHeader, skipLines, columnNames}) {}
```

### docToPdf

```javascript
/**
 * 将各种格式的文档转换为PDF格式
 * @param {string} *source - 源文档数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} sourceFormat - 源文档格式：auto、doc、docx、xls、xlsx、ppt、pptx，默认auto
 * @param {string} quality - 转换质量：high、medium、low，默认medium
 * @param {string} pageRange - 页面范围，如"1-10"或"1,3,5"
 * @param {string} password - 源文档密码（如果有）
 * @param {object} watermark - 水印设置
 * @param {object} permissions - PDF权限设置
 * @returns File文件对象
 */
function docToPdf({source, id, sourceFormat, quality, pageRange, password, watermark, permissions}) {}
```

### excel

```javascript
/**
 * Excel文件读取操作，用于读取Excel文件（.xls和.xlsx格式）的数据到数据集中
 * @param {string} *source - 源文件数据集名称或文件路径
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} sheetName - 工作表名称，默认读取第一个工作表
 * @param {number} sheetIndex - 工作表索引，从0开始
 * @param {number} startRow - 起始行号，从0开始，默认0
 * @param {number} endRow - 结束行号，-1表示读取到最后，默认-1
 * @param {number} startCol - 起始列号，从0开始，默认0
 * @param {number} endCol - 结束列号，-1表示读取到最后，默认-1
 * @param {number} headerRow - 表头行号，默认0
 * @returns {array} 返回读取的Excel数据列表
 */
function excel({source, id, sheetName, sheetIndex, startRow, endRow, startCol, endCol, headerRow}) {}
```

### fileDownload

```javascript
/**
 * 文件下载操作，用于从文件服务器或URL下载文件到本地数据集中
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} fileId - 文件ID（从文件服务器下载）
 * @param {string} url - 文件URL地址
 * @param {string} fileName - 指定下载文件名
 * @param {object} headers - HTTP请求头
 * @param {number} timeout - 超时时间（毫秒），默认30000
 * @param {number} retryCount - 重试次数，默认3
 * @param {number} bufferSize - 缓冲区大小，默认8192
 * @returns File文件对象
 */
function fileDownload({id, fileId, url, fileName, headers, timeout, retryCount, bufferSize}) {}
```

### fileUpload

```javascript
/**
 * 文件上传操作，用于将本地文件或数据集中的文件上传到文件服务器或指定位置
 * @param {string} *source - 源文件数据集名称
 * @param {string} uploadPath - 上传路径
 * @param {string} fileName - 上传文件名，可覆盖原文件名
 * @param {boolean} overwrite - 是否覆盖同名文件，默认false
 * @param {number} chunkSize - 分块大小（字节），默认1048576（1MB）
 * @param {number} timeout - 超时时间（毫秒），默认60000
 * @param {number} retryCount - 重试次数，默认3
 * @param {boolean} compress - 是否压缩，默认false
 * @returns {string} 返回上传后的文件ID或路径
 */
function fileUpload({source, uploadPath, fileName, overwrite, chunkSize, timeout, retryCount, compress}) {}
```

### ftpDownload

```javascript
/**
 * 从FTP服务器下载指定文件
 * @param {string} id - 目标数据集名称，用于存储下载的文件
 * @param {string} *ftpService - FTP服务配置ID，从元数据管理中获取
 * @param {string} filePath - 文件路径，默认为根目录"/"
 * @param {string} *fileName - 要下载的文件名
 * @returns File文件对象
 */
function ftpDownload({id, ftpService, filePath, fileName}) {}
```

### ftpUpload

```javascript
/**
 * 将文件上传到FTP服务器
 * @param {string} source - 源数据集名称，包含要上传的文件，默认为当前模型名称
 * @param {string} *ftpService - FTP服务配置ID，从元数据管理中获取
 * @param {string} filePath - 目标文件路径，默认为根目录"/"
 * @param {string} fileName - 文件名（如果数据集中没有指定）
 * @param {string} fieldName - 文件字段名（从数据集中获取文件）
 * @returns {boolean} 返回上传是否成功
 */
function ftpUpload({source, ftpService, filePath, fileName, fieldName}) {}
```

### generateCsv

```javascript
/**
 * CSV文件写入操作，将数据集数据导出为CSV格式文件
 * @param {string} *source - 源数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} fileName - 输出文件名
 * @param {string} delimiter - 分隔符，默认为逗号","
 * @param {string} encoding - 文件编码，默认UTF-8
 * @param {boolean} includeHeader - 是否包含表头，默认true
 * @param {array} columns - 导出列配置，包含columnName和expression
 * @returns File文件对象
 */
function writeCsv({source, id, fileName, delimiter, encoding, includeHeader, columns}) {}
```

### generateExcel

```javascript
/**
 * 生成Excel文件
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {string} *fileName - 文件名
 * @param {string} *fileType - 文件类型 1: 空白文件 2: 追加数据 3: Excel模板 4: jxls模板
 * @param {array} *config - 列名配置，每项包含columnName和expression 例如：[{columnName: '列名', expression: '表达式'}]，表达式为数据来源里的字段名或表达式。此参数必须要有值才可以正常导出数据。
 * @returns File文件对象
function generateExcel({source, fileName, fileType, config}) {}
```

### generateJson

```javascript
/**
 * 对象文件写入操作，用于将数据序列化并写入到对象文件
 * @param {string} *source - 源数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} fileName - 输出文件名
 * @param {string} objectType - 对象类型：java(Java对象)、json(JSON对象)、xml(XML对象)，默认java
 * @param {string} encoding - 文件编码，默认UTF-8
 * @param {boolean} compress - 是否压缩，默认false
 * @returns File文件对象
 */
function writeObjectFile({source, id, fileName, objectType, encoding, compress}) {}
```

### json

```javascript
/**
 * 对象文件读取操作，用于读取序列化对象文件的数据
 * @param {string} *source - 源文件数据集名称或文件路径
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} objectType - 对象类型：java(Java对象)、json(JSON对象)、xml(XML对象)，默认java
 * @param {string} encoding - 文件编码，默认UTF-8
 * @returns {object} 返回读取的对象数据
 */
function readObjectFile({source, id, objectType, encoding}) {}
```

### mergeFile

```javascript
/**
 * 文件合并操作，将多个文件合并为一个文件
 * @param {array} *sources - 源文件数据集名称列表
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} mergeType - 合并类型：concat(连接)、zip(压缩)、append(追加)，默认concat
 * @param {string} outputFileName - 输出文件名
 * @param {string} separator - 分隔符（用于文本文件合并）
 * @returns File文件对象
 */
function mergeFile({sources, id, mergeType, outputFileName, separator}) {}
```

### ofd

```javascript
/**
 * 原始文件转换成OFD文件格式
 * @param {string} *source - 源文件数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} convertUrl - OFD转换服务URL
 * @param {string} sourceFormat - 源文件格式：doc、docx、xls、xlsx、ppt、pptx、pdf等
 * @param {object} convertOptions - 转换选项配置
 * @returns File文件对象
 */
function ofdConvert({source, id, convertUrl, sourceFormat, convertOptions}) {}
```


```javascript
/**
 * OFD文件预览操作，用于生成OFD文件的预览图像
 * @param {string} *source - 源OFD文件数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *httpUrl - OFD预览服务URL
 * @param {string} outputFormat - 输出格式：png、jpg、pdf，默认png
 * @param {number} pageIndex - 页面索引，从0开始，默认0
 * @param {number} resolution - 分辨率，默认72
 * @returns File文件对象
 */
function ofdPreview({source, id, httpUrl, outputFormat, pageIndex, resolution}) {}
```

### qrCode

```javascript
/**
 * 二维码生成操作，用于生成二维码图片
 * @param {string} *content - 二维码内容
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {number} width - 二维码宽度，默认200
 * @param {number} height - 二维码高度，默认200
 * @param {string} format - 图片格式：PNG、JPG、GIF，默认PNG
 * @param {string} encoding - 字符编码，默认UTF-8
 * @param {object} logoConfig - Logo配置，包含logoPath、logoSize等
 * @returns File文件对象
 */
function qrCode({content, id, width, height, format, encoding, logoConfig}) {}
```

### sqliteIn

```javascript
/**
 * SQLite数据库导入操作，从SQLite数据库文件导入数据
 * @param {string} *source - 源SQLite文件数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *tableName - 源表名
 * @param {string} sql - 自定义SQL查询语句（可选，用于替代tableName）
 * @param {number} pageSize - 分页大小，默认1000
 * @param {object} fieldMapping - 字段映射配置
 * @returns {array} 返回导入的数据列表
 */
function sqliteImport({source, id, tableName, sql, pageSize, fieldMapping}) {}
```

### sqliteOut

```javascript
/**
 * SQLite数据库导出操作，将数据集数据导出到SQLite数据库文件
 * @param {string} *source - 源数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *tableName - 目标表名
 * @param {string} fileName - SQLite文件名，默认自动生成
 * @param {boolean} createTable - 是否创建表，默认true
 * @param {boolean} truncateFirst - 是否先清空表数据，默认false
 * @param {object} fieldMapping - 字段映射配置
 * @returns File文件对象
 */
function sqliteExport({source, id, tableName, fileName, createTable, truncateFirst, fieldMapping}) {}
```

### waterMark

```javascript
/**
 * 为PDF文件和图片文件添加水印
 * @param {string} *source - 源数据集名称，包含要添加水印的文件
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *optType - 操作类型：imageText(为图片添加文字水印)、pdfText(为PDF添加文字水印)、pdfImage(为PDF添加图片水印)
 * @param {string} font - 字体名称，默认为"宋体"
 * @param {string} color - 文字颜色，默认为黑色
 * @param {number} fontSize - 字体大小，默认为14
 * @param {array} textList - 文字信息列表，每项包含text、x、y属性
 * @param {string} watermarkText - 水印文字内容（用于PDF文字水印）
 * @param {string} watermarkImageId - 水印图片文件ID（用于PDF图片水印）
 * @param {number} transparency - 透明度，0-1之间的浮点数
 * @returns {number} 返回处理的文件数量
 */
function waterMark({source, id, optType, font, color, fontSize, textList, watermarkText, watermarkImageId, transparency}) {}
```

### zip

```javascript
/**
 * 文件压缩解压操作，用于压缩和解压缩文件
 * @param {string} *source - 源文件数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *operation - 操作类型：zip(压缩)、unzip(解压缩)
 * @param {string} fileName - 压缩文件名（压缩操作时使用）
 * @param {string} password - 压缩密码（可选）
 * @param {string} extractPath - 解压路径（解压操作时使用）
 * @param {array} includeFiles - 包含的文件列表（压缩时可选）
 * @param {boolean} overwrite - 是否覆盖同名文件，默认false
 * @returns File文件对象或文件列表
 */
function zipUnzip({source, id, operation, fileName, password, extractPath, includeFiles, overwrite}) {}
```

---

## 使用说明

### 参数说明
- **必填参数**: 标记 `*` 的参数为必填参数
- **数据源**: 统一使用数据集名称引用
- **表达式**: 支持 JavaScript 表达式和数据路径引用
- **编码**: 默认使用 UTF-8 编码

### 数据类型
- **string**: 字符串类型
- **number**: 数字类型
- **boolean**: 布尔类型
- **object**: 对象类型
- **array**: 数组类型

### 错误处理
- 使用 `exceptionAsError` 参数控制异常处理
- 函数执行失败时返回错误信息
- 建议在生产环境中启用错误处理

---

*此文档由低代码平台自动生成，包含所有可用的 JavaScript API 函数。*
