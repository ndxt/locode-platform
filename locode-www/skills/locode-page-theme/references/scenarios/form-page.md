# Form Page Recipe

Use for create, edit, settings, and long input tasks.

## Layout Selection

- Basic form: fewer than 8 fields, one subject, low complexity. Use a single white panel and one-column reading order.
- Weak grouping: related short fields can share one row, but keep the reading order obvious.
- In-area grouping: many fields with clear categories. Use section titles and `Divider` inside one panel.
- Card grouping: use adjacent cards only when content is more than two screens or categories are clearly independent.
- Settings: fewer than 7 settings usually need no grouping; 7 to 15 can use groups; more than 15 should use `Tabs`.

## Visual Rules

- Keep labels short and consistent. Avoid placeholder text that repeats the label.
- Primary submit action comes first. Cancel/reset actions are secondary.
- Put help text near the field only when terminology is uncommon or the consequence is important.
- Use one form density across a page. Do not mix many field widths without a reason.
- For edit dialogs or drawers, keep the child form visually lighter than full-page forms.

## Basic Shell Fragment

```json
{
  "component": "Container",
  "props": {
    "direction": "vertical",
    "gap": 16,
    "style": {
      "background": "#f5f7fa",
      "padding": 24,
      "minHeight": "100%",
      "boxSizing": "border-box"
    }
  },
  "children": []
}
```

## Form Panel Fragment

```json
{
  "component": "Card",
  "props": {
    "title": "基本信息",
    "bordered": false,
    "style": {
      "maxWidth": 960,
      "borderRadius": 8,
      "border": "1px solid #edf0f5"
    }
  },
  "children": []
}
```

## Action Bar Fragment

```json
{
  "component": "Flex",
  "props": {
    "justify": "flex-end",
    "align": "center",
    "gap": 8,
    "style": {
      "paddingTop": 8
    }
  },
  "children": []
}
```
