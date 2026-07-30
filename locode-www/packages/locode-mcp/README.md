# @locode2/mcp

Standalone Locode MCP server for Codex, OpenCode, Claude Code, and other MCP clients.

## Run

Requires Node.js 20.19 or newer.

```bash
npx --yes @locode2/mcp@1.0.1 serve
```

Configure `LOCODE_BASE_URL`, `LOCODE_AUTH_MODE`, and `LOCODE_AUTH_TOKEN`. Set
`LOCODE_MCP_STATUS_SCOPE` whenever `LOCODE_MCP_STATUS_URL` is enabled; optionally
set `LOCODE_APPLICATION_ID`.
No Locode source checkout or working-directory setting is required.

Use `LOCODE_AUTH_MODE=bearer` with a Locode PAT (`loc_pat_...`). Bearer mode
sends only `Authorization: Bearer ...`; it never sends the PAT to the MCP status
service. Existing configurations remain compatible: when `LOCODE_AUTH_MODE` is
omitted, the server uses `session` mode and sends only `x-auth-token`.
Authentication failures never trigger an automatic fallback between modes.

The backend stores PAT metadata in its existing cache Redis through a dedicated
`locode:mcp:pat:v1` key namespace; no database table or schema migration is
required. Redis must be persistent enough for the desired token lifetime.
Clearing/evicting these keys or switching the cache Redis database invalidates
the affected PATs and requires reissuing them, but does not sign users out of
their browser sessions.
Tokens issued by the earlier database-backed preview are not migrated
automatically. Its table, if present, can remain in place but is no longer read
or written.

Validate a new credential before replacing an existing client configuration:

```bash
npx --yes @locode2/mcp@1.0.1 doctor
```

`doctor` verifies the current user and tenant list and reports network, 401, and
403 failures separately.

The server uses the existing whole-document
`GET/PUT /app/module/tableDesign/{moduleId}` endpoints, so no additional Locode
backend API is required. These shared metadata writes use last-writer-wins
semantics; concurrent clients can overwrite one another.

## Portable skills

The MCP server exposes skills as MCP resources, prompts, and the `skill_list` /
`skill_read` fallback tools. Install native skills for clients that support the
shared Agent Skills directory:

```bash
npx --yes @locode2/mcp@1.0.1 skills update
```

This copies the bundled Locode skills to `~/.agents/skills`, which Codex and
OpenCode can discover. The package also contains a Claude Code plugin manifest,
MCP configuration, and `skills/` directory.

## Tool names and staged commits

`tools/list` exposes short wire names such as `context_get`,
`artifact_stage`, and `artifact_commit`. Legacy `mcp__locode_*` calls remain
accepted during the 1.x line for migration and are scheduled for removal in
2.0.

Artifact, menu, and file-operation stages are persisted outside the source
tree in the current user's state directory. Commits are leased and
checkpointed; a repeated commit of a completed stage returns its cached result.
Stages are retained for 24 hours. Override the state location with
`LOCODE_MCP_STATE_DIR` when needed.

## Commands

- `serve` (default): run the stdio MCP server.
- `setup --client <name>`: install native skills and print a path-free MCP config.
- `doctor`: check Node, bundled skills, configuration, backend authentication, and tenant access.
- `skills status|update|remove`: manage only the Locode skills installed by this package.
- `version`: print the package version.
