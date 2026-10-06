# Issues Editor Plugin

Issues owns issue navigation, filters, statistics, compose and detail views. Clicking its activity
entry opens the issue list; mounting the sidebar only loads data and never changes the active tab.

`createIssuesPlugin({ secondarySection, relatedViewIds })` accepts an optional embedded sidebar
renderer and associates additional workbench views with Issues. Preview injects the test-center
instance; Issues has no dependency on that plugin and adds no `PluginContext` services.

The two sections start at 40% / 60%, scroll independently, and support collapse, pointer resizing,
arrow keys (Shift for larger steps), Home and End. Both renderers stay mounted when collapsed.
Layout is stored via workspace-scoped plugin persistence in namespace `issues`, key
`sidebar-layout:<secondarySection.id>`. Navigation data and test execution remain owned by their plugins.

Visible platform text uses the `pluginIssues` namespace registered by `src/i18n.ts`. Manifest
labels use getters so one plugin instance, its store and its save registry survive locale changes.
Fixed list/statistics/compose tabs opt into live contribution labels; issue detail tabs keep their
number and user supplied title. Components subscribe with `useTranslation('pluginIssues')`.

Locale changes only affect navigation, controls, template cards, validation labels, chart series,
resource hint chrome and date formatting. Issue titles/body/comments, resource names, member names,
user labels, backend errors, template Markdown scaffolds and saved markers (`@页面`, `@接口`,
`#locode-resource`, `#locode-file`) retain their original values. `templates.ts` defines canonical
business content; presentation translations must never be copied into template serialization.
English mode can therefore show Chinese headings/guidance or original Chinese issue content inside
the Markdown body. Those saved values are business content rather than untranslated platform controls.
