# UnitUserPicker

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `locode.UnitUserPicker`
- usageScenario: 从指定机构及其可选下级机构中选择人员，值为 userCode

## Props

- `value`: any; expression - 当前系统编码；单选为 string，多选为 string[]
- `defaultValue`: any; expression - 默认系统编码
- `mode`: enum; expression; enum=multiple - 留空为单选，multiple 为多选
- `placeholder`: string; expression; default=请选择机构人员 - 占位提示
- `allowClear`: boolean; expression; default=true - 是否允许清除
- `showSearch`: boolean; expression; default=true - 是否允许按名称和编码搜索
- `disabled`: boolean; expression; default=false - 是否禁用
- `topUnit`: string; expression - 兼容旧页面和本地缓存命名空间；服务端始终使用认证租户，不能据此跨租户查询
- `className`: string; expression - 自定义类名
- `style`: object; expression - 自定义样式
- `keyword`: string; expression - 后端选项查询关键字
- `unitCode`: string; expression - 可选所属机构编码；也可仅使用权限表达式过滤
- `includeSubUnits`: boolean; expression; default=false - 限定机构时是否包含下级机构
- `formula`: string; expression - 服务端权限表达式；与 formulaCode 按后端约定选择其一
- `formulaCode`: string; expression - 已保存的权限表达式编码
- `calcParams`: object; expression - 权限表达式计算参数
- `pageNo`: number; expression; default=1 - 选项查询页码
- `pageSize`: number; expression; default=200 - 选项查询每页数量

## Events

- `onChange`: 机构人员编码变化时触发 Params: value:string | string[].

## Children

- type: `none`
