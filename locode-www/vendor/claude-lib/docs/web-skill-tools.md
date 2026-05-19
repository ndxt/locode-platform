# Web Skill Declarative Tools

Web Skill tools let a directory Skill expose small deterministic or random helper tools to the model after the Skill is loaded. They are for browser-safe operations such as ID generation, UUID generation, stable hashing, and string casing.

## Directory Layout

Only directory Skills can declare tools:

```text
.claude/skills/<skill-name>/
  SKILL.md
  tools/
    <tool-name>.tool.json
```

Flat `.claude/skills/<skill>.md` Skills do not support declarative tools in v1.

## Manifest

Each `tools/*.tool.json` file must use this shape:

```json
{
  "schema": "claude-web-skill-tool/v1",
  "name": "generate_locode_id",
  "description": "Generate an 8-character lowercase alphanumeric Locode id.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "count": {
        "type": "integer",
        "minimum": 1,
        "maximum": 100
      }
    },
    "additionalProperties": false
  },
  "runner": {
    "kind": "randomId",
    "length": 8,
    "alphabet": "lowernum",
    "countInput": "count"
  }
}
```

`name` must match `^[A-Za-z][A-Za-z0-9_-]{0,63}$`. At runtime the model sees the tool as `skill_<skill-name>_<name>`, for example `skill_locode_generate_locode_id`. The final runtime name must be 64 characters or shorter, so keep Skill and tool names short.

## Runners

- `randomId`: returns `{ "id": string }` by default. If `countInput` names an integer input field and the caller passes a value greater than 1, it returns `{ "ids": string[] }`; count must be from 1 to 100 and ids are unique within the batch. Supports `length` from 1 to 128 and `alphabet`. Built-in alphabet names are `lowernum`, `hex`, `alpha`, and `alnum`; a custom alphabet string is also allowed.
- `uuidV4`: returns `{ "uuid": string }`.
- `hashId`: reads a string input field named `value`, hashes it with SHA-256, and returns `{ "id": string }`; supports `length` from 1 to 128.
- `stringTransform`: reads a string input field named `value` and returns `{ "result": string }`; `transform` must be `camel`, `pascal`, `snake`, `kebab`, `upper`, or `lower`.

## Activation

Skill tools are not exposed at session start. The model must first call the `Skill` tool for the owning Skill. If the Skill loads successfully, its declarative tools are added to subsequent model turns in the same session.

## Skill Creator Rules

- Generate JSON manifests only; do not generate JavaScript, shell, Python, or Node scripts for Web Skill tools.
- Use declarative runners for browser-safe work only. Do not expect workspace IO, network access, DOM access, or package imports.
- Keep tool descriptions specific enough that the model knows when to call the tool instead of generating values itself.
- Put all required model-facing usage instructions in `SKILL.md`, and refer to the runtime tool name pattern when useful.
- Invalid tool manifests are skipped and reported as Skill tool errors; the Skill itself can still load.
