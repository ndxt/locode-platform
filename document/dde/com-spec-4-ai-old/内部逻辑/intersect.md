## 交集

### 接口参数描述

### 示例json 
```json 
{
	"id":"intersect5WhwYB4L",
	"type":"intersect",
	"x":200,
	"y":2000,
	"properties":{
		"id":"intersect5WhwYB4L",
		"type":"intersect",
		"typeName":"交集",
		"isSource":true,
		"isBranch":false,
		"processName":"交集",
		"exceptionAsError":true,
		"mainDataSet":"metadataQuerysfrpU65L",
		"slaveDataSet":"databasetbFqHazY",
		"unionData":true,
		"primaryFields":[
			{
				"mainField":"accessId",
				"slaveField":"fileCategory"
			},
			{
				"mainField":"createTime",
				"slaveField":"fileCount"
			}
		]
	},
	"text":{
		"x":200,
		"y":2000,
		"value":"交集"
	}
}
```

---

# IntersectDataSetOperation - 数据集交集操作

## 操作名称
数据集交集操作

## 操作键值
`intersect`

## 描述
计算两个数据集交集的操作组件。根据指定的主键字段，找出两个数据集中都存在的记录，支持联合数据选项。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，用于存储交集结果
- **mainDataSet** (string): 主数据集名称
- **slaveDataSet** (string): 从数据集名称
- **unionData** (boolean): 是否联合数据，默认为false
  - `true`: 合并两个数据集的字段
  - `false`: 只保留主数据集的字段

### 主键配置
- **primaryFields** (array): 主键字段映射配置
  - **mainField** (string): 主数据集中的字段名
  - **slaveField** (string): 从数据集中对应的字段名

## 使用示例

### 基本交集操作
```json
{
  "id": "intersectionResult",
  "mainDataSet": "employees",
  "slaveDataSet": "activeUsers",
  "unionData": false,
  "primaryFields": [
    {
      "mainField": "employeeId",
      "slaveField": "userId"
    }
  ]
}
```

### 多字段主键交集
```json
{
  "id": "intersectionResult",
  "mainDataSet": "orders",
  "slaveDataSet": "payments",
  "unionData": true,
  "primaryFields": [
    {
      "mainField": "orderId",
      "slaveField": "orderNo"
    },
    {
      "mainField": "customerId",
      "slaveField": "clientId"
    }
  ]
}
```

### 联合数据交集
```json
{
  "id": "mergedResult",
  "mainDataSet": "products",
  "slaveDataSet": "inventory",
  "unionData": true,
  "primaryFields": [
    {
      "mainField": "productCode",
      "slaveField": "itemCode"
    }
  ]
}
```

## 返回值
返回交集操作的结果。
- 成功时返回交集数据集的记录数量
- 如果结果为空或null，返回0
- 失败时返回错误信息

## 数据处理逻辑
1. **字段匹配**: 根据primaryFields配置进行字段映射
2. **记录比较**: 比较主键字段值是否相等
3. **结果生成**:
   - `unionData=false`: 只包含主数据集的字段
   - `unionData=true`: 包含两个数据集的所有字段（重名字段以主数据集为准）

## 使用场景
- **用户权限验证**: 员工表与激活用户表的交集
- **订单匹配**: 订单表与支付表的交集
- **库存对比**: 产品表与库存表的交集
- **数据去重**: 多个来源数据的交集分析

## 注意事项
1. 两个数据集都必须存在，否则操作失败
2. 主键字段在对应数据集中必须存在
3. 支持多字段组合主键进行匹配
4. unionData选项影响结果数据集的字段结构
5. 交集操作的性能与数据集大小相关
6. 主键字段值的比较是精确匹配（区分大小写）