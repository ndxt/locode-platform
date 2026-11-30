# 会话数据 — Usage

## Runtime Notes

- This node is not a "get current session" node.
- Read `__session_user.userCode` or `__session_user.userName` directly for the authenticated user.
  The available user, API and login audit fields are listed in [Context Roots](../../value-expressions.md#context-roots).
- Backend defaults missing `optType` to `sessionData`, which means "modify session data".
  `optType=sessionData` must provide non-empty `config.sessionData`; otherwise backend reports
  `sessionData` as blank.
- Use this node only for `login`, `logout`, `kickOthers`, or explicit session data modification.
