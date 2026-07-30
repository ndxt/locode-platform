# UnitPicker

从当前 Locode 租户的系统机构目录选择部门或机构。组件调用
`/sys/org/list/unit?topUnit=...&pageSize=-1`，并按父机构字段展示层级树。

## 值

- 单选：`unitCode` 字符串。
- `mode: "multiple"`：`unitCode[]`。
- 展示机构名称，可按名称或编码搜索。
- 系统接口失败时显示错误并禁用选择，不允许自由输入。

## 常用属性

- `value`, `defaultValue`
- `mode`: 仅支持 `"multiple"`；留空为单选。
- `allowClear`, `showSearch`, `disabled`, `placeholder`
- `topUnit`: 通常留空并使用页面运行时租户。

## 事件

`onChange` 的 `event[0]` 是 `string | string[]`。表单字段必须放在带
`props.name` 的 `Form.Item` 中。

## 示例

```json
{
  "component": "Form.Item",
  "props": { "name": "departmentCode", "label": "责任部门" },
  "children": [
    {
      "component": "UnitPicker",
      "props": { "placeholder": "请选择部门", "allowClear": true, "showSearch": true }
    }
  ]
}
```
