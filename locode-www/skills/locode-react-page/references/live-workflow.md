# React Page Draft Workflow

1. Call `context_get`; read the current target, owning project and dependencies before edits.
   Verify that both the tool schema and workspace host support `react-page`. The default embedded
   JSON workspace does not gain TSX storage by restarting; use JSON there. External clients need
   a compatible current MCP capability, not an old-client fallback.
2. Validate a `react-page` artifact with `name`/`path`, `source` containing the TSX, optional `entry`
   and `modules` for local imports, and the actual `codePageUseCase`:
   `explicit-user-confirmed` for the user's code request or `json-impractical` for a justified choice.
3. Optional JSON `content` holds page metadata, `params` defaults and native ContextValueSchema
   `paramsSchema`; it is not the TSX body. Preserve metadata from independent readback on edits.
   For module changes preserve `config.modules` and save the owning main page draft.
4. Read `skill://locode/references/live-mcp-progressive-workflow.md` and follow its
   single-artifact validate/diff/stage/commit workflow within the current user
   authorization. One Workspace V2 commit saves draft plus tree entry with `published: false`.
   Read back the saved source, modules, metadata and revision before dependent work. If the outcome
   is uncertain, inspect that write before replaying it. Publication requires its separate scope.
5. Check default export/import boundaries and TSX syntax, then compile/preview in the supported
   editor or local harness. Verify actual input initialization, form validation, submit/error paths
   and rendering. Report unsupported or unobserved checks explicitly; successful draft save is
   not release or runtime acceptance.
