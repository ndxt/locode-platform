# Page semantic acceptance

Use for actual page interaction/visual acceptance. Map visible properties/actions to form/list/
detail fields, real primary keys, API references, code/display bindings and page/Model inputs.
Hidden required fields need an evidenced value source, not invented defaults. Compare metadata
required/default behavior with actual form collection and API payloads.

Open the current page, including the relevant parameterized/edit path. Observe labels, layout,
controls, async edit echo, collected submit values, the real request/response and saved-data
readback. Exercise requested search/reset/paging and row actions. A page need not show every
model property; inspect its detail/form dependencies before declaring missing coverage.

For embedded forms, verify awaited submit failure keeps the dialog open and successful submit
refreshes the parent and closes it. Use the matching recipes from the Skill entry and `checklist.md`
for bindings and structure. Static JSON or a mock-only test cannot prove live persistence, role
behavior or visual quality. Record the actual runtime/build and target version observed.
