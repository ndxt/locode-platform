# 添加字段 — Usage

## 修改已有数据集

`append` 对 `targetData` 指向的已有对象或数组逐行计算 `fieldMap`，把新字段加入原行，同名字段
覆盖原值，未列出的字段保留。处理后写回同一个 `targetData`，后续仍读取这个目标数据集；它不
像 `map` 那样把新行保存在当前节点 ID 下，也不是向数组追加记录。

`targetData` 使用可写的数据集名，例如：

```json
{
  "targetData": { "__type__": "leftValue", "value": "rows" },
  "fieldMap": {
    "amount": "quantity * price",
    "currency": "__.settings.currency"
  }
}
```

`fieldMap` 的 value 是表达式字符串，裸字段名从当前目标行读取；不要给这些逐行表达式增加
`=expr` 或 `template` 包装。`__row_index` 从 0 开始，`__row_count` 是目标行总数。各个表达式
都读取该行改写前的值，不能依赖同次 `fieldMap` 中另一个刚生成的字段。

右值中的 `__.` 可读取全局业务模型的其他已存在数据集，例如 `__.settings.currency`。
带数组下标时使用 `${__.otherRows[0].code}`，参见
[变量表达式](skill://locode-api/references/value-expressions.md)。`targetData` 本身不能以 `__`
开头；请求或会话上下文应先映射到普通可写数据集，再修改该目标。

普通对象行和 `List<Map>` 会直接合并字段；其他集合或数组可能转换为列表和 Map 后写回。
应依赖目标数据集的更新结果，不要依赖所有 Java 容器都保持原对象身份。
