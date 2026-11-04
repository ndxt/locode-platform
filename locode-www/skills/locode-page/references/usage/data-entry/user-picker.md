# UserPicker — Usage

## 值

- 单选：`userCode` 字符串。
- `mode: "multiple"`：`userCode[]`。
- 展示姓名，登录名作为辅助信息。
- 系统接口失败时显示错误并禁用选择，不允许像 `Select mode="tags"` 一样自由输入。
- 运行页通过应用上下文查询所属租户的人员选项；普通租户成员可以使用，不要求开发者角色。
  选人不授予办理权限，提交 API 和原生待办权限仍独立校验。
- 动态审批 F 的 `nextApprover` 使用单选且可清空：同意时留空表示结束；拒绝或退回不传下一人。
  当前审批人不能转给自己；历史审批人的处理遵循该节点的 `dedup`，不要在页面自行全局去重。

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
