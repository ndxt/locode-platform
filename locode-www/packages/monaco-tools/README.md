# Monaco tools

The content and diff editor wrappers share the platform locale from `@shenbi/i18n/core`.
The active Applications, LocodeShell and Preview Vite configurations install
`monacoLocalePlugin()` from `vite-locale-plugin.mjs`. Other hosts must install this
plugin as well. It excludes Monaco from dependency prebundling so that its scoped
ESM NLS calls can be transformed.

`nls-index.json` and the `builtin:` resource entries come from the installed
**monaco-editor 0.38.0**, commit
`0e330ae453813de4e6cf272460fb79c7117073d0`,
`dev/nls.metadata.json` and `min/vs/editor/editor.main.nls.zh-cn.js`.
Copyright Microsoft Corporation; released under the
[MIT license](https://github.com/microsoft/monaco-editor/blob/v0.38.0/LICENSE).
The library version is pinned to the reviewed source. The plugin rejects other
versions and changed source messages. An upgrade requires regenerating both
resource languages and reviewing the scoped adapter tests together.

The adapter supplies semantic `module#key` references at build time. Runtime
translation uses those references; it does not search or replace arbitrary
English strings. Lazy descriptors preserve lexical `this`, original identifiers
and caller overrides. Weak references refresh existing menu actions, accessible
labels and Find controls when the locale changes. The editor and model are not
destroyed, recreated, or changed by a language switch.

Run `test` for formatter and scoped NLS tests. Run `test:e2e:locale` for the
isolated browser fixture on port 5191. It verifies an open menu and Find widget in
both languages, unchanged editor/model identity and selection, preserved query
and source data, no content edits caused by switching, and the existing model's
undo history. The fixture requires an installed Playwright Chromium browser.
