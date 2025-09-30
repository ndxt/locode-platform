## 流程详情

### 接口参数描述

### 示例json 
```json 
{
	"id":"instNodesWorkFlowwzI0YQpU",
	"type":"instNodesWorkFlow",
	"x":200,
	"y":6360,
	"properties":{
		"id":"instNodesWorkFlowwzI0YQpU",
		"type":"instNodesWorkFlow",
		"typeName":"流程详情",
		"isSource":true,
		"isBranch":false,
		"processName":"流程详情",
		"exceptionAsError":true,
		"queryType":"N",
		"paramList":[
			{
				"fieldName":"flowInstId",
				"fieldDesc":"实例id",
				"fieldValue":"字段名（flowInstId）\r\n1\r\n"
			},
			{
				"fieldName":"nodeCodes",
				"fieldDesc":"多个节点代码",
				"fieldValue":"字段名（nodeCodes）"
			},
			{
				"fieldName":"orderBy",
				"fieldDesc":"自定义排序",
				"fieldValue":"字段名（orderBy）"
			},
			{
				"fieldName":"pageNo",
				"fieldDesc":"页码",
				"fieldValue":"5"
			},
			{
				"fieldName":"pageSize",
				"fieldDesc":"每页条数",
				"fieldValue":"20"
			}
		],
		"sort":"createTime",
		"order":"asc"
	},
	"text":{
		"x":200,
		"y":6360,
		"value":"流程详情"
	}
}
```

---

# 工作流实例节点查询 (WorkFlowInstNodesOperation)

## 中文名称
工作流实例节点查询

## 基本信息
- **类名**: WorkFlowInstNodesOperation
- **操作名称**: INST_NODES_WORK_FLOW
- **包路径**: com.centit.dde.bizopt
- **实现接口**: BizOperation

## 功能描述
用于查询工作流实例的节点信息，支持多种查询类型和条件过滤。可以获取流程实例中的各个节点状态、执行情况、处理人员等详细信息，常用于流程监控和流程追踪。

## 技术实现
- 集成Centit工作流管理服务(FlowManager)
- 支持动态查询参数和表达式计算
- 提供分页查询功能
- 支持自定义排序条件

## 参数说明

### 输入参数
| 参数名 | 类型 | 必填 | 描述 | 默认值 |
|--------|------|------|------|--------|
| id | String | 是 | 输出数据集的唯一标识符 | 无 |
| queryType | String | 是 | 查询类型 | 无 |
| paramList | JSONArray | 否 | 查询参数列表 | 无 |
| sortField | String | 否 | 排序字段 | 无 |
| sortOrder | String | 否 | 排序方式（asc/desc） | 无 |

### paramList参数结构
```json
[
    {
        "fieldName": "参数名",
        "fieldValue": "参数值（支持表达式）"
    }
]
```

### 常用查询类型
- **byFlowInstId**: 根据流程实例ID查询节点
- **byNodeCode**: 根据节点代码查询
- **byNodeState**: 根据节点状态查询
- **byUserCode**: 根据用户代码查询相关节点
- **byUnitCode**: 根据机构代码查询相关节点

### 分页参数
通过paramList传递分页参数：
- **pageNo**: 页码（从1开始）
- **pageSize**: 每页数量

### 输出结果
返回符合查询条件的工作流节点实例信息列表。

## 使用示例

### 根据流程实例ID查询节点
```json
{
    "id": "flowNodes",
    "queryType": "byFlowInstId",
    "paramList": [
        {
            "fieldName": "flowInstId",
            "fieldValue": "#{workflow.flowInstId}"
        }
    ]
}
```

### 查询用户待办节点
```json
{
    "id": "userTasks",
    "queryType": "byUserCode",
    "paramList": [
        {
            "fieldName": "userCode",
            "fieldValue": "#{session.userCode}"
        },
        {
            "fieldName": "nodeState",
            "fieldValue": "N"
        }
    ]
}
```

### 分页查询节点信息
```json
{
    "id": "pagedNodes",
    "queryType": "byUnitCode",
    "paramList": [
        {
            "fieldName": "unitCode",
            "fieldValue": "#{session.unitCode}"
        },
        {
            "fieldName": "pageNo",
            "fieldValue": "1"
        },
        {
            "fieldName": "pageSize",
            "fieldValue": "20"
        }
    ],
    "sortField": "createDate",
    "sortOrder": "desc"
}
```

