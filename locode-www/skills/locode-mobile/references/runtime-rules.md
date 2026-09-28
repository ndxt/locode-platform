# Mobile Runtime Rules

- Mobile text display uses mobile components and scalar content only: list rows use
  `List.Item.children`, `List.Item.props.title`, `List.Item.props.description`, and
  `List.Item.props.extra`; long or width-constrained text uses `Ellipsis`; status text uses
  `Tag`/`Badge`; detail fields use `List.Item` rows or plain scalar `children`. Never generate
  `Typography.*` for mobile pages.

- Component ActionChains live in `events` for contract-declared events. If a mobile contract declares
  a callback as a `function` prop, bind the prop to a page method expression instead of inventing an
  event key; for example `PullToRefresh.props.onRefresh: "{{ handleRefresh }}"` and
  `InfiniteScroll.props.loadMore: "{{ loadMore }}"`. These methods must be Promise-safe and keep
  cleanup in `onFinally`.

- ActionChains may only use actions from the shared action contract/runtime. Use `message` for short
  feedback and `confirm` or a state-controlled `Dialog` component for destructive confirmations.
  Never generate unsupported action types such as `toast`, `dialog`, or `setFieldsValue`.

- Use `callGateway` for API calls. Set `method` for POST/PUT/DELETE/PATCH APIs.

- Use `Model` for embedded reusable pages if needed; never use `PageEmbed`.

- Use PageSchema node directives for structure: `if`, `show`, and `loop` belong on component nodes.
  Repeated records must be a static SchemaNode with `loop.data`, `loop.itemKey`, `loop.indexKey`,
  and `loop.key`; do not generate repeated components with `children: "{{ state.list.map(...) }}"`
  or any expression that returns `{ component, props, events, children }` objects.

- `children` expressions are only for scalar/text content such as `"{{ record.userName }}"`.
  Component subtrees must be literal `children` arrays so the compiler can bind `events`, `if`,
  `show`, `loop`, ids, selection, and Model references correctly.

- The `event` variable exists only while executing a component event ActionChain. Do not read
  `event.*` from render-time expressions such as `props`, `children`, `if`, `show`, `loop.data`, or
  `loop.key`; pass event values from `events.*[].params` into methods instead.

- Multi-argument component events expose `event` as an array. For mobile action events such as
  `SwipeAction.onAction`, `Dialog.onAction`, `Modal.onAction`, and `ActionSheet.onAction`, read the
  action object as `event[0]` and the key as `event[0].key`; never generate `event.action.key`.

- Preserve `locode-page` expression rules: `{{ ... }}`, `state.*`, `params.*`, method `params.*`,
  gateway `response`/`error`, dialog `dialogPayload`, and component event `event`.
