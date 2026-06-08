# Mobile Search Filter Recipe

Use this for compact mobile search and filters.

## Patterns

- Simple keyword: `SearchBar` with `events.onSearch` calling `handleSearch`.
- Few status options: `Tabs`, `CapsuleTabs`, `Segmented`, or `Selector`; keep them compact and in
  the fixed header zone only when they are high-frequency.
- Many filters: `Popup` containing a vertical `Form`, or `Dropdown` with filter panels.
- Date/range filters: `CalendarPicker`, `DatePicker`, or `Picker` depending on precision.
- Cascading filters: `Cascader`, `CascaderView`, `TreeSelect`, or `CascadePicker`.

## Rules

- Reset search state and `pagination.pageNo` before querying.
- Do not place a wide PC-style multi-column Form above the list.
- Do not show all search conditions by default on management lists. Keep a compact filter entry in
  `NavBar.right` or below `NavBar`, then show advanced filters in `Popup`/`Dropdown`.
- The filter entry must remain reachable after record scrolling; place it outside the scrollable list
  region.
- For immediate filters, call `query` with explicit filters in method params; do not rely on state
  being updated synchronously after `setState`.