### 查询指定状态的节点
```json
{
    "id": "activeNodes",
    "queryType": "byNodeState",
    "paramList": [
        {
            "fieldName": "nodeState",
            "fieldValue": "N"
        },
        {
            "fieldName": "flowCode",
            "fieldValue": "#{businessData.flowCode}"
        }
    ]
}
```

### 复合条件查询
```json
{
    "id": "complexQuery",
    "queryType": "complex",
    "paramList": [
        {
            "fieldName": "flowCode",
            "fieldValue": "APPROVAL_FLOW"
        },
        {
            "fieldName": "nodeType",
            "fieldValue": "T"
        },
        {
            "fieldName": "unitCode",
            "fieldValue": "#{currentUnit}"
        },
        {
            "fieldName": "createTimeStart",
            "fieldValue": "#{dateRange.startDate}"
        },
        {
            "fieldName": "createTimeEnd",
            "fieldValue": "#{dateRange.endDate}"
        }
    ],
    "sortField": "nodeInstId",
    "sortOrder": "asc"
}
```

## 返回数据结构

### 节点实例字段说明
```json
{
    "nodeInstId": "节点实例ID",
    "flowInstId": "流程实例ID",
    "nodeId": "节点ID",
    "nodeCode": "节点代码",
    "nodeName": "节点名称",
    "nodeType": "节点类型",
    "nodeState": "节点状态",
    "subFlowInstId": "子流程实例ID",
    "unitCode": "机构代码",
    "createTime": "创建时间",
    "lastUpdateTime": "最后更新时间",
    "optUserCode": "操作用户代码",
    "optTime": "操作时间",
    "nodeDesc": "节点描述",
    "taskAssigned": "任务分配状态",
    "runToken": "运行令牌"
}
```

### 返回示例
```json
[
    {
        "nodeInstId": "NI001",
        "flowInstId": "FI001",
        "nodeCode": "START",
        "nodeName": "开始节点",
        "nodeType": "S",
        "nodeState": "C",
        "createTime": "2024-01-15T09:00:00.000+08:00",
        "optUserCode": "USER001"
    },
    {
        "nodeInstId": "NI002",
        "flowInstId": "FI001",
        "nodeCode": "APPROVE",
        "nodeName": "审批节点",
        "nodeType": "T",
        "nodeState": "N",
        "createTime": "2024-01-15T09:01:00.000+08:00"
    }
]
```

## 节点状态说明
- **N**: 正常状态（待处理）
- **C**: 已完成
- **S**: 已提交
- **F**: 已挂起
- **W**: 等待中

## 节点类型说明
- **S**: 开始节点
- **T**: 任务节点
- **R**: 路由节点
- **E**: 结束节点
- **A**: 自动节点

## 注意事项

1. **权限控制**: 查询结果会根据用户权限进行过滤
2. **性能优化**: 大数据量查询建议使用分页功能
3. **表达式支持**: paramList中的fieldValue支持表达式计算
4. **查询类型**: queryType必须与后端支持的查询类型匹配
5. **排序功能**: 支持单字段排序，可指定升序或降序
6. **数据实时性**: 查询结果反映当前数据库中的最新状态

## 高级用法

### 动态查询条件
```json
{
    "id": "dynamicQuery",
    "queryType": "#{queryCondition.type}",
    "paramList": "#{queryCondition.params}"
}
```

### 条件过滤查询
```json
{
    "id": "filteredNodes",
    "queryType": "byMultiCondition",
    "paramList": [
        {
            "fieldName": "nodeStates",
            "fieldValue": "#{allowedStates}"
        },
        {
            "fieldName": "timeRange",
            "fieldValue": "#{dateFilter.range}"
        }
    ]
}
```

## 错误处理

- **PARAMETER_NOT_CORRECT**: queryType参数错误或为空
- **614**: 参数不正确
- **权限异常**: 用户无权限查询指定的工作流节点
- **查询异常**: 数据库查询失败或超时
- **表达式异常**: paramList中的表达式计算失败

## 依赖项
- Centit工作流管理服务(FlowManager)
- 通用JSON对象DAO(GeneralJsonObjectDao)
- 分页描述对象(PageDesc)
- JSON转换器(JSONTransformer)

## 相关操作
- WorkFlowUserTaskOperation: 工作流用户任务
- WorkFlowTaskManagerOperation: 工作流任务管理
- SubmitWorkFlowOperation: 提交工作流
- CreateWorkFlowOperation: 创建工作流

## 应用场景
- 流程监控面板
- 待办任务列表
- 流程跟踪查询
- 节点状态统计
- 流程审计追踪