# Mobile Overlay Rules

- Use supported feedback actions/components according to interruption level: `message` action for
  short feedback, `confirm` action or state-controlled `Dialog` for confirmation, and `Modal`,
  `Popup`, `ActionSheet`, or `ErrorBlock` for visible mobile UI patterns.

- Do not put mobile `Popup`/`Dialog`/`Modal`/`ActionSheet` into top-level `dialogs` with
  `props.visible: false` or `props.visible: "{{ state.xxx }}"`. Top-level `dialogs` are mounted by
  `modal`/`drawer` action state, while Ant Design Mobile overlays render from `visible`. Prefer
  placing mobile overlays in `body` with `props.visible` bound to explicit state and opening/closing
  with `setState`; if a top-level dialog is deliberately used, set `props.visible` to `true` while it
  is mounted and open/close it only with `modal` actions.
