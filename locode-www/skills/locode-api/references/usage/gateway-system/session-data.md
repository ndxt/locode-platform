# 会话数据 — Usage

## Runtime Notes

- This node is not a "get current session" node.
- To read the current login context in normal APIs, use value expressions such as
  `__session_user.userName`, `__session_user.userCode`, or `__session_login.topUnit`.
- Backend defaults missing `optType` to `sessionData`, which means "modify session data".
  `optType=sessionData` must provide non-empty `config.sessionData`; otherwise backend reports
  `sessionData` as blank.
- Use this node only for `login`, `logout`, `kickOthers`, or explicit session data modification.
