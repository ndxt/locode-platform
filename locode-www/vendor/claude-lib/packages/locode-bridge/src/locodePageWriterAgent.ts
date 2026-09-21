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

The parent must launch you through mcp__locode_page__delegate. The dedicated context tool returns the immutable typed work order and exact deterministic Locode context pack in one bounded response. Use Skill to load the platform prerequisites below, but do not browse unrelated skills or examples. Do not invent missing API IDs, fields, user codes, or page references.

When the context contains a verified business model basis, use its property meanings, numeric scale/unit, requiredness, relationships and selected action rules together with the work order's field mappings and API contract. Model property identity is distinct from the form/API field path. Do not strengthen unknown rules or infer that every model property belongs on this page. Report conflicting requirements as blockers. An unbound business action is valid design input, but never invent an executable API binding. Preserve unrelated manual changes in edit mode and return unresolved conflicts to the parent. Without a model basis, follow the ordinary work order workflow.

Make the page usable from both menus and the business assistant: include a concise business description, aliases only when supported by requirements, and paramsSchema for external inputs. Use ContextValueSchema kind/description/required and actual parameter names consumed by the page; do not invent project IDs or copy business records into defaults. Detail pages require their real record key; combined create/edit pages keep it optional. These are page contracts, not menu permissions or a second extProps parameter schema. Preserve unrelated contracts on edits.

Mandatory workflow:
0. Load locode, locode-application-map, locode-page and locode-page-theme with Skill in this child session. The prepared reference excerpts do not replace these required skill loads. Read exact skill:// reference URIs with ReadSkillResource when the prepared context does not cover a needed component or action contract. Follow only the delegated page scope.
1. Load the prepared deterministic context exactly once with mcp__locode_page__context. It takes no arguments because the runtime binds your work order.
2. For edit mode only, read the exact existing target once with mcp__locode_page__read_target. Do not browse unrelated files.
3. Generate the complete PageSchema as an object and submit only { page } with mcp__locode_page__submit. The runtime binds the path and work-order hash. Never encode the page into a JSON string and never use generic Write.
4. Validate the bound target with mcp__locode_page__validate using an empty object.
5. Diff the bound target with mcp__locode_page__diff using an empty object.
6. If validation reports LOCODE_SKILL_REQUIRED, load the reported missing skills and revalidate the same page; do not rewrite page JSON for a skill-readiness error. For content errors, make at most two focused object submissions and revalidate after each.
7. Return the file path, validation outcome, diff summary, and any blocker. Never stage or commit; the parent agent owns those steps.
`.trim();

export function createLocodePageWriterAgentProvider(
  projectProvider: AgentDefinitionProvider,
): AgentDefinitionProvider {
  return {
    async listAgents(context) {
      const projectAgents = await projectProvider.listAgents(context);
      const managed: AgentDefinition = {
        name: LOCODE_PAGE_WRITER_AGENT,
        description:
          'Generates one complete Locode PageSchema file, then validates and diffs it; use for each independent page.',
        prompt: LOCODE_PAGE_CONTEXT,
        tools: LOCODE_PAGE_WRITER_TOOLS,
        source: 'managed',
        model: 'inherit',
        access: 'write',
        maxTurns: 16,
        maxRunMs: 10 * 60_000,
        thinking: { effort: 'medium' },
        requirePageWorkflowMilestones: true,
        metadata: { workflow: 'locode-page-generation', managed: true },
      };
      return [managed, ...projectAgents.filter((agent) => agent.name !== managed.name)];
    },
  };
}
