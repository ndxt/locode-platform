## 内置操作工具类

# BuiltInOperation - 内置操作工具类

## 操作名称
内置操作工具类

## 操作键值
内置基础操作集合

## 描述
提供数据处理流程中常用的内置操作方法，包括数据映射、过滤、统计、分析、排序、合并等基础数据操作功能。这是一个抽象工具类，为其他操作组件提供通用的数据处理能力。# BuiltInOperation - 内置操作工具类

## 操作名称
内置操作工具类

## 操作键值
内置基础操作集合

## 描述
提供数据处理流程中常用的内置操作方法，包括数据映射、过滤、统计、分析、排序、合并等基础数据操作功能。这是一个抽象工具类，为其他操作组件提供通用的数据处理能力。

## 主要功能

### 数据映射 (map)
- **功能**: 根据配置规则对数据集进行字段映射和转换
- **参数**:
  - source: 源数据集名称
  - id: 目标数据集名称
  - config: 映射配置，包含columnName和expression

### 数据追加 (append)
- **功能**: 向现有数据集追加计算字段
- **参数**:
  - source: 源数据集名称
  - config: 字段配置，包含columnName和expression

### 数据过滤 (filter)
- **功能**: 根据条件表达式过滤数据集
- **参数**:
  - source: 源数据集名称
  - id: 目标数据集名称
  - configfield: 过滤条件配置

### 数据统计 (stat)
- **功能**: 对数据集进行分组统计
- **参数**:
  - source: 源数据集名称
  - id: 目标数据集名称
  - exconfig: 分组字段配置
  - config: 统计字段配置

### 数据分析 (analyse)
- **功能**: 对数据集进行高级分析处理
- **参数**:
  - source: 源数据集名称
  - id: 目标数据集名称
  - sortconfig: 排序配置
  - exconfig: 分组配置
  - configfield: 分析表达式配置

### 交叉表分析 (cross)
- **功能**: 创建数据的交叉表分析
- **参数**:
  - source: 源数据集名称
  - id: 目标数据集名称
  - RowField: 行字段配置
  - ColumnsField: 列字段配置
  - isOldField: 是否保留原字段
  - concatStr: 连接符
  - statisticalType: 统计类型

### 数据排序 (sort)
- **功能**: 对数据集进行排序
- **参数**:
  - source: 源数据集名称
  - config: 排序字段和方向配置
  - nullAsFist: 空值排序位置

### 树形排序 (sortAsTree)
- **功能**: 按树形结构对数据进行排序
- **参数**:
  - source: 源数据集名称
  - parentExpress: 父节点表达式
  - childExpress: 子节点表达式

### 转换为树形数据 (toTree)
- **功能**: 将平铺数据转换为树形结构
- **参数**:
  - source: 源数据集名称
  - id: 目标数据集名称
  - parentExpress: 父节点表达式
  - childExpress: 子节点表达式
  - childrenFiled: 子节点字段名，默认为"children"

### 数据合并 (union)
- **功能**: 合并两个数据集
- **参数**:
  - source1: 第一个数据集名称
  - source2: 第二个数据集名称
  - id: 目标数据集名称

### 静态数据 (static)
- **功能**: 创建静态数据集
- **参数**:
  - id: 目标数据集名称
  - data: 静态数据数组

### 数据脱敏 (desensitize)
- **功能**: 对敏感数据进行脱敏处理
- **参数**:
  - source: 源数据集名称
  - fieldOptList: 脱敏字段配置

## 使用示例

### 数据映射
```json
{
  "source": "userData",
  "id": "mappedData",
  "config": [
    {
      "columnName": "fullName",
      "expression": "firstName + ' ' + lastName"
    }
  ]
}
```

### 数据过滤
```json
{
  "source": "allUsers",
  "id": "activeUsers",
  "configfield": [
    {
      "paramValidateRegex": "status == 'active'"
    }
  ]
}
```

### 数据统计
```json
{
  "source": "salesData",
  "id": "salesStat",
  "exconfig": [
    {
      "columnName": "region"
    }
  ],
  "config": [
    {
      "columnName": "amount",
      "cName": "totalAmount",
      "statType": "sum"
    }
  ]
}
```

## 工具方法

### 响应数据创建
- **createResponseSuccessData(int success)**: 创建成功响应
- **createResponseData(int success, int error, int errorCode, String message)**: 创建带错误信息的响应

### 配置解析
- **jsonArrayToMap(JSONArray json, String key, String value)**: 将JSON数组转换为Map

### 用户信息处理
- **makeCalcParam(Object ud)**: 创建用户相关的计算参数

## 返回值
各操作方法返回ResponseData对象，包含:
- success: 成功处理的记录数
- error: 错误数量
- message: 操作消息

## 特殊说明
此类是抽象工具类，不能直接实例化，主要为其他业务操作组件提供基础的数据处理能力。