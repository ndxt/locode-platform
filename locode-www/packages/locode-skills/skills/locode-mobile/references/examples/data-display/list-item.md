# List.Item Examples

- status: `已完成`
- componentRef: `../components/data-display/list-item.md`
- officialDoc: <https://mobile.ant.design/zh/components/list/>
- officialSource: <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/list/index.zh.md>
- demosSourceDir: <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/list/demos>

## Progressive Rule

- Read this file only after the component contract is selected for the page.
- Use the demo titles to choose the smallest official example to inspect.
- Open the linked source only when the local contract summary is not enough.
- Do not copy React callback functions into Locode JSON; translate behavior into `events` ActionChains.

## Official Demo Index

- `demos/demo1.tsx` - 基础用法 / 可点击列表 / 复杂列表 / 副标题信息A / 禁用状态 / 自定义箭头 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/list/demos/demo1.tsx>
- `demos/demo3.tsx` - 卡片列表 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/list/demos/demo3.tsx>
- `demos/demo2.tsx` - 用户列表 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/list/demos/demo2.tsx>
- `demos/demo4.tsx` - 结合 react-virtualized 实现长列表 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/list/demos/demo4.tsx>
- `demos/demo5.tsx` - 结合 react-beautiful-dnd 实现拖拽排序 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/list/demos/demo5.tsx>

## Prop Translation Guide

- Official `{children}` main text -> Locode `children`: `"{{ record.userName || '-' }}"`.
- Official `title` -> Locode `props.title`: use when a row needs a separate title above main
  content; otherwise keep primary text in `children`.
- Official `description` -> Locode `props.description`: one short secondary line, such as login name
  or date. Put extra fields in the detail route page.
- Official `extra` -> Locode `props.extra`: status `Tag`/`Badge`, small value, or secondary command.
- Official `prefix` -> Locode `props.prefix`: avatar, icon, checkbox, or selection affordance.
- Official `clickable`/arrow rows -> Locode `props.clickable: true` and `props.arrowIcon: true`,
  with navigation in `events.onClick`.
- Official React `onClick={() => ...}` -> Locode `events.onClick` ActionChain. Never put callback
  functions or ActionChain arrays into `props.onClick`.

## Locode Row Examples

Clickable drill-down row:

```json
{
  "id": "record-item",
  "component": "List.Item",
  "props": {
    "clickable": true,
    "arrowIcon": true,
    "description": "{{ '登录名：' + (record.loginName || '-') }}",
    "extra": {
      "id": "record-status",
      "component": "Tag",
      "props": {
        "color": "{{ record.status === 'T' ? 'success' : 'danger' }}",
        "fill": "outline",
        "round": true
      },
      "children": "{{ record.status === 'T' ? '正常' : '禁用' }}"
    }
  },
  "events": {
    "onClick": [
      {
        "type": "navigate",
        "to": {
          "pageId": "1234abcd0001",
          "query": {
            "userCode": "{{ record.userCode }}"
          },
          "params": {
            "userCode": "{{ record.userCode }}"
          }
        }
      }
    ]
  },
  "children": "{{ record.userName || record.loginName || '-' }}"
}
```

Row with explicit truncated title:

```json
{
  "id": "record-item",
  "component": "List.Item",
  "props": {
    "description": "{{ record.description || '-' }}"
  },
  "children": [
    {
      "id": "record-title",
      "component": "Ellipsis",
      "props": {
        "content": "{{ record.title || '-' }}",
        "rows": 1
      }
    }
  ]
}
```

Do not use `Typography.Text` inside mobile rows. It is a desktop component and may render as
`未知组件` in the mobile runtime.

## Official Section Index

- 何时使用
- List
- List.Item
- FAQ
- 列表能否支持虚拟滚动？
- 列表能否支持拖拽排序？
