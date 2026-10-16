# Mobile Detail Recipe

Use this for mobile detail route pages.

## Components

- `SafeArea(position="top")` + `NavBar` (or `*-header` row): placed as the first direct children of
  the root shell for title/back/actions (`{ "type": "navigate", "back": true }`), compatible with
  both standalone H5 and `mobile-shell` auto-stripping.
- Fixed page shell from `golden-detail.md`: leading `SafeArea(top)` + header, one scrollable content
  area (with `12px–16px` bottom margin on rounded sheet containers), optional bottom action bar, and
  a trailing `SafeArea(position="bottom")` at the end of the root shell.
- `Card`: group key information.
- `List`/`List.Item`: key-value-like detail rows.
- `Collapse`: optional secondary sections.
- `Steps`: progress or process state.
- `Image`/`ImageViewer`: images and attachments.
- `Tag`/`Badge`: status.
- `Footer`: bottom supporting text or links.

## Rules

- Convert desktop `Descriptions` to grouped `List.Item` rows or cards.
- Convert desktop text components to mobile-native text placement. Do not use `Typography.Text`,
  `Typography.Title`, or `Typography.Paragraph`; they are PC/general contracts and are unknown in the
  mobile runtime.
- Detail titles and values should be scalar `children`, `List.Item.children`, `List.Item.description`,
  or `Ellipsis` for long text. Use `Tag`/`Badge` for status values and `Avatar`/`Image` only for
  media, not as a reason to introduce Typography.
- Keep the most important fields near the top: title, primary identifier, status `Tag`/`Badge`, and
  one short summary.
- Load the detail from the real business primary key declared in `params`/`paramsSchema`; the list
  route jump must pass the same key through both `to.query` and `to.params`.
- Detail-to-edit navigation and detail-page mutation APIs must not depend only on
  `state.detail.<primaryKey>`. Use `state.detail.<primaryKey> || params.<primaryKey>` so the page
  still works if the detail API response omits the primary key.
- Use `lifecycle.onShow` to handle mutation returns from edit pages. Check `event.result.changed`
  and the matching primary key before reloading detail, so plain back/cancel restores the cached
  detail page without unnecessary requests.
- Use `ActionSheet` or `Popup` for secondary actions instead of many inline buttons.
- Long detail sections should scroll vertically; do not create horizontal overflow.
- Use `Collapse` for secondary groups and long metadata. Do not stack many operation buttons between
  information rows.
- Use `Skeleton` for initial loading and `ErrorBlock` for page-level load failure.
- Use `Popup` only for short contextual detail snippets. Long, shareable, or action-heavy detail
  content belongs in this route page pattern.
