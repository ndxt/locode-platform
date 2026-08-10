# Application Map Editor Plugin

Application-level planning and discovery map for the Locode shell. The plugin replaces the built-in
`sitemap` placeholder with a workbench view, primary outline/palette panel, and inspector tab.

It persists one map per application through `/app/module/applicationMap/{applicationId}`. Page
schemas remain the runtime source of truth; the map keeps authored intent (`spec`) separate from
scanner evidence (`observed`) so rescans never erase business descriptions or manual layout.
