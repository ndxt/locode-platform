遍历locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt子目录中所有的实现BizOperation接口的类：
1. 生成 locode-ai-support/src/main/resources/template/optNodeList.json 文件， 每个类代表一个操作节点，在optNodeList.json 文件写入这个节点的操作描述，比如：
   {
   "query": "根据元数据查询数据库,可以查询一条记录也可以查询多个记录，对查询的数据可以进行脱敏处理，数据可以根据元数据上的级联关系查询对应的字表",
   }
   记录的key为这个业务操作的类型，可以从同目录的A*Register 类中获取，value为节点的操作说明，可以从操作节点类runOpt方法上的注释 和 方法的实现代码中学习以终结

2. 生成每个节点的调用参数，及节点的callParams的参数类型，放在locode-ai-support/src/main/resources/template/nodeCallParams目录下，每一个节点一个文件，文件名为节点类型.json,节点类型就是上面的key，json格式如下
   {
   "query": "根据元数据查询数据库,可以查询一条记录也可以查询多个记录，对查询的数据可以进行脱敏处理，数据可以根据元数据上的级联关系查询对应的字表",
   "callParams": {
   "queryParam": "QueryParam"
   }
   }
   其中 callParams 中的内容需要和 操作节点类runOpt方法上的注释一致

这用python代码生成的效果不好，以 AppendFieldOperation 为例：我希望生成的是这样的
1. optNodeList.json 中
{
   "append": "派生字段，在现有的数据集targetData，通常是一个MAP中添加属性，属性描述在fieldMap中，key 表示要赋值的字段，value表示要赋值的字段的值"
}
2. append.json 中
{
   "append": "派生字段，在现有的数据集targetData，通常是一个MAP中添加属性，属性描述在fieldMap中，key 表示要赋值的字段，value表示要赋值的字段的值"
   "callParams": {
   "targetData": "需要赋值的目标值，通常变量表达式.指向一个数据集",
   "fieldMap": "赋值的属性 和 值对应关系列表，是一个MAP,key 表示要赋值的字段，value表示要赋值的字段的表达式 express-string"
   }
}

再次检查：
遍历locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt子目录中所有的实现BizOperation接口的类 ， 
在 runOpt 注释的最前面 添加一个 type ：业务类型（ 从同目录的A*Register 类中获取）
在locode-ai-support/src/main/resources/template/nodeCallParams目录下找到 业务类型.json 文件 对比callParams中的参数和 runOpt方法上的注释，添加缺少的参数。
注意：runOpt方法上的注释参数 不是简单的键值对，有的参数的值 是一个复杂的内容，比如 Map 或者 一个list， 比如：前面 "check"操作的 “checkRules”参数，这个参数的值是一个list，里面包含多个checkRule对象，checkRule对象包含多个参数，有 fieldName, ruleId, params， 其中params又是一个Map
----
发现不一致的请完善 locode-ai-support/src/main/resources/template/nodeCallParams目录下找到 业务类型.json， 如果不确定可以 添加，可以填多了，但绝对不能少。

locode-ai-support/src/main/resources/template/optNodeList.json 中的json 的key是逻辑组件的类型编码，value是逻辑组件的功能说明，但是有的功能说明 中包括 { } 这样json形式的字符串，不便于阅读，请分析文字的意义，重新整理成一段可以描述其功能的文字

--- 

遍历 locode-ai-support/src/main/resources/template/nodeCallParams中的json文件，json文件中的value 字符串如果包括 类似 "  // 排序字段 { \"__type__\": \"variable\", \"value\": \"变量， 数据集就用这个\" }  json字符串的，把 转换为 json 对象。示例如下：
{
   "__description": "排序字段",
   "__type__": "variable",
   "value": "变量， 数据集就用这个"
}
就是将 {} 中的json字符串转换为 json，将外面的文字 方式到这个json对象的 "__description" 属性中，如果 外面没有文字就不需要这个 "__description" 属性


再次遍历  locode-ai-support/src/main/resources/template/nodeCallParams中的json文件的value 字符串。以下两种情况需要处理
1. 包含[]这样字符串的值，比如 "[ \"fieldName\", \"fieldName2\", \"fieldName3\" ],", 需要转换为jsonArray 数据，忽略一下无意义的符号
2. 原来文件中错误换行的，应该是一个属性结果变成了两个，比如下面的情况：
   "primaryKeyMap": "{ \"__type__\": \"list-as-map\", \"value\": [ {  key: \"fieldName\" ",
   "value": "express-string; 表达式字符串\", } ] }"
需要转换为json对象：
   "primaryKeyMap": {
       "__type__": "list-as-map",
       "value":[
         {
           "key" : "fieldName",
           "value": "express-string; 表达式字符串"
         }
      ]
   }
---
再次遍历  locode-ai-support/src/main/resources/template/nodeCallParams中的json文件 将形如下面的配置
"__type__": "list-as-map",
"value": [
{
"key": "fieldName",
"value": "express-string; 表达式字符串"
}
]
更改为
"__type__": "list-as-map",
"value": [
{
"key": "fieldName",
"template": "字符串模版，或者表达式（=开头），优先级高于下面的value",
"value": "数值常量"
}
]
--------
主要区别就是 添加了 template 属性，这个属性的值可以是字符串模版，也可以是表达式，优先级高于value属性的值， value更改为 数值常量
