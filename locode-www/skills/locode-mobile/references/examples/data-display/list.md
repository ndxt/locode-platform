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
      ]
    }
  ]
}
```

For a simple settings-style list without data looping, use literal `List.Item` children and place
navigation or command ActionChains under each item's `events.onClick`.

For a user list with avatar, use `List.Item.prefix` only after reading the selected image/avatar
component contract. The list row is still `List.Item`; do not replace the row with `Card`.

## Enhanced Management List Patterns

Use these snippets only when the source page actually has search, many page commands, or batch
operations. Basic management lists can keep the smaller structure above.

Search entry plus search mode:

```json
{
  "id": "navbar",
  "component": "NavBar",
  "props": {
    "right": [
      {
        "id": "open-search",
        "component": "Button",
        "props": {
          "fill": "none",
          "size": "small"
        },
        "events": {
          "onClick": [
            {
              "type": "setState",
              "key": "searchMode",
              "value": true
            }
          ]
        },
        "children": "搜索"
      }
    ]
  },
  "children": "{{ state.selectionMode ? '已选 ' + (state.selectedKeys || []).length + ' 项' : '用户列表' }}"
}
```

```json
{
  "id": "search-panel",
  "component": "Container",
  "show": "{{ state.searchMode }}",
  "children": [
    {
      "id": "keyword-search",
      "component": "SearchBar",
      "props": {
        "value": "{{ state.keyword || '' }}",
        "placeholder": "搜索登录名或姓名"
      },
      "events": {
        "onSearch": [
          {
            "type": "callMethod",
            "name": "handleSearch",
            "params": {
              "keyword": "{{ event }}"
            }
          }
        ]
      }
    },
    {
      "id": "cancel-search",
      "component": "Button",
      "props": {
        "fill": "none"
      },
      "events": {
        "onClick": [
          {
            "type": "setState",
            "key": "searchMode",
            "value": false
          }
        ]
      },
      "children": "取消"
    }
  ]
}
```

More-actions entry:

```json
{
  "id": "more-popover",
  "component": "Popover",
  "props": {
    "placement": "bottom-end",
    "content": {
      "id": "more-actions",
      "component": "List",
      "children": [
        {
          "id": "enter-selection",
          "component": "List.Item",
          "events": {
            "onClick": [
              {
                "type": "callMethod",
                "name": "enterSelectionMode"
              }
            ]
          },
          "children": "多选"
        },
        {
          "id": "open-recycle",
          "component": "List.Item",
          "events": {
            "onClick": [
              {
                "type": "callMethod",
                "name": "openRecycleBin"
              }
            ]
          },
          "children": "回收站"
        }
      ]
    }
  },
  "children": [
    {
      "id": "more-button",
      "component": "Button",
      "props": {
        "fill": "none",
        "size": "small"
      },
      "children": "更多"
    }
  ]
}
```

Selectable row:

```json
{
  "id": "record-item",
  "component": "List.Item",
  "props": {
    "clickable": true,
    "arrowIcon": "{{ !state.selectionMode }}",
    "prefix": {
      "id": "record-checkbox",
      "component": "Checkbox",
      "show": "{{ state.selectionMode }}",
      "props": {
        "checked": "{{ (state.selectedKeys || []).includes(record.userCode) }}"
      },
      "events": {
        "onChange": [
          {
            "type": "callMethod",
            "name": "toggleRecordSelection",
            "params": {
              "checked": "{{ event }}",
              "record": "{{ record }}"
            }
          }
        ]
      }
    }
  },
  "events": {
    "onClick": [
      {
        "type": "callMethod",
        "name": "handleRecordClick",
        "params": {
          "record": "{{ record }}"
        }
      }
    ]
  },
  "children": "{{ record.userName || record.loginName || '-' }}"
}
```

Batch action bar:

```json
{
  "id": "batch-action-bar",
  "component": "Container",
  "show": "{{ state.selectionMode && (state.selectedKeys || []).length > 0 }}",
  "children": [
    {
      "id": "batch-delete",
      "component": "Button",
      "props": {
        "color": "danger",
        "fill": "none"
      },
      "events": {
        "onClick": [
          {
            "type": "confirm",
            "title": "确认删除",
            "content": "{{ '删除已选 ' + (state.selectedKeys || []).length + ' 项？' }}",
            "onOk": [
              {
                "type": "callMethod",
                "name": "batchDelete"
              }
            ]
          }
        ]
      },
      "children": "删除"
    },
    {
      "id": "batch-safe-bottom",
      "component": "SafeArea",
      "props": {
        "position": "bottom"
      }
    }
  ]
}
```

## Official Section Index

- 何时使用
- List
- List.Item
- FAQ
- 列表能否支持虚拟滚动？
- 列表能否支持拖拽排序？
