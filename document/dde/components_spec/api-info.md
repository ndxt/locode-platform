## 接口API基本信息
API可以看作后台的一个接口或者业务执行方法。

### 接口参数描述
1，API的id，这个id是API的标识，也是调用这个API的标识。
2，API类型。一共有7种类型；GET、PUT、POST、DELTE这四个作为http服务的接口类型，kafka消息触发接口（这个需要单独的服务执行），定时任务接口（同样需要单独服务执行）和一个字任务类型。
3，接口参数描述
4，数据级别，这个暂未使用。
5，日志级别，ERROR默认值，就是仅仅在报错时记录日志，INFO没调用一次记录一条日志，DEBUG会记录API执行过程中每一个组件的数据和执行信息。
6，缓存周期，只有GET方法会有缓存周期，默认不缓存。
7，桩数据用于调试和断流时默认返回值。
8，报错时退出，如果设置为true执行节点报错将会推出api执行流程，这个需要配合组件中的异常作为错误返回属性一起使用。
9.定时任务cron表达式

### 节点通用配置信息json

```json
{
  "id":"VKRRQwV5",
  "type":"crossCalc",
  "name":"跨行计算",
  "exceptionAsError":true,
  "logLevel": "debug",
  "callParams":  {
     "调用参数" : "每个节点不一样的参数， 相同的参数直接放在最外层，其他参数放在callParams里面"
  },

  "layout":{
    "position": {
      "x": 200,
      "y": 4500,
      "width": 200,
      "height": 200
    },
    "label" : {
      "x":200,
      "y":2500,
      "text":"跨行计算"
    }
  }
}
```
### 流转边配置信息json

```json
{
  "id": "edge30PjwxIc",
  "type": "PlineEdge",
  "step": "23",
  "sourceNodeId": "start",
  "targetNodeId": "databasetbFqHazY",
  "expression" : "流转条件bool表达式，在分支后有效",
  "text": {
    "x": 200,
    "y": 159,
    "linkName": "连线"
  },
  "startPoint": {
    "x": 200,
    "y": 121
  },
  "endPoint": {
    "x": 200,
    "y": 159
  },
  "pointsList": [ 
    {
      "x": 200,
      "y": 151
    },
    {
      "x": 200,
      "y": 129
    },
    {
      "x": 200,
      "y": 159
    }
  ]
},
```

### 旧版json

```json
{
  "bufferFreshPeriod": -1,
  "bufferFreshPeriodType": -1,
  "fallBackLevel": "a",
  "isDisable": false,
  "isValid": true,
  "logLevel": 1,
  "needRollback": "T",
  "optCode": "139502cad4b94702b8a7c6fbb4a1ba9e",
  "optId": "HlS6EfcoTqqskBlqBmTN3Q",
  "osId": "GSJjwga6SkqfJe7-gTb5eA",
  "packetDesc": "用于测试接口规格说明书",
  "packetId": "139502cad4b94702b8a7c6fbb4a1ba9e",
  "packetName": "编写API接口规格说明书",
  "packetParams": [
    {
      "paramDefaultValue": "value1",
      "paramLabel": "测试参数",
      "paramName": "param",
      "paramOrder": 0,
      "paramType": "S"
    },
    {
      "isRequired": "是",
      "paramDefaultValue": "value2",
      "paramLabel": "参数2",
      "paramName": "param2",
      "paramOrder": 0,
      "paramType": "D"
    }
  ],
  "packetTag": [
    "对外接口",
    "用于公网"
  ],
  "publishDate": "2025-09-26 16:20:26",
  "recordDate": "2025-03-31 08:38:27",
  "recorder": "U5iJtAdt",
  "requestBodyType": "file",
  "routeUrl": "/route/saveData",
  "taskCron": "* 1 1 ? * 2",
  "taskType": "3",
  "updateDate": "2025-09-27 13:22:51",
  "exProps": {}
}
```
