# UserPicker

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `locode.UserPicker`
- usageScenario: 从当前租户的系统用户中选择责任人、协办人、审批人等，值为 userCode

## Props

- `value`: any; expression - 当前系统编码；单选为 string，多选为 string[]
- `defaultValue`: any; expression - 默认系统编码
- `mode`: enum; expression; enum=multiple - 留空为单选，multiple 为多选
- `placeholder`: string; expression; default=请选择人员 - 占位提示
- `allowClear`: boolean; expression; default=true - 是否允许清除
- `showSearch`: boolean; expression; default=true - 是否允许按名称和编码搜索
- `disabled`: boolean; expression; default=false - 是否禁用
- `topUnit`: string; expression - 兼容旧页面和本地缓存命名空间；服务端始终使用认证租户，不能据此跨租户查询
- `className`: string; expression - 自定义类名
- `style`: object; expression - 自定义样式
- `keyword`: string; expression - 后端选项查询关键字
- `unitCode`: string; expression - 限定机构编码
- `includeSubUnits`: boolean; expression; default=false - 限定机构时是否包含下级机构
- `formula`: string; expression - 服务端权限表达式；与 formulaCode 互斥
- `formulaCode`: string; expression - 已保存的权限表达式编码；与 formula 互斥
- `calcParams`: object; expression - 权限表达式计算参数
- `pageNo`: number; expression; default=1 - 选项查询页码
- `pageSize`: number; expression; default=200 - 选项查询每页数量

## Events

- `onChange`: 人员编码变化时触发 Params: value:string | string[].

## Children

- type: `none`

## 值

- 单选：`userCode` 字符串。
- `mode: "multiple"`：`userCode[]`。
- 展示姓名，登录名作为辅助信息。
- 系统接口失败时显示错误并禁用选择，不允许像 `Select mode="tags"` 一样自由输入。

## 常用属性

- `value`, `defaultValue`
- `mode`: 仅支持 `"multiple"`；留空为单选。
- `allowClear`, `showSearch`, `disabled`, `placeholder`
- `topUnit`: 通常留空；仅用于旧页面/缓存兼容，不能切换认证租户。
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
