# Mobile Detail Recipe

Use this for mobile detail pages.

## Components

- `NavBar`: title/back/actions.
- Fixed page shell from `golden-detail.md`: `NavBar`, one scrollable content area, optional bottom
  action bar.
- `Card`: group key information.
- `List`/`List.Item`: key-value-like detail rows.
- `Collapse`: optional secondary sections.
- `Steps`: progress or process state.
- `Image`/`ImageViewer`: images and attachments.
- `Tag`/`Badge`: status.
- `Footer`: bottom supporting text or links.

## Rules

- Convert desktop `Descriptions` to grouped `List.Item` rows or cards.
- Keep the most important fields near the top: title, primary identifier, status `Tag`/`Badge`, and
  one short summary.
- Use `ActionSheet` or `Popup` for secondary actions instead of many inline buttons.
- Long detail sections should scroll vertically; do not create horizontal overflow.
- Use `Collapse` for secondary groups and long metadata. Do not stack many operation buttons between
  information rows.
- Use `Skeleton` for initial loading and `ErrorBlock` for page-level load failure.
