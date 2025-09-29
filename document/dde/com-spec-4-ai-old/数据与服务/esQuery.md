## 读取Es

### 接口参数描述
/**
* 读取关系数据库，在指定的数据库中执行sql查询语句，并将查询结果作为数据集返回。
* @param {string} *indexType - 数据库ID
* @param {string} *querySQL - 查询语句 SQL，格式可以是 “参数驱动的SQL”
  function esQuery({databaseName, sql}) {}
  */
### 示例json 
```json 
{
	"id":"esQuerytN1OySxk",
	"type":"esQuery",
	"x":200,
	"y":660,
	"properties":{
		"id":"esQuerytN1OySxk",
		"type":"esQuery",
		"typeName":"读取Es",
		"isSource":true,
		"isBranch":false,
		"processName":"读取Es",
		"exceptionAsError":true,
		"indexType":"custom",
		"queryAll":true,
		"optTag":"",
		"unitCode":"",
		"userCode":"",
		"custom":true,
		"returnAllField":true,
		"minimumShouldMath":100,
		"queryParameter":"query word 需要做分词处理",
		"databaseName":"Div9Km7ySQ-mQGxHh8ZYJg",
		"indexName":"indeName",
		"pageSize":"20",
		"pageNo":"2",
		"analyzer":"分词器",
		"minimumShouldMatch":"0.75",
		"filterList":[
			{
				"filterColumnName":"unitName",
				"filterValue":"南大先腾"
			},
			{
				"filterColumnName":"userTag",
				"filterValue":"tagValue"
			}
		],
		"queryColumns":[
			{
				"isHighLight":true,
				"queryColumnName":"content_value"
			},
			{
				"queryColumnName":"doc_id",
				"isHighLight":false
			}
		],
		"sortColumns":[
			{
				"sortColumnName":"doc_id"
			}
		],
		"color":"red"
	},
	"text":{
		"x":200,
		"y":660,
		"value":"读取Es"
	}
}
```

---

# EsQueryBizOperation - Elasticsearch查询操作

## 操作名称
Elasticsearch查询操作

## 操作键值
`esQuery`

## 描述
Elasticsearch数据查询操作组件，用于从Elasticsearch集群中查询和检索数据。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，默认为当前模型名称
- **indexName** (string): 索引名称，必填
- **queryType** (string): 查询类型，默认search

### 查询参数
- **query** (object): 查询条件（DSL格式）
- **sort** (array): 排序条件
- **from** (int): 起始位置，默认0
- **size** (int): 返回记录数，默认10
- **fields** (array): 返回字段列表

### 连接参数
- **hosts** (array): ES集群地址
- **username** (string): 用户名
- **password** (string): 密码
- **timeout** (int): 超时时间（毫秒），默认30000

## 使用示例

### 基本查询
```json
{
  "id": "searchResults",
  "indexName": "user_index",
  "query": {
    "match_all": {}
  },
  "size": 100
}
```

### 条件查询
```json
{
  "id": "filteredUsers",
  "indexName": "user_index",
  "query": {
    "bool": {
      "must": [
        {
          "term": {
            "status": "active"
          }
        },
        {
          "range": {
            "age": {
              "gte": 18,
              "lte": 65
            }
          }
        }
      ]
    }
  },
  "sort": [
    {
      "createTime": {
        "order": "desc"
      }
    }
  ],
  "from": 0,
  "size": 50
}
```

### 全文搜索
```json
{
  "id": "textSearchResults",
  "indexName": "article_index",
  "query": {
    "multi_match": {
      "query": "elasticsearch 教程",
      "fields": ["title", "content"],
      "type": "best_fields",
      "fuzziness": "AUTO"
    }
  },
  "fields": ["title", "content", "author", "publishTime"],
  "size": 20
}
```

### 聚合查询
```json
{
  "id": "aggregationResults",
  "indexName": "sales_index",
  "query": {
    "range": {
      "saleDate": {
        "gte": "2024-01-01",
        "lte": "2024-12-31"
      }
    }
  },
  "aggs": {
    "sales_by_month": {
      "date_histogram": {
        "field": "saleDate",
        "calendar_interval": "month"
      },
      "aggs": {
        "total_amount": {
          "sum": {
            "field": "amount"
          }
        }
      }
    }
  },
  "size": 0
}
```

### 复杂过滤查询
```json
{
  "id": "complexQuery",
  "indexName": "product_index",
  "query": {
    "bool": {
      "must": [
        {
          "match": {
            "category": "electronics"
          }
        }
      ],
      "filter": [
        {
          "range": {
            "price": {
              "gte": 100,
              "lte": 1000
            }
          }
        },
        {
          "term": {
            "inStock": true
          }
        }
      ],
      "must_not": [
        {
          "term": {
            "discontinued": true
          }
        }
      ]
    }
  },
  "sort": [
    {
      "price": "asc"
    },
    {
      "rating": "desc"
    }
  ]
}
```

## 查询类型

### 基础查询
- **match_all**: 匹配所有文档
- **match**: 全文匹配
- **term**: 精确匹配
- **range**: 范围查询
- **exists**: 字段存在查询

### 复合查询
- **bool**: 布尔查询（must/should/must_not/filter）
- **dis_max**: 分离最大化查询
- **function_score**: 函数评分查询

### 全文查询
- **multi_match**: 多字段匹配
- **query_string**: 查询字符串
- **simple_query_string**: 简单查询字符串

## 聚合类型
- **terms**: 词条聚合
- **date_histogram**: 日期直方图
- **range**: 范围聚合
- **sum/avg/max/min**: 数值聚合
- **cardinality**: 基数聚合

## 返回值
返回Elasticsearch查询结果数据集，包含：
- **hits**: 匹配的文档列表
- **total**: 总命中数
- **maxScore**: 最高评分
- **aggregations**: 聚合结果（如果有）

## 性能优化
- 合理设置from和size参数
- 使用filter而非query进行精确匹配
- 避免深度分页
- 使用scroll API处理大量数据
- 合理设置索引和映射

## 错误处理
- 连接失败
- 索引不存在
- 查询语法错误
- 超时异常
- 权限不足