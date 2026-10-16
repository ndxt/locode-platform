# Golden Mobile Detail Pattern

Use this as the default route page pattern for mobile detail pages and PC Descriptions/detail
conversions.

## Page Skeleton

- Root `Container`: full-height column (`height: "100dvh"` or `"100vh"`, `overflow: "hidden"`),
  phone width, background `#f5f5f5`.
- Leading `SafeArea(position="top")` + fixed `NavBar` (or `*-header` row `Container`): placed as the
  first direct children of the root `Container` so standalone H5 shows the title/back bar while
  `mobile-shell` automatically strips them and uses the native navigation bar. Back must use
  `{ "type": "navigate", "back": true }`.
- Scroll zone: flex child with vertical scroll; content uses grouped `Card`, `List`, or `Collapse`.
  When wrapping content in a rounded sheet container, keep `margin: "0 12px 12px"` (or `16px` bottom
  margin) above the bottom action bar / `SafeArea(bottom)`.
- Optional bottom action bar + mandatory `SafeArea(position="bottom")`: use a bottom action bar for
  one or two high-frequency actions (`padding: "4px 16px 12px"`), and always place
  `SafeArea(position="bottom")` (id `*-safe-bottom`) at the very bottom of the root shell (or inside
  the bottom action bar) so detail sheets and buttons stay clear of the system gesture bar even when
  action buttons are hidden.

## Information Hierarchy

- Put the entity title, primary identifier, and status `Tag`/`Badge` in the first card.
- Detail header text must be mobile-native: use plain scalar `children` inside the header container,
  `List.Item` content, or `Ellipsis` when truncation is needed. Do not use desktop
  `Typography.Text`, `Typography.Title`, or `Typography.Paragraph`.
- If the first card includes an avatar or icon, pair `Avatar`/`Image` with scalar text nodes or
  `Ellipsis`; avoid the PC pattern `Avatar + Typography.Text`.
- Detail pages accept the real business primary key in `params`/`paramsSchema` and load detail data
  from `params.<primaryKey>`.
- Convert PC `Descriptions` to grouped `List.Item` rows or compact cards.
- Keep labels short and values readable; hide secondary or long fields in `Collapse` sections.
- Attachments and images use `Image`/`ImageViewer`; process state uses `Steps`.

## Actions

- Keep at most one primary visible action near the title or bottom action bar.
- Use `ActionSheet` for multiple contextual actions and `Dialog` for destructive confirmation.
- Do not stack many inline buttons between detail fields; actions should not interrupt reading.
- Edit from detail navigates to the route form page with the same primary key in both `to.query` and
  `to.params`. Use a fallback expression such as
  `{{ state.detail.userCode || params.userCode }}` instead of reading only `state.detail.userCode`.
  Use the same fallback for enable/disable/delete API payloads when the route already carries the
  key.
- Add `lifecycle.onShow` for cached-route mutation returns. If `event.result.changed` is true and
  `event.result.primaryKey` matches `state.detail.<primaryKey> || params.<primaryKey>`, rerun the
  detail loading method so edited fields are visible after returning from the form page. For delete
  results, navigate back or show a deleted-state message instead of displaying stale detail fields.

## Empty/Error

- Use `Skeleton` while loading important detail data.
- Use `ErrorBlock` for page-level load failure and provide a retry action when possible.
- Do not generate long detail content in a list-local `Popup` by default. Use `Popup` only for short,
  contextual summaries that do not need direct route access or nested actions.
