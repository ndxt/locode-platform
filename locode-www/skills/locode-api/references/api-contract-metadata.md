# Canonical API metadata and dynamic documentation

Use for contract concepts, field locations, and documentation consistency. This reference is
sufficient for a conceptual explanation; read graph or save recipes only when doing those tasks.

| Meaning                                  | Gateway document       | Backend API record     |
| ---------------------------------------- | ---------------------- | ---------------------- |
| Query/path/cookie/header descriptors     | `extProps.params`      | `extProps.params`      |
| JSON body contract                       | `extProps.requestBody` | `extProps.requestBody` |
| Actual HTTP response payload             | `extProps.responses`   | `extProps.responses`   |
| Purpose, limitations, supported synonyms | `meta.optDesc`         | root `optDesc`         |
| Mock/example text                        | `meta.fakeData`        | root `fakeData`        |

`meta.optDesc` is a display summary. Saving automatically truncates it to at most 256 UTF-16
code units without splitting a surrogate pair (an emoji can occupy two units); an oversized
summary does not block saving. Editor, MCP and backend use the same saved value. Keep any existing
independent detailed description, executable nodes, SQL/scripts and request/response contracts
complete; this summary rule does not truncate them.

`params` is an array with paramName, paramIn, type, description, required and supported schema
constraints. `paramIn` permits only `query`, `path`, `cookie`, `header`; never `body`.
JSON body fields belong in `requestBody.schema.properties`, not this array.
Authentication headers are platform-owned. Top-level Gateway `params` contains
debug/default values, not descriptors. `requestBody` is `{ required, schema }`; body properties
belong in that schema. MCP exposes it as `inputSchema.properties.body`, with no second body wrapper.
`responses` is an array, for example `[{"statusCode":"200","schema":{"type":"string"}}]`,
not an OpenAPI map keyed by status. Each descriptor uses a string `statusCode` and the actual
HTTP response payload `schema`; preserve record IDs, enums, units, pagination, binary results and errors.
For ordinary `resultType: data`, the platform wraps the end-node business result in
`{ code, message, data }`; describe that complete HTTP payload, with the business fields inside
`data`. `resultType: raw` returns the value as-is. Check the active output mode and confirmed
response rather than blindly stripping `data` or adding an envelope. An inferred end-node schema
does not by itself establish the HTTP response contract. Documentation and MCP project the saved
response schema without automatically wrapping or unwrapping it.
The HTTP serializer returns Long values outside JavaScript's safe integer range as exact canonical
decimal strings; safe Long values can remain JSON numbers. Preserve those strings in primary-key
parameters, request bodies, examples and readbacks, without `Number`/`parseInt` coercion. A new
response contract for a Long field must admit its actual number/string wire forms; metadata
`fieldType=long` alone does not justify an integer-only HTTP schema. Use confirmed output evidence
and native signed 64-bit bounds; do not change every numeric field to string or invent a schema
from one example. An already unsafe JavaScript number cannot recover the original key's digits.
Use evidence for requiredness, bounds and execution effects, never names or example values.
Optional means the field may be absent; it does not establish a default, locale fallback or other
missing-value behavior. Describe only confirmed behavior, leaving unspecified rules unresolved.
JSON fakeData is encoded as text. The fake runtime preserves literal JSON null fields and array
positions, including nested values, while evaluating its existing expression/loop templates.
Computed missing expression values retain template omission semantics. Gateway node templates
use their own JSONTransformer contract; fake rendering does not change those nodes.
Examples neither define missing constraints nor prove behavior. Never nest optDesc/fakeData in extProps.

Execution classification is the nested object `"x-agent": { "execution": { "effect": "read" } }`
inside extProps, never a dotted key such as `"x-agent.execution.effect"`. Its only declared values
are `read` (verified side-effect-free reads or pure calculation, including callees) and `write`
(state changes, notifications or other effects). Do not invent `none`; omit unknown classification
and report the gap. HTTP method and API name do not prove effect. This metadata is a declaration,
not permission or runtime verification.

`GET /dde/meta/{optApiId}` renders an `ApiDocView` dynamically from formal `OptApiInfo`; MCP
descriptions use that same canonical metadata. Do not store separate Swagger/OpenAPI snapshots.
Draft-only edits do not change this view. Formal does not mean published: this GET has no
publishTime filter. In-memory inference/export is a derived view, not a second contract source.

Reading Skills, API definitions or this documentation endpoint is read-only inspection; within
the requested scope it does not need an extra confirmation or a publication first. It is distinct
from executing the documented business API. A user's explicit no-network/no-execution constraint
still applies. Reuse existing authorization for changes within scope; ask only for missing authority,
unresolved business decisions or action-time confirmations required by the platform. Keep draft
saves, formal changes, publication and business execution distinct: `PUT /dde/meta/{id}` changes
both formal and draft metadata; `gateway_run` even in draft mode may write real data and requires
development permission. A readback proves storage, not publication or runtime acceptance.
