# 字段映射 — Usage

## 输入与结果

`map` 从 `data` 指定的一个主要输入对象或数组映射出新数据集。对象生成一个新对象，数组按行
生成新数组；每个结果行只包含 `fieldMap` 声明的字段。结果保存在当前 `map` 节点 ID 对应的
数据集中，后续节点读取该节点 ID；它不会把派生字段写回源行。选出的嵌套对象或数组不保证深拷贝。

`fieldMap` 的 value 是逐行计算的表达式字符串，裸字段名从当前输入行读取，不需要 `=expr`
或 `template` 包装。`__row_index` 从 0 开始，`__row_count` 是输入行总数。

例如将 `rows` 映射为仅有 `id`、`amount` 的新行：

```json
{
  "data": { "__type__": "variable", "value": "rows" },
  "fieldMap": {
    "id": "id",
    "amount": "quantity * price * __.rates.exchangeRate"
  }
}
```

`__.rates.exchangeRate` 从全局业务模型的 `rates` 数据集读取值；`__.` 也能引用其他已存在
数据集。因此通常围绕一个输入数据集逐行映射，需要时可引用其他数据集，不能把它理解为禁止
跨数据集取值；它不会自动把多个数组按键关联。带数组下标的全局路径使用
`${__.otherRows[0].code}`，参见 [变量表达式](skill://locode-api/references/value-expressions.md)。

同一行的各个表达式都读取该输入行，不能依赖同次 `fieldMap` 中另一个刚生成的字段。仅需在
现有行中增加或改写字段并保留其他字段时，使用 `append`；需要跨表关联时选择实际关联算子。

## Normalize

`normalize` 对 `fieldMap` 产出的字段值做轻量标准化，key 为字段名，value 仅允许以下八种受限
函数（无脚本、网络、文件或反射调用）：

- `trim`：去除首尾空白
- `lower` / `upper`：转小写 / 大写
- `collapseWhitespace`：连续空白压缩为单个空格
- `nullIfBlank`：空白转为 null
- `string` / `number`：强制转为字符串 / 数值
- `coalesce:默认值`：值为空时回退到默认值（冒号后给出）

`fieldMap` 与 `normalize` 均可绑定上游数据集作为规则来源。输入/输出行数受执行上下文限额
（`checkInputRows` / `checkOutputRows`）约束。

数据字典派生字段可在 `fieldMap` 中使用二元表达式
`dict("<catalogCode>", <codeField>)`；`userCode`、`unitCode` 是系统目录。表达式读取当前行
字段，不要把认证租户作为第三个客户端参数传入。
