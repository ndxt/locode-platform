# Golden Mobile Detail Pattern

Use this as the default pattern for mobile detail pages and PC Descriptions/detail conversions.

## Page Skeleton

- Root `Container`: full-height column, phone width, background `#f5f5f5`.
- Fixed `NavBar`: title/back and one compact primary action or more-action trigger.
- Scroll zone: flex child with vertical scroll; content uses grouped `Card`, `List`, or `Collapse`.
- Optional bottom action bar: use for one or two high-frequency actions, with `SafeArea(bottom)`.

## Information Hierarchy

- Put the entity title, primary identifier, and status `Tag`/`Badge` in the first card.
- Convert PC `Descriptions` to grouped `List.Item` rows or compact cards.
- Keep labels short and values readable; hide secondary or long fields in `Collapse` sections.
- Attachments and images use `Image`/`ImageViewer`; process state uses `Steps`.

## Actions

- Keep at most one primary visible action near the title or bottom action bar.
- Use `ActionSheet` for multiple contextual actions and `Dialog` for destructive confirmation.
- Do not stack many inline buttons between detail fields; actions should not interrupt reading.

## Empty/Error

- Use `Skeleton` while loading important detail data.
- Use `ErrorBlock` for page-level load failure and provide a retry action when possible.
