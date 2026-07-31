# UnitPicker

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `locode.UnitPicker`
- usageScenario: 从当前租户的系统机构树中选择部门或机构，值为 unitCode

## Props

- `value`: any; expression - 当前系统编码；单选为 string，多选为 string[]
- `defaultValue`: any; expression - 默认系统编码
- `mode`: enum; expression; enum=multiple - 留空为单选，multiple 为多选
- `placeholder`: string; expression; default=请选择机构 - 占位提示
- `allowClear`: boolean; expression; default=true - 是否允许清除
- `showSearch`: boolean; expression; default=true - 是否允许按名称和编码搜索
- `disabled`: boolean; expression; default=false - 是否禁用
- `topUnit`: string; expression - 租户顶级机构编码；留空时使用页面运行时租户
- `className`: string; expression - 自定义类名
- `style`: object; expression - 自定义样式

## Events

- `onChange`: 机构编码变化时触发 Params: value:string | string[].

## Children

- type: `none`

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
