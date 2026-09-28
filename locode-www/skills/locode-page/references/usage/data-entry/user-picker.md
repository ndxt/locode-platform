# UserPicker — Usage

## 值

- 单选：`userCode` 字符串。
- `mode: "multiple"`：`userCode[]`。
- 展示姓名，登录名作为辅助信息。
- 系统接口失败时显示错误并禁用选择，不允许像 `Select mode="tags"` 一样自由输入。

## 常用属性

- `value`, `defaultValue`
- `mode`: 仅支持 `"multiple"`；留空为单选。
- `allowClear`, `showSearch`, `disabled`, `placeholder`
- 数据范围按需使用 `unitCode` / `includeSubUnits` 与 `formula` 或 `formulaCode`；机构范围和权限表达式结果取交集。

## 事件

`onChange` 的 `event[0]` 是 `string | string[]`。表单字段必须放在带
`props.name` 的 `Form.Item` 中。

## 示例

```json
{
  "component": "Form.Item",
  "props": { "name": "responsibleId", "label": "责任人", "required": true },
  "children": [
    {
      "component": "UserPicker",
      "props": { "placeholder": "请选择责任人", "allowClear": true, "showSearch": true }
    }
  ]
}
```
