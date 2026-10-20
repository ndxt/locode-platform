# Vditor tools

`VditorContent`, `VditorDialog` and `VditorPreview` wrap the installed Vditor editor and Locode uploads.
The platform locale owns the default editor placeholder, loading state, dialog controls, upload
validation and vendor toolbar/popover labels through the `vditorTools` namespace.

Both editor and preview default to the current Vite public base plus `vendor/vditor`, rather than
Vditor's public CDN. Every Vite host using these wrappers must install `vditorAssetsPlugin()` from
`vite-assets-plugin.mjs`; preview, locode-shell and applications already do so. The plugin serves
the installed package in development and emits its runtime JS, themes, fonts, emoji and license
into the production output. Neither the browser nor the asset plugin downloads these assets from
the Internet. A caller-supplied editor `options.cdn` remains an explicit override.

Content can still link to external images, video or other user-selected URLs. Vditor's optional
PlantUML renderer uses the public PlantUML service; use Mermaid for diagrams in offline documents.
The toolbar's vendor help link also requires Internet access.

Vditor 3.11.3 exposes no language setter. `vditor-locale.ts` updates its current options/global
dictionary and mounted library controls in place. Locale changes do not recreate the editor or call
`setValue`: Markdown, undo history, selection and input callbacks remain intact. Initialization
uses the latest locale even if the language changes before the asynchronous editor is ready.

Editor chrome uses Vditor's `classic` / `dark` themes; Markdown content uses its distinct `light` /
`dark` themes. The wrappers map `classic` to content `light`, including preview and later theme
switches. An explicit `theme` selects a local palette, preferring the host's `--ide-bg`, `--ide-text`
and `--ide-border` tokens, so unrelated inherited tokens cannot turn a classic editor's toolbar dark
or its headings white. Automatic themes retain the existing IDE palette.

The adapter targets toolbar/popover chrome, the outline title and editable placeholder/ARIA
attributes. It excludes editable text, preview content, user heading outlines, hint results and
popover input values. Caller supplied dialog titles/placeholders, resource names and backend upload
messages retain their original values. When updating Vditor, check the installed locale catalogs and
these runtime DOM targets together, and rerun the locale/history regression tests.
