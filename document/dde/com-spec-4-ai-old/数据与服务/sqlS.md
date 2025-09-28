## 执行SQL

### 接口参数描述
/**
* 执行SQL，可以创建表、删除表等操作
* @param {string} *databaseName - 数据库ID 
* @param {string} *sql - 待执行的SQL，格式可以是 “参数驱动的SQL”
* @param {string} *sourceType - 参数来源，两种参数来源：1.参数来源为自定义参数 paramSource，参数名称为parameterList；2.参数来源为数据集 customSource
* @param {string[]} parameterList - 待执行的SQL参数 sourceType == paramSource 时有效; 格式为：[{"key":"参数名称","value":"参数值"},{"key":"参数名称","value":"参数值"}]
* @param {string} source - 待执行的SQL参数数据集 sourceType == customSource 时有效
* @param {boolean} appendRequest - 是否将客户端的请求参数追加到SQL语句的参数中
* @returns 返回sql语句的执行结果，不同的sql语句执行结果类型不同，返回结果格式不同
  function sqlS({databaseName, sql}) {}
*/

### 示例json 
```json 
{
	"id":"sqlSSL2Q9kgy",
	"type":"sqlS",
	"x":200,
	"y":340,
	"properties":{
		"id":"sqlSSL2Q9kgy",
		"type":"sqlS",
		"typeName":"执行SQL",
		"isSource":false,
		"isBranch":false,
		"processName":"执行SQL",
		"exceptionAsError":true,
		"appendRequest":true,
		"databaseName":"M5jRUEX2SamSy9YYsdWW_g",
		"sql":"INSERT INTO file_info (\n    file_show_path,\n    parent_folder,\n    os_id,\n    opt_tag,\n    opt_method,\n    opt_id,\n    library_id,\n    index_state,\n    file_unit,\n    file_type,\n    file_store_path,\n    file_state,\n    file_size,\n    attached_file_md5,\n    file_owner,\n    file_name,\n    file_md5,\n    file_id,\n    file_Desc,\n    encrypt_type,\n    download_times,\n    create_time,\n    created,\n    auth_code,\n    attached_type,\n    attached_store_path\n) VALUES (\n    '展示路径示例',\n    '父目录ID',\n    '操作系统ID',\n    '操作标签',\n    '操作方法',\n    '操作ID',\n    '库ID',\n    '索引状态',\n    '文件单位',\n    '文件类型',\n    '存储路径',\n    '文件状态',\n    1024,\n    '附加文件MD5',\n    '文件所有者',\n    '文件名称',\n    '文件MD5',\n    '文件唯一标识',\n    '文件描述',\n    '加密类型',\n    0,\n    NOW(),\n    '创建人',\n    '认证码',\n    '附加类型',\n    '附加存储路径'\n);",
		"parameterList":[
          {"key": "file_name", "value": "文件名称"},
          {"key": "file_id", "value": "文件唯一标识"}
		],
		"sourceType":"paramSource",
		"source":"__request_body"
	},
	"text":{
		"x":200,
		"y":340,
		"value":"执行SQL"
	}
}
```
