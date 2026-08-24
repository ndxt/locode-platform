# DictionaryPicker

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `locode.DictionaryPicker`
- usageScenario: 从平台数据字典中选择业务编码，值为 dataCode

## Props

- `value`: any; expression - 当前系统编码；单选为 string，多选为 string[]
- `defaultValue`: any; expression - 默认系统编码
- `mode`: enum; expression; enum=multiple - 留空为单选，multiple 为多选
- `placeholder`: string; expression; default=请选择数据字典 - 占位提示
- `allowClear`: boolean; expression; default=true - 是否允许清除
- `showSearch`: boolean; expression; default=true - 是否允许按名称和编码搜索
- `disabled`: boolean; expression; default=false - 是否禁用
- `topUnit`: string; expression - 兼容旧页面和本地缓存命名空间；服务端始终使用认证租户，不能据此跨租户查询
- `className`: string; expression - 自定义类名
- `style`: object; expression - 自定义样式
- `keyword`: string; expression - 后端选项查询关键字
- `pageNo`: number; expression; default=1 - 选项查询页码
- `pageSize`: number; expression; default=200 - 选项查询每页数量
- `catalogCode`: string; required; expression - 数据字典 catalogCode；运行时通过统一选项接口读取条目

## Events

- `onChange`: 数据字典编码变化时触发 Params: value:string | string[].

## Children

- type: `none`
