## 创建对象

### 接口参数描述

### 示例json 
```json 
{
	"id":"defineJsonData7oRKJqSb",
	"type":"defineJsonData",
	"x":200,
	"y":2600,
	"properties":{
		"id":"defineJsonData7oRKJqSb",
		"type":"defineJsonData",
		"typeName":"创建对象",
		"isSource":true,
		"isBranch":false,
		"processName":"创建对象",
		"exceptionAsError":true,
		"jsonValue":"{\n    jsonTemplate : \"formula-value\",\n    \"@p\" : {\n        \"占位符\" : \"jsonPath\"\n    },\n    \"array\" : {\n        \"#loop\" : {\n            \"repValue\" : \"循环生成对象，这个一般需要多个层次，它会生成一个数组\"\n        }\n    }\n}"
	},
	"text":{
		"x":200,
		"y":2600,
		"value":"创建对象"
	}
}
```

---

# DefineJsonDataOperation - 定义JSON数据操作

## 操作名称
定义JSON数据操作

## 操作键值
`defineJsonData`

## 描述
创建和定义JSON格式数据的操作组件，用于生成静态或动态的JSON数据结构。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，默认为当前模型名称
- **jsonData** (object/array): 要定义的JSON数据
- **jsonTemplate** (string): JSON模板字符串
- **dataSource** (string): 数据源引用

### 模板参数
- **variables** (object): 模板变量
- **useTemplate** (boolean): 是否使用模板模式，默认false

## 使用示例

### 定义静态JSON数据
```json
{
  "id": "staticData",
  "jsonData": {
    "name": "测试用户",
    "age": 25,
    "email": "test@example.com",
    "roles": ["user", "admin"]
  }
}
```

### 定义JSON数组
```json
{
  "id": "userList",
  "jsonData": [
    {
      "id": 1,
      "name": "张三",
      "department": "技术部"
    },
    {
      "id": 2,
      "name": "李四",
      "department": "市场部"
    }
  ]
}
```

### 使用JSON模板
```json
{
  "id": "templateData",
  "useTemplate": true,
  "jsonTemplate": "{\"name\": \"{{userName}}\", \"time\": \"{{currentTime}}\", \"status\": \"{{userStatus}}\"}",
  "variables": {
    "userName": "admin",
    "currentTime": "2024-05-15T10:30:00",
    "userStatus": "active"
  }
}
```

### 复杂嵌套结构
```json
{
  "id": "complexData",
  "jsonData": {
    "user": {
      "profile": {
        "name": "张三",
        "age": 30,
        "address": {
          "province": "北京市",
          "city": "北京市",
          "district": "朝阳区"
        }
      },
      "permissions": [
        {
          "module": "user",
          "actions": ["read", "write"]
        },
        {
          "module": "order",
          "actions": ["read"]
        }
      ]
    }
  }
}
```

### 动态数据引用
```json
{
  "id": "dynamicData",
  "useTemplate": true,
  "jsonTemplate": "{\"userId\": \"{{currentUser.id}}\", \"department\": \"{{currentUser.department}}\", \"timestamp\": \"{{now()}}\"}",
  "dataSource": "currentUserSession"
}
```

## 模板语法

### 变量引用
- **{{variableName}}**: 简单变量引用
- **{{object.property}}**: 对象属性引用
- **{{array[index]}}**: 数组元素引用

### 内置函数
- **{{now()}}**: 当前时间戳
- **{{today()}}**: 今天日期
- **{{uuid()}}**: 生成UUID
- **{{random(min, max)}}**: 生成随机数

### 条件表达式
- **{{#if condition}}...{{/if}}**: 条件判断
- **{{#each items}}...{{/each}}**: 循环遍历

## 返回值
返回定义的JSON数据集，数据结构与定义的JSON结构一致。

## 应用场景
- 创建测试数据
- 定义配置信息
- 构建API响应格式
- 生成报告模板
- 创建初始化数据

## 数据验证
- JSON格式验证
- 模板语法检查
- 变量存在性验证
- 数据类型校验

## 性能优化
- 模板编译缓存
- 大数据分块处理
- 内存使用优化