# ConfigProvider

Source: `packages/schema/contracts/page`

- category: `other`
- runtimeType: `antd.ConfigProvider`

## Props

- `autoInsertSpaceInButton`: boolean; expression - 设置 Button 的子元素在两个汉字之间是否添加空格
- `componentDisabled`: boolean; expression - 设置所有子组件的 disabled
- `componentSize`: enum; expression; enum=small | middle | large - 设置所有子组件的大小
- `csp`: object; expression - 设置 Content Security Policy 配置
- `direction`: enum; expression; default=ltr; enum=ltr | rtl - 设置组件的布局方向
- `getPopupContainer`: function - 指定弹出框的父级容器
- `getTargetContainer`: function - 设置 Affix 的目标容器
- `locale`: object; expression - 语言包配置
- `popupMatchSelectWidth`: any; expression; default=true - 下拉菜单和选择器同宽
- `popupOverflow`: enum; expression; default=viewport; enum=viewport | scroll - Select 类组件弹层展示逻辑
- `prefixCls`: string; expression; default=ant - 设置统一样式前缀
- `renderEmpty`: function - 自定义组件空状态
- `theme`: object; expression - 设置主题
- `virtual`: boolean; expression; default=true - 设置虚拟滚动
- `warning`: object; expression - 设置警告等级
- `form`: object; expression - 设置 Form 的配置
- `input`: object; expression - 设置 Input 的配置
- `pagination`: object; expression - 设置 Pagination 的配置
- `space`: object; expression - 设置 Space 的配置
- `table`: object; expression - 设置 Table 的配置
- `select`: object; expression - 设置 Select 的配置
- `button`: object; expression - 设置 Button 的配置
- `wave`: object; expression - 设置水波纹效果配置

## Events

- none

## Children

- type: `nodes` - 应用内容

