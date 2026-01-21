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

