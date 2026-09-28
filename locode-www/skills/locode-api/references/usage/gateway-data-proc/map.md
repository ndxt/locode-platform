# 字段映射 — Usage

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
