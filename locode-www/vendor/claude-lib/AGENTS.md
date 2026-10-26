# AGENTS.md

## Architecture Boundaries

- This repository is a pnpm workspace. Core runtime code lives in `packages/core`, Node-only adapters and services live in `packages/node`, and the cwd terminal UI lives in `apps/cwd`.
- `packages/core` must remain browser-safe. Do not import `node:*`, filesystem providers, cwd UI code, Electron code, or Web UI code from core.
- UI applications must consume runtime behavior through public package APIs and protocol types: `AgentStreamEvent`, `UserInput`, `RuntimeMessage`, session APIs, and permission APIs.
- Apps must not import `packages/*/src` private paths. Tests may import source paths when they are explicitly testing internal helpers.
- `apps/cwd`, future Web UI, and future Electron UI must be sibling apps. Shared behavior belongs in core contracts or package-level helpers, not copied between UIs.

## Extension Contracts

- New platform capabilities must start with an adapter or runtime service contract in `packages/core`.
- Node, Web, and Electron implementations of a capability must live outside core and satisfy the core contract.
- Tools must depend only on `ToolServices` and `ToolExecutionContext`. Do not pass or import `RuntimeContainer` into individual tools.
- Add tools through `ToolRegistry` / `createToolPool`; do not hard-code UI-specific tools into the runtime engine.
- Agent, skill, MCP, LSP, storage, workspace, permission, telemetry, model, attachment, memory, and web-fetch integrations should extend the existing adapter/service/provider interfaces before adding new abstractions.

## Package Rules

- `@local/claude-code-agent-core` exposes browser-safe runtime, protocol, tool contracts, model adapter, memory storage, and core services.
- `@local/claude-code-agent-runtime` preserves the Node runtime package name and compatibility exports. Root and `./node` may expose Node helpers; `./browser` must not.
- `@local/claude-code-agent-cwd` is a private app. It may use Node APIs and the runtime package, but must not reach into runtime source internals.
- Keep package exports smoke tests updated whenever exports, package names, or browser conditions change.

## Coding Standards

- Keep files focused. If a file starts mixing request building, parsing, IO, rendering, and orchestration, split by responsibility.
- Prefer existing adapter/service/tool patterns over introducing a new framework.
- Keep public API changes explicit and covered by tests or package export smoke checks.
- Keep runtime behavior stable during refactors. When behavior changes are discovered, isolate them in a separate fix commit with regression coverage.
- Use ASCII in source unless the file already requires non-ASCII text.

## Verification

- Run `pnpm install --no-frozen-lockfile` after workspace/package changes.
- Run `pnpm check` for package type checks; this entry serializes recursive checks that rebuild shared dependencies.
- Run `pnpm check:browser` to verify browser-safe entrypoints.
- Run `pnpm test` for the root test suite.
- Run `pnpm -r build` before package export or app smoke checks.
- Run `pnpm test:exports` after package export changes.
- Run `pnpm run example:basic --help` after cwd app or package import changes. pnpm 11 passes script arguments without an extra `--`.
- Run builds, export checks, and tests sequentially; some checks rebuild and clear shared `dist` directories.

## Git Hygiene

- Use focused commits with Chinese conventional messages when committing in this repo.
- Do not mix broad refactors with behavior fixes unless the test exposes a necessary fix; if that happens, call it out separately.
- Do not revert user changes. If the worktree is dirty, inspect and preserve unrelated changes.
