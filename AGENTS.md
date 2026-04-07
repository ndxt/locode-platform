# AGENTS.md

Guidance for AI coding agents operating in this repository.

## Build / Lint / Test Commands

### Backend (Java 17, Maven, Spring Boot 3.5)

```bash
# Build all modules from root
mvn clean compile

# Build a single module
mvn clean compile -pl locode-background-apis -am

# Package (skip tests — no real test suite exists yet)
mvn clean package -DskipTests

# Run the main API server
cd locode-background-apis && mvn spring-boot:run

# Run the timed task agent
cd locode-timed-task-agent && mvn spring-boot:run
```

Testing: There is **no test framework configured**. No JUnit/Mockito dependencies, no
`@Test`-annotated classes. Files under `src/test/` are ad-hoc `main()` utilities, not unit tests.
`mvn test` is effectively a no-op. If you add tests, add `spring-boot-starter-test` to the
module's pom.xml first.

### Frontend (TypeScript/JS, pnpm 10, Vite 7)

```bash
cd locode-www

pnpm install                # install dependencies
pnpm -r build               # build all packages
pnpm lint                   # eslint (js/ts, cached)
pnpm lint:fix               # eslint --fix
pnpm format                 # prettier --write
pnpm format:check           # prettier --check
pnpm gen                    # scaffold a new package (Plop.js)
```

Testing: No test runner is configured. No Vitest/Jest. The `test` script just exits with error.

## Project Layout

```
locode-platform/
├── locode-background-apis/     # Main Spring Boot REST API app
├── locode-platform-core/       # Core business logic library
├── locode-platform-adaptor/    # Low-level adapters (DB, Redis, etc.)
├── locode-ai-support/          # AI module (Spring AI Alibaba / DashScope)
├── locode-timed-task-agent/    # Standalone scheduled-task Spring Boot app
├── locode-file-backup/         # File backup module
├── locode-www/                 # Frontend monorepo (pnpm workspaces)
│   └── packages/{base, base_vue, materials}
└── document/                   # Platform/system/DDE docs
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
  `throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "中文错误消息")`.
- Error codes: `ObjectException.DATA_VALIDATE_ERROR`, `ResponseData.ERROR_*` (700-series).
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

- pnpm 10 workspaces with multiple packages. **重要：`base`（React）已废弃，前端统一使用 `base_vue`（Vue 3 / Ant Design Vue / Vuex / Vite）。所有前端开发只在 `packages/base_vue/` 下进行，不要修改 `packages/base/`。**
- 其他包：`materials`（纯 TS 库，`tsc` 编译）。
- Shared `tsconfig.base.json`: `target: ESNext`, `module: ESNext`, `moduleResolution: Bundler`,
  `strict: true`, `isolatedModules: true`.
- Note: `base_vue/` 中主要使用 JS + Vue SFC，尽管有 TS 工具配置。

### Formatting & Linting

- Prettier: semicolons, single quotes, trailing commas, 100-char width, 2-space indent.
- ESLint 8: `eslint:recommended` + `@typescript-eslint/recommended` + `prettier`.
- EditorConfig: UTF-8, LF line endings, 2-space indent, final newline.
- Pre-commit (Husky + lint-staged): `eslint --fix` + `prettier --write` on `.js`/`.ts` files.

### Naming Conventions

- Directories: `snake_case` (`logic_flow/`, `send_verify/`).
- JS/JSX files: `camelCase` for utilities (`router.jsx`, `zustand.jsx`).
- Vue components: `PascalCase` SFCs (`MonacoEditor.vue`, `DictListSelect.vue`).
- React components: `snake_case` directory with `index.jsx` entry point.
- Packages: `@locode/<name>` scope, lowercase.

### Import & Export Patterns

- Import order (convention, not enforced): external libs → `@/` aliased → relative.
- Path alias `@` → `src/` (configured in `vite.config.js`).
- Barrel files (`index.js`) re-export defaults as named exports.
- API modules export named object literals grouping related endpoints.
- Named imports preferred; default imports for single-export modules.
