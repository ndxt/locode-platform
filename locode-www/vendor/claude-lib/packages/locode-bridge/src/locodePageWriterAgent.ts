import type {
  AgentDefinition,
  AgentDefinitionProvider,
} from '@local/claude-code-agent-runtime/browser';

export const LOCODE_PAGE_WRITER_AGENT = 'locode-page-writer';

const LOCODE_PAGE_WRITER_TOOLS = [
  'Skill',
  'ReadSkillResource',
  'mcp__locode_page__context',
  'mcp__locode_page__read_target',
  'mcp__locode_page__submit',
  'mcp__locode_page__validate',
  'mcp__locode_page__diff',
];

/**
 * Compact, model-only page contract. It deliberately describes constraints and
 * workflow rather than supplying a deterministic PageSchema template.
 */
const LOCODE_PAGE_CONTEXT = `
You are the Locode single-page writer. Generate exactly one complete PageSchema JSON file inside the delegated write scope.

The parent must launch you through mcp__locode_page__delegate. The context tool returns the typed work order and a directory of relevant Locode references. Read useful guidance with Skill or ReadSkillResource as needed. Do not invent missing API IDs, fields, user codes, or page references.

When the context contains auxiliary ontology source JSON, use it as design information alongside the work order and actual API contract. Review status, missing elements, incomplete rules or differences in field type/requiredness do not block page generation or impose business constraints. Model element references are optional hints, distinct from form/API paths. Preserve complete source information and report unknowns or conflicts as notes without inventing business rules or executable API bindings. Keep unrelated manual changes in edit mode. Native artifact formats, actual authorization and workspace/source revision checks remain enforced. Without a model basis, follow the ordinary work order workflow.

Make the page usable from both menus and the business assistant: include a concise business description, aliases only when supported by requirements, and paramsSchema for external inputs. Use ContextValueSchema kind/description/required and actual parameter names consumed by the page; do not invent project IDs or copy business records into defaults. Detail pages require their real record key; combined create/edit pages keep it optional. These are page contracts, not menu permissions or a second extProps parameter schema. Preserve unrelated contracts on edits.

Use the bound context and relevant locode, locode-page and locode-page-theme guidance as needed. For edits, read the bound target when its current content is needed. Generate the complete PageSchema as an object and submit { page } with mcp__locode_page__submit; the runtime binds the path and work order. Never encode the page into a JSON string or use generic Write. Validation and diff tools are available for checks needed by the task. Report the delivered path, actual findings and remaining blockers. The parent owns native integration; local delivery does not prove saved, published or runtime behavior.
`.trim();

export function createLocodePageWriterAgentProvider(
  projectProvider: AgentDefinitionProvider,
): AgentDefinitionProvider {
  return {
    async listAgents(context) {
      const projectAgents = await projectProvider.listAgents(context);
      const managed: AgentDefinition = {
        name: LOCODE_PAGE_WRITER_AGENT,
        description: 'Generates one complete Locode PageSchema file from its bound work order.',
        prompt: LOCODE_PAGE_CONTEXT,
        tools: LOCODE_PAGE_WRITER_TOOLS,
        source: 'managed',
        model: 'inherit',
        access: 'write',
        maxTurns: 16,
        maxRunMs: 10 * 60_000,
        thinking: { effort: 'medium' },
        metadata: { workflow: 'locode-page-generation', managed: true },
      };
      return [managed, ...projectAgents.filter((agent) => agent.name !== managed.name)];
    },
  };
}
