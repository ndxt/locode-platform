# Platform UI languages

`@shenbi/i18n` owns the shared `zh-CN` / `en-US` instance. Register a plugin's
namespace before rendering it and keep both resource sets together. UI translations
do not translate backend messages, execution logs, user documents or application data.

The package root includes the Web Ant Design adapter. `@shenbi/i18n/core` exposes
the same instance, resources and React language hooks without importing Ant Design
or React DOM, for React Native and framework-independent consumers.

The shared instance initializes once. During hot reload, only the public resource
bundles are replaced (including removed keys); plugin namespaces, the current
language and resource-store subscriptions are preserved. Updates continue through
the host's normal module refresh without resetting the instance.

`useCurrentLocale` subscribes to the shared language store. `useAntdLocale` uses a
synchronous locale mapping so a language change cannot be overwritten by a late
dynamic import. Existing workspace language preferences remain owned by the host.

Plugin contribution text may use string getters that resolve the current namespace
on access. Keep plugin instances and business callbacks stable; language changes
must not recreate stores, activate plugins or write translated labels into documents.

`useDisplayMessageState` retains a string or a resolver for displayed local feedback.
Keep raw backend strings opaque. `createDisplayError` resolves frontend-owned local
messages on access; use a separate display descriptor when the canonical error is
also used by protocol matching, logs, or persisted recovery records.

`useLocaleFormErrors` is for forms with local validators only. It rechecks fields
that already have errors after a language change, preserving values and touched
state. Do not use it to repeat remote validation or submit a form.

Run `pnpm i18n:check` for paired resources and the audited UI scope. Add exact
source exclusions only for reviewed business content or technical text, and record
the reason. The check deliberately catches both English and Chinese literals.
