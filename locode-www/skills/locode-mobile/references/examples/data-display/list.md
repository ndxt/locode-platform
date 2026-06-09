# List Examples

- status: `已完成`
- componentRef: `../components/data-display/list.md`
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

## Official Pattern Extracts

- Basic list: official TSX uses `<List><List.Item>1</List.Item></List>`.
- Clickable list: official TSX puts the tap handler on `List.Item`, with optional `prefix`.
- Complex list: official TSX uses `List.Item.extra`, `description`, `title`, `clickable`, and
  `arrowIcon` instead of nested desktop text components.
- User list: official TSX maps data to repeated `List.Item` with `prefix` and `description`.
- Card list: official TSX uses `<List mode="card">`, not one standalone `Card` per row.
- Swipe rows: official SwipeAction demo uses `<List><SwipeAction><List.Item /></SwipeAction></List>`.

## Locode Translation Patterns

Use this default structure for generated management lists:

```json
{
  "id": "record-list",
  "component": "List",
  "props": {
    "mode": "card"
  },
  "children": [
    {
      "id": "record-swipe",
      "component": "SwipeAction",
      "loop": {
        "data": "{{ state.listData }}",
        "itemKey": "record",
        "indexKey": "index",
        "key": "{{ record.userCode }}"
      },
      "props": {
        "rightActions": "{{ [{ key: 'edit', text: '编辑', color: 'primary' }, { key: 'delete', text: '删除', color: 'danger' }] }}"
      },
      "events": {
        "onAction": [
          {
            "type": "callMethod",
            "name": "handleSwipeAction",
            "params": {
              "actionKey": "{{ event[0].key }}",
              "record": "{{ record }}"
            }
          }
        ]
      },
      "children": [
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
                  "pageId": "1234abcd",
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
      ]
    }
  ]
}
```

For a simple settings-style list without data looping, use literal `List.Item` children and place
navigation or command ActionChains under each item's `events.onClick`.

For a user list with avatar, use `List.Item.prefix` only after reading the selected image/avatar
component contract. The list row is still `List.Item`; do not replace the row with `Card`.

## Official Section Index

- 何时使用
- List
- List.Item
- FAQ
- 列表能否支持虚拟滚动？
- 列表能否支持拖拽排序？
