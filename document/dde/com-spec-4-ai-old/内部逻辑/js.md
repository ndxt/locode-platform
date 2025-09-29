## 编写JS代码

### 接口参数描述

### 示例json 
```json 
{
	"id":"jsWoHDn6EU",
	"type":"js",
	"x":200,
	"y":2800,
	"properties":{
		"id":"jsWoHDn6EU",
		"type":"js",
		"typeName":"编写JS代码",
		"isSource":true,
		"isBranch":false,
		"processName":"编写JS代码",
		"exceptionAsError":true,
		"valuejs":"function runOpt(bizModel) {\n    // js 代码中 必须有这个函数，并且参数只能有一个\n    // 参数的内容就是接口中所有数据\n      \n}"
	},
	"text":{
		"x":200,
		"y":2800,
		"value":"编写JS代码"
	}
}
```

---

# InnerScriptOperation - 内部脚本操作

## 操作名称
内部脚本操作

## 操作键值
`js`

## 描述
执行内部脚本的操作组件。支持JavaScript和Python脚本的执行，允许开发者通过脚本对业务模型进行自定义处理。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，默认为"js"
- **valuejs** (string): 脚本代码内容
- **scriptType** (string): 脚本类型
  - `js`: JavaScript脚本（默认）
  - `python`: Python脚本

### 脚本要求
脚本必须包含一个名为`runOpt`的函数，该函数接收一个`bizModel`参数：
```javascript
function runOpt(bizModel) {
    // 脚本逻辑
    return result;
}
```

## 使用示例

### JavaScript脚本示例
```json
{
  "id": "scriptResult",
  "scriptType": "js",
  "valuejs": "function runOpt(bizModel) { var data = bizModel.getDataSet('sourceData'); var result = []; for(var i = 0; i < data.size(); i++) { var row = data.getRow(i); row.put('processed', true); result.push(row); } return result; }"
}
```

### 复杂JavaScript示例
```json
{
  "id": "processedData",
  "scriptType": "js",
  "valuejs": "function runOpt(bizModel) { var inputData = bizModel.getDataSet('input'); var outputData = []; inputData.forEach(function(row) { if(row.amount > 1000) { row.status = 'high'; row.priority = 1; } else { row.status = 'normal'; row.priority = 2; } outputData.push(row); }); return outputData; }"
}
```

### Python脚本示例
```json
{
  "id": "pythonResult",
  "scriptType": "python",
  "valuejs": "def runOpt(bizModel):\n    data = bizModel.getDataSet('sourceData')\n    result = []\n    for i in range(data.size()):\n        row = data.getRow(i)\n        row['calculated'] = row['value1'] + row['value2']\n        result.append(row)\n    return result"
}
```

## 返回值
返回处理后的数据集大小。
- 成功时返回生成数据集的记录数量
- 如果脚本返回null，则返回0
- 失败时返回错误信息

## 脚本运行环境
- **JavaScript**: 使用JSRuntimeContext，基于Nashorn或GraalVM引擎
- **Python**: 使用PythonRuntimeContext，需要jython-standalone依赖

## 可用的API
在脚本中可以使用的bizModel方法：
- `bizModel.getDataSet(name)`: 获取指定名称的数据集
- `bizModel.putDataSet(name, dataSet)`: 添加数据集到模型
- `bizModel.getModelName()`: 获取模型名称
- 数据集相关方法：`size()`, `getRow(index)`, `forEach()`, 等

## 注意事项
1. 脚本必须包含`runOpt`函数作为入口点
2. Python脚本需要项目中包含jython-standalone依赖
3. 脚本执行在沙箱环境中，某些系统调用可能受限
4. 建议在脚本中进行异常处理
5. 脚本返回的对象会自动转换为DataSet
6. 复杂的脚本建议先在开发环境中测试
7. 注意脚本的性能影响，避免无限循环或大量计算