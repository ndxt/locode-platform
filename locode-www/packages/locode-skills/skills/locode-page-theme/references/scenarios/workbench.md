# Workbench Recipe

Use for application home pages, personal workspaces, and role-based landing pages in an admin shell.

## Layout

- First screen: greeting or role summary, core data, shortcuts, to-do list, and focus modules.
- Module count: keep the main workbench to 5-9 modules.
- Left area: user tasks, to-do items, recent activity, frequently used modules.
- Right area: announcements, progress, ranking, help, or operational hints.

## Visual Rules

- Prioritize shortest paths to frequent work. Shortcuts should be obvious and compact.
- Role-specific workbenches are better than generic dashboards when users have different responsibilities.
- Use `Card` for each independent module; keep titles short.
- Use `Timeline` for recent activity and `Table` for structured to-dos.
- Empty first-use modules should guide the next action without large marketing copy.

## Workbench Grid Fragment

```json
{
  "component": "Row",
  "props": {
    "gutter": 16
  },
  "children": [
    {
      "component": "Col",
      "props": {
        "span": 16
      },
      "children": []
    },
    {
      "component": "Col",
      "props": {
        "span": 8
      },
      "children": []
    }
  ]
}
```

## Shortcut Module Fragment

```json
{
  "component": "Card",
  "props": {
    "title": "快捷入口",
    "size": "small",
    "variant": "borderless",
    "style": {
      "borderRadius": 8,
      "border": "1px solid #edf0f5"
    }
  },
  "children": []
}
```
