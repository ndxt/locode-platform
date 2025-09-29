# ClearDataOperation - 清空数据操作

## 操作名称
清空数据操作

## 操作键值
`clear`

## 描述
清空指定数据集的数据内容，用于释放内存或重置数据状态。

## 参数说明

### 基础参数
- **source** (string): 要清空的数据集名称

## 使用示例

### 清空单个数据集
```json
{
  "source": "tempData"
}
```

### 清空多个数据集
```json
{
  "source": ["tempData1", "tempData2", "cacheData"]
}
```

## 返回值
返回成功清空的数据集数量。

## 应用场景
- 内存管理和优化
- 临时数据清理
- 数据流程重置
- 缓存数据清空