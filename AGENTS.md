# AGENTS.md

Guidance for AI coding agents operating in this repository.

## Application tenant context

One login can open applications from multiple tenants concurrently. Bind application requests to
the target application's server-provided tenant. Use the selected tenant for tenant-management
operations without an application. Keep the login tenant for audit only. Follow the
[platform tenant contract](document/platform/Description/permission-model.md#应用请求的租户上下文).

## Pre-release Simplification

Before introducing any new application or control database table, discuss its purpose, necessity,
and alternatives with the user and obtain their decision. Do not create a new table or migration
for it autonomously. This does not prohibit isolated test database fixtures.

This system has not launched. Do not add code, aliases, fallback branches, or resource copies solely
for compatibility with earlier versions. When replacing a tool or contract, remove the obsolete
implementation and update all active callers, skills, docs, and tests together. Preserve current
required behavior and user data; historical compatibility alone is not a reason to retain code.

## Business Assistant Boundary

Keep business-assistant platform code generic. Application-specific classifications, enum codes,
field names, defaults, working hours and business examples belong to the application's artifacts,
contracts or explicitly saved profile, not platform prompts or runtime special cases. Follow this
boundary even when a test scenario does not achieve the desired result. Fix generic capability
gaps in the platform and report missing application contracts without hardcoding the test business.

## Build / Lint / Test Commands

### Required restart workflow after pulling or syncing code

Every restart after a Git pull, sync, or branch switch must include both backend rebuilding
and frontend dependency installation, even when dependency manifests appear unchanged:

1. Verify and stop the existing backend before packaging on Windows to release the JAR.
2. From the repository root, rebuild and install core and its reactor dependencies:
   `mvn -pl locode-platform-core -am install '-DskipTests' '-Dmaven.jar.forceCreation=true' -B`.
3. Repackage the backend against the newly installed core:
   `mvn -f locode-background-apis/pom.xml package '-DskipTests' '-Dmaven.jar.forceCreation=true' -B`.
4. In `locode-www`, run `pnpm install --frozen-lockfile` to restore workspace dependency links
   in local `node_modules`. Do not skip this because the lockfile did not change.
5. Start services only after the relevant build/install commands succeed. Verify backend login,
   frontend API proxies, and affected frontend modules; a homepage HTTP 200 alone is insufficient.

These package commands skip test execution and are not evidence that tests passed.

### Backend (Java 17, Maven, Spring Boot 3.5)

```bash
# Build all modules from root
mvn clean compile

# Build a single module
mvn clean compile -pl locode-background-apis -am

# Package (skipping tests — see testing notes below)
mvn clean package -DskipTests

# Run the main API server
cd locode-background-apis && mvn spring-boot:run

# Run the timed task agent
cd locode-timed-task-agent && mvn spring-boot:run
```

Testing: JUnit 5 + Mockito via `spring-boot-starter-test` (already configured).
`locode-platform-core` has 230+ test classes; the API and timed-task modules have a smaller set.
Compile/test with a standard JDK 17. Data-middle-platform `Stage*` integration tests are tagged
`@Tag("middle-platform")` and excluded by default (they can run ~30 min per class); run them with
`-Pmiddle-platform-tests` after touching job-orchestration operators. Do not present a
`-DskipTests` package build as test evidence.

### Frontend (TypeScript/JS, pnpm 11, Vite 6)

```bash
cd locode-www

pnpm install                # install dependencies
pnpm build                  # build all workspace packages/apps
pnpm lint                   # eslint (js/ts, cached)
pnpm lint:fix               # eslint --fix
pnpm format                 # prettier --write
pnpm format:check           # prettier --check
pnpm type-check             # workspace typecheck + plugin boundary checks
pnpm test                   # run package tests
pnpm --filter @shenbi/preview test:e2e   # preview Playwright e2e
```

Testing: many packages use Vitest, and `apps/preview` also has Playwright E2E coverage.

Frontend note: the actively maintained frontend work is in the `locode-www` pnpm monorepo
(`apps/*`, `packages/*`, `packages/editor-plugins/*`). The legacy Vue packages
(`packages/base/`, `packages/base_vue/`) and the old `apps/admin` have been removed.

The standalone `locode-www/apps/im` app and its port 5180 entry have been removed.
Do not recreate or start this legacy service. Supported IM lives in `apps/applications`
and the editor's IM plugin, using the shared `packages/im` package. Backend IM APIs
and stored conversations remain in use.

## Project Layout

```
locode-platform/
├── locode-background-apis/     # Main Spring Boot REST API app
├── locode-platform-core/       # Core business logic library
├── locode-platform-adaptor/    # Low-level adapters (DB, Redis, etc.)
├── locode-timed-task-agent/    # Standalone scheduled-task Spring Boot app
├── locode-file-backup/         # File backup module
├── locode-www/                 # Frontend monorepo (pnpm workspaces)
│   ├── apps/                   # applications, documents, locode-shell, mobile-agent, preview
│   └── packages/               # schema, engine, editor-core, editor-ui, editor-plugins, i18n, ...
└── document/                   # Docs by domain; each has Description/ + process/ (+ platform/sql/)
```

## Code Style — Backend (Java)

### Package Structure

Root package: `net.locode.platform`. Each domain module follows:

```
net.locode.platform.{module}/
    po/            # Persistent Objects (JPA entities)
    dao/           # Data Access Objects (extend BaseDaoImpl)
    service/       # Service interfaces — named *Manager (not *Service)
    service/impl/  # Implementations — named *ManagerImpl
    controller/    # REST controllers
    dto/           # Data Transfer Objects (where needed)
```

Cross-cutting: `net.locode.platform.framework.*` (base controllers, auth, utils),
`net.locode.platform.config.*` (Spring config).

### Naming Conventions

- **Classes**: POs = `UserInfo`; DAOs = `UserInfoDao`; Services = `UserInfoManager` /
  `UserInfoManagerImpl`; Controllers = `UserManagerController`; DTOs = `LoginDto`, `ChatRequest`
- **Methods**: camelCase. CRUD: `create{Entity}`, `update{Entity}`, `delete{Entity}`,
  `get{Entity}ById`, `list{Entities}ByProperties`. Booleans: `isExists{Field}`.
- **Constants**: `UPPER_SNAKE_CASE` for public constants.
- **Packages**: all lowercase, singular nouns (`system`, `application`, `workflow`).

### Annotations & Patterns

- Controllers use `@Controller` + `@WrapUpResponseBody` (not `@RestController`).
- Field injection via `@Autowired` (`protected` for inherited, `private` for local).
- `@Transactional` at class level on service impls; also on individual DAO methods.
- DAOs annotated `@Repository("beanName")` with explicit bean names.
- OpenAPI: `@Tag`, `@Operation`, `@Parameter`, `@Schema` — descriptions in Chinese.
- Custom auth: `@CertificateFilter(topUnit, groupRole, projectId)`.
- ID generation: `@ValueGenerator(strategy = GeneratorType.UUID22)`.

### Lombok

- `@Data` on virtually all POs and DTOs.
- `@EqualsAndHashCode(callSuper = true)` on DTOs extending a base class.
- `@Slf4j` is **not** used — logging is manual (see below).

### Imports

Grouped with blank lines between groups, ordered:

1. Third-party (`com.alibaba.fastjson2.*`, `com.centit.*`)
2. Swagger/OpenAPI (`io.swagger.v3.*`)
3. Jakarta (`jakarta.persistence.*`, `jakarta.servlet.*`)
4. Project (`net.locode.platform.*`)
5. Apache Commons (`org.apache.commons.lang3.*`)
6. SLF4J / Spring (`org.slf4j.*`, `org.springframework.*`)
7. Java stdlib (`java.io.*`, `java.util.*`)

No static imports. Wildcard imports used selectively for annotation-heavy packages.

### Error Handling

- No custom exception classes. Use `ObjectException` from Centit framework:
  `throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.xxx.yyy", arg))`.
- Error codes: `ObjectException.DATA_VALIDATE_ERROR`, `ResponseData.ERROR_*` (700-series).
- Messages must come from i18n resources (`I18nSupport.getMessage(...)`, keys in
  `locode-platform-core/src/main/resources/i18n/`, zh_CN + en required) — do not add new
  hardcoded Chinese message strings.
- Centralized handling in `BaseController.exceptionHandler()` via `@ExceptionHandler`.
- Validation is manual `if`-checks, not Bean Validation annotations.

### Logging

- SLF4J: `private static final Logger logger = LoggerFactory.getLogger(ThisClass.class);`
- In controllers (inherited): `protected Logger logger` from `BaseController`.
- Use parameterized `{}` placeholders — never string concatenation.
- Messages mix Chinese and English.

### Key Libraries & Patterns

- **JSON**: Fastjson2 (`com.alibaba.fastjson2`), not Jackson.
- **Null handling**: Manual null checks; no `Optional` usage.
- **Dates**: `java.util.Date` + `DatetimeOpt` utility (not `java.time`).
- **Strings**: `org.apache.commons.lang3.StringUtils`.
- **Serializable**: All POs/DTOs implement `Serializable` with `serialVersionUID = 1L`.
- **Response wrapping**: `@WrapUpResponseBody` auto-wraps returns into `{code, message, data}`.
  Return types: `void`, entity objects, `PageQueryResult<T>`, `ResponseData`, `SseEmitter`.

## Code Style — Frontend (locode-www)

### Workspace & Build

- pnpm 11 workspace monorepo. Active work is under `apps/*`, `packages/*`,
  `packages/editor-plugins/*`.
- `locode-www/AGENTS.md` contains the detailed guidance for the active editor shell, preview app,
  schema packages, and Gateway editor plugin. Read that file before changing the modern frontend.
- Shared `tsconfig.base.json`: `target: ESNext`, `module: ESNext`, `moduleResolution: Bundler`,
  `strict: true`, `isolatedModules: true`.
- Active editor/frontend packages are React + TypeScript (React 19, Vite 6).

### Formatting & Linting

- Prettier: semicolons, single quotes, trailing commas, 100-char width, 2-space indent.
- ESLint 10: `eslint:recommended` + `@typescript-eslint/recommended` + `prettier`.
- EditorConfig: UTF-8, LF line endings, 2-space indent, final newline.
- Pre-commit (Husky + lint-staged): `eslint --fix` + `prettier --write` on `.js`/`.ts` files.

### Naming Conventions

- Directories: `snake_case` (`logic_flow/`, `send_verify/`).
- JS/JSX files: `camelCase` for utilities (`router.jsx`, `zustand.jsx`).
- React components: `snake_case` directory with `index.jsx` entry point.
- Packages: `@locode/<name>` or `@shenbi/<name>` scope, lowercase.

### Import & Export Patterns

- Import order (convention, not enforced): external libs → `@/` aliased → relative.
- Path alias `@` → `src/` (configured in `vite.config.js`).
- Barrel files (`index.js`) re-export defaults as named exports.
- API modules export named object literals grouping related endpoints.
- Named imports preferred; default imports for single-export modules.

### Gateway Editor Landmarks

- The current Gateway visual editor lives in `locode-www/packages/editor-plugins/gateway`, not in
  legacy Vue pages.
- Palette drag sources come from
  `locode-www/packages/editor-plugins/gateway/src/components/GatewayNodePanel.tsx` and
  `gateway-palette-assets.ts`. They build shared palette payloads with `kind: 'gateway-node'`.
- Dropping a node onto the Gateway canvas is handled in
  `locode-www/packages/editor-plugins/gateway/src/components/GatewayCanvas.tsx`. The drop handler:
  reads the palette payload, resolves the node contract, computes the React Flow position, creates a
  `GatewayNode`, and immediately emits updated document JSON.
- The canonical `.api.json` shape is defined by
  `locode-www/packages/editor-plugins/gateway/src/types.ts`, and the graph/document conversion is in
  `locode-www/packages/editor-plugins/gateway/src/gateway-document.ts`.
- Gateway node kinds, ports, colors, and component contract metadata come from
  `locode-www/packages/schema/contracts/gateway/` (`index.ts` assembles the contract list from
  `nodes/`, `props.ts`, `shared.ts`); if drag/drop or generated node JSON looks wrong, inspect
  contracts there before patching the canvas. Keep backend registrations, Gateway contracts and
  executable fixtures aligned. AI references are generated from the contracts; do not maintain a
  separate hand-written prompt descriptor inventory. Check alignment with
  `pnpm dde:operators:check` in `locode-www`.

## Documentation Retrieval

Start at [the documentation index](document/README.md). For application development, use [the task guides](document/app-development/README.md). For platform behavior, read the owning module's current contract, implementation and scoped verification evidence. [Development methods](document/methods/README.md) distinguishes available practices from research. Consult [unimplemented items](document/unimplemented.md) when planning work. Label proposals at the point of use and update the planning index when their implementation status changes.

Each module has at most one `backlog.md` for detailed status. Keep historical results scoped to their recorded version and environment. Production resources, build inputs and automated fixtures belong to code directories. Keep current callers, skills, docs and tests in sync when moving contracts.
