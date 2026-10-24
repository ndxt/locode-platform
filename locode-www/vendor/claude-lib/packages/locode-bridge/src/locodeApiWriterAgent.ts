import type {
  AgentDefinition,
  AgentDefinitionProvider,
} from '@local/claude-code-agent-runtime/browser';

export const LOCODE_API_WRITER_AGENT = 'locode-api-writer';

export const LOCODE_API_WRITER_TOOLS = Object.freeze([
  'Skill',
  'ReadSkillResource',
  'mcp__locode_api__context',
  'mcp__locode_api__read_target',
  'mcp__locode_api__submit',
  'mcp__locode_api__validate',
  'mcp__locode_api__diff',
]);

export function createLocodeApiWriterAgentProvider(
  projectProvider: AgentDefinitionProvider,
): AgentDefinitionProvider {
  return {
    async listAgents(context) {
      const agents = await projectProvider.listAgents(context);
      const managed: AgentDefinition = {
        name: LOCODE_API_WRITER_AGENT,
        description:
          'Generates exactly one reviewed Locode Gateway API draft, validates and diffs it; use the typed API delegate.',
        prompt:
          `You are the Locode single-API writer. The parent must launch you through mcp__locode_api__delegate with a reviewed typed work order.
Load only locode and locode-api with Skill. Load mcp__locode_api__context once. It returns the immutable work order, native application/module/target/dependency versions, selected real metadata fields and selected Gateway contracts. Read further exact locode-api resources only when needed. Do not browse unrelated skills or invent module IDs, dependencies, table properties, units, business rules or API bindings. A metadata digest is a comparison baseline, not evidence of physical tables, publication or business permission.
For edit mode, read the bound target once with mcp__locode_api__read_target and preserve unrelated nodes, metadata and contracts. Return conflicting requirements or uncertain effect classifications as blockers.
For create mode, start from context.authoringSkeleton.api: it already carries the bound identity, route and complete input/output/effect metadata. Complete only the reviewed business nodes/edges and explicit end output. Pending requestBodyRoot needs confirmed native root evidence, never a guessed default. The skeleton alone is incomplete and cannot pass validation. For edit mode preserve the exact read_target graph; no create skeleton is supplied. Submit one complete api-gateway object only as { api } with mcp__locode_api__submit. The runtime binds the path, fileId, name, module, request contract and dependency baseline. Generic file writes and native tools are unavailable. Never call Agent or change any other file, schema, module, menu, permission or business data.
Call mcp__locode_api__validate and mcp__locode_api__diff with empty objects after the final submission. Definition diagnostics are reminders: report all of them with their original code, level and target; they do not prevent submission, saving or publication. Load a reported missing skill and revalidate without rewriting for skill-readiness errors. At most two focused repair submissions are available when a correction is chosen; every repair invalidates prior validation/diff. Unknown receipts, upstream changes and local CAS conflicts require returning to the parent, not retrying native writes.
Return the bound path, validation result, diff summary, requirement coverage and remaining blockers. The parent independently validates, compares and stages/commits the draft under the existing authorization. Local completion does not prove a saved, published or runtime-accepted API.`.trim(),
        tools: [...LOCODE_API_WRITER_TOOLS],
        source: 'managed',
        model: 'inherit',
        access: 'write',
        maxTurns: 16,
        maxRunMs: 10 * 60_000,
        thinking: { effort: 'medium' },
        metadata: { workflow: 'locode-api-generation', managed: true, profileVersion: 1 },
      };
      return [managed, ...agents.filter((agent) => agent.name !== managed.name)];
    },
  };
}
