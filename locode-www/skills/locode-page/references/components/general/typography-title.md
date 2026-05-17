# Typography.Title

Source: `packages/schema/contracts/page`

- category: `general`
- runtimeType: `antd.Typography.Title`

## Props

- `level`: enum; expression; default=1; enum=1 | 2 | 3 | 4 | 5 - 标题级别（h1-h5）
- `type`: enum; expression; enum=secondary | success | warning | danger - 文本类型
- `code`: boolean; expression; default=false - 代码样式
- `copyable`: any; expression; default=false - 是否可复制
- `delete`: boolean; expression; default=false - 删除线样式
- `disabled`: boolean; expression; default=false - 禁用状态
- `editable`: any; expression; default=false - 是否可编辑
- `ellipsis`: any; expression; default=false - 自动溢出省略
- `mark`: boolean; expression; default=false - 标记样式
- `italic`: boolean; expression; default=false - 斜体
- `underline`: boolean; expression; default=false - 下划线

## Events

- `onClick`: 点击事件 Params: event:MouseEvent.

## Children

- type: `text` - 标题内容

