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
