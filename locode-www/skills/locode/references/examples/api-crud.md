# API CRUD Example

Use this file as the single example for metadata-backed Gateway CRUD APIs. Replace ids, names, paths, table ids, and field names for the requested business capability.

## Query API

```json
{
  "id": "9f1b6a72a001",
  "name": "获取考勤审批列表",
  "type": "api-gateway",
  "params": {
    "employeeName": { "type": "string", "description": "员工姓名" },
    "approvalStatus": { "type": "string", "description": "审批状态" },
    "pageNo": { "type": "number", "description": "页码" },
    "pageSize": { "type": "number", "description": "每页数量" }
  },
  "nodes": [
    {
      "id": "node_start",
      "kind": "start",
      "label": "开始",
      "position": { "x": 100, "y": 250 },
      "config": { "httpMethod": "GET", "path": "/attendance/approval/list" }
    },
    {
      "id": "node_query",
      "kind": "query",
      "label": "元数据列表查询",
      "position": { "x": 380, "y": 250 },
      "config": {
        "tableId": "7a3e9b24a008",
        "queryType": "list",
        "queryParams": {
          "(like)employeeName_lk": {
            "__type__": "template",
            "value": "${__request_params.employeeName}"
          },
          "approvalStatus_eq": {
            "__type__": "template",
            "value": "${__request_params.approvalStatus}"
          }
        },
        "isAppendRequestParams": false,
        "pageNo": { "__type__": "template", "value": "${__request_params.pageNo}" },
        "pageSize": { "__type__": "template", "value": "${__request_params.pageSize}" },
        "isReturnPageInfo": true,
        "name": "查询考勤审批列表"
      }
    },
    {
      "id": "node_end",
      "kind": "end",
      "label": "返回结果",
      "position": { "x": 660, "y": 250 },
      "config": {
        "resultType": "data",
        "returnData": { "__type__": "variable", "value": "node_query" }
      }
    }
  ],
  "edges": [
    {
      "id": "edge-start-query",
      "source": "node_start",
      "sourceHandle": "request",
      "target": "node_query",
      "targetHandle": "params"
    },
    {
      "id": "edge-query-end",
      "source": "node_query",
      "sourceHandle": "result",
      "target": "node_end",
      "targetHandle": "result"
    }
  ]
}
```

## Detail API

Use the same `start -> query -> end` shape with:

```json
{
  "config": { "httpMethod": "GET", "path": "/attendance/approval/detail" },
  "queryNodeConfig": {
    "tableId": "7a3e9b24a008",
    "queryType": "get",
    "withChildrenDeep": 0,
    "isAppendRequestParams": true,
    "name": "查询考勤审批详情"
  }
}
```

## Save API

Use `start -> update -> end` with:

```json
{
  "config": { "httpMethod": "POST", "path": "/attendance/approval/save" },
  "updateNodeConfig": {
    "tableId": "7a3e9b24a008",
    "updateType": "merge",
    "data": { "__type__": "variable", "value": "__request_body" },
    "name": "保存考勤审批"
  }
}
```

## Delete API

Use `start -> update -> end` with:

```json
{
  "config": { "httpMethod": "POST", "path": "/attendance/approval/delete" },
  "updateNodeConfig": {
    "tableId": "7a3e9b24a008",
    "updateType": "delete",
    "data": { "__type__": "variable", "value": "__request_params" },
    "name": "删除考勤审批"
  }
}
```
