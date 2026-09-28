# 数据脱敏 — Usage

## Desensitize Fields

`desensitizeFields` 接受三种等价形式：

- **list-as-map**（默认编辑器）：字段名 → 规则的键值表，例如 `{ "phone": "phone", "email": "email" }`。
- **variable**：引用上游运行时 Map，例如绑定一个产出 `{ "phone": "phone" }` 的节点。
- **json-string / 规则行数组**：`[ {"field":"phone","rule":"phone"}, {"key":"email","value":"email"} ]`，
  `field`/`rule` 与 `key`/`value` 两套键名等价。

规则名必须是平台固定脱敏规则之一，共八种：

- `chineseName`、`idCard`、`phone`、`address`、`email`、`bankCard`、`account`、`password`

未知规则、字段名为空、字段重复或目标不是对象/对象数组时，**在原地修改前**直接失败。
单行缺少某字段则跳过该字段；脱敏成功后原地覆盖并保持原有输出形态。目标数据不进入日志或异常，
也不承诺 JVM 内存物理擦除。
