# 旧版组件描述规范 Component specifications

## 数据与服务

### 读取关系数据库


### 执行SQL

/**
* 执行SQL，可以创建表、删除表等操作
* @param {string} *databaseName - 数据库ID ${统一Function Call返回描述}
* @param {string} *sql - 待执行的SQL
* @returns void
  function sqlS({databaseName, sql}) {}

## 内部逻辑


## 控制操作

## 文件操作

### 生成Excel文件
/**
* 生成Excel文件
* @param {string} *source - 数据来源 ${统一数据源描述}
* @param {string} *fileName - 文件名
* @param {string} *fileType - 文件类型 1: 空白文件 2: 追加数据 3: Excel模板 4: jxls模板
* @param {array} *config - 列名配置，每项包含columnName和expression 例如：[{columnName: '列名', expression: '表达式'}]，表达式为数据来源里的字段名或表达式。此参数必须要有值才可以正常导出数据。
* @returns File文件对象
  function generateExcel({source, fileName, fileType, config}) {}