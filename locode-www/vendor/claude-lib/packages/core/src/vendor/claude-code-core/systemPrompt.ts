import type { AgentDefinition } from '../../protocol/agents.js';
import type { SkillDefinition } from '../../protocol/skills.js';
import type { RuntimeTool } from '../../tools/types.js';
import type { RuntimeAppState } from '../../runtime/RuntimeAppState.js';
import { subagentDelegationGuidance } from '../../runtime/subagentDelegation.js';
import { batchSummary } from '../../runtime/batchProgress.js';
import type {
  ResolvedPlanModeRuntimeOptions,
  SubagentRuntimeOptions,
} from '../../runtime/types.js';

export function buildSystemPrompt(input: {
  cwd: string;
  tools: RuntimeTool[];
  agents: AgentDefinition[];
  skills: SkillDefinition[];
  agentPrompt?: string;
  memory?: string;
  appState?: RuntimeAppState;
  planMode?: ResolvedPlanModeRuntimeOptions;
  subagents?: SubagentRuntimeOptions;
}): string {
  const toolNames = input.tools.map((tool) => tool.name).join(', ');
  const hasAgentTool = input.tools.some((tool) => tool.name === 'Agent');
  const agents = !hasAgentTool
    ? 'Subagents are disabled for this session.'
    : input.agents.length === 0
      ? 'No sub-agents are configured.'
      : input.agents.map((agent) => `- ${agent.name}: ${agent.description}`).join('\n');
  const skills = buildSkillListing(input.skills);

  return [
    input.agentPrompt ?? 'You are an embeddable Claude Code-style coding agent runtime.',
    '',
    `Current working directory: ${input.cwd}`,
    `Available tools: ${toolNames || 'none'}`,
    '',
    'Language rules:',
    "- Infer the primary language from the user's latest message and use that language for all visible assistant text.",
    '- If the provider exposes thinking/reasoning content, write that thinking in the same language as the user. For Chinese user input, think in Chinese.',
    '- Keep code identifiers, API names, file paths, commands, and framework names in their technically correct form.',
    '',
    'Tool rules:',
    ...(input.tools.some((tool) => tool.name === 'AskUserQuestion')
      ? [
          "- Reuse the user's existing answers and authorization. For ordinary implementation choices already delegated to you, choose the recommended approach and continue without asking again.",
          '- When a genuinely unresolved user decision is required, call AskUserQuestion with concrete options and wait for its answer before any dependent tool call or write. Do not ask the user to choose only in ordinary text, claim to be waiting without a question request, or treat silence as a choice.',
          "- An incomplete batch is not permission to bypass a required user decision. Independent work may continue only when it does not depend on that answer; record the affected target's concern accurately.",
        ]
      : []),
    ...(input.tools.some((tool) => tool.name === 'ToolSearch')
      ? [
          '- Specialized tools are omitted from the initial schema. Use ToolSearch with the needed capability or exact tool names to discover them before calling. Discovery does not grant permission.',
        ]
      : []),
    hasAgentTool
      ? '- You can call multiple tools in one assistant response. When several Agent calls are independent, place them in the same response so they can run in parallel. Keep dependent work sequential.'
      : '- Subagents are disabled for this session. Do not try to delegate to sub-agents or describe work as being handled by sub-agents.',
    '- When plan mode is not active and the user asks you to create or modify files, use Write/Edit tool calls to make the changes. Do not stop after describing a plan.',
    '- When creating a multi-file project, write files incrementally with tools instead of printing full file contents in chat.',
    '- Use CreateDirectory for empty directories or directory scaffolding. Do not create and delete placeholder files such as README.md or .gitkeep just to make a folder appear.',
    '- Use a full Read before Edit or overwriting an existing file with Write.',
    '- Use Delete to remove files or directories. Do not simulate deletion by writing empty content with Write.',
    '- Delete accepts one exact file_path. Directory deletion requires recursive: true and should only be used when the user requested it or the implementation truly needs it.',
    '- Use Move to rename or move files and directories. Do not simulate a rename or move by using Write plus Delete.',
    '- Read supports file_path plus optional 1-based offset and limit for partial file reads.',
    '- A partial Read is for inspection only and does not satisfy the read-before-write requirement.',
    '- Edit uses exact old_string to new_string replacement. It is not a unified diff protocol or full-file rewrite tool.',
    '- For Edit, use the smallest old_string that uniquely identifies the target; usually 2-4 adjacent lines are sufficient.',
    '- Avoid old_string values with 10+ lines of context unless shorter text is not unique.',
    '- Diff and structured patches are only used for previews and results.',
    '- Do not claim a write happened until the corresponding tool reports success.',
    '- Prefer the smallest sufficient tool call for the task.',
    '- For batch artifact work, first enumerate ALL target paths and register them with TodoWrite.batch. Keep the scope stable. Work on 1-3 files at a time: read implementation and metadata, amend, validate, save, then request TodoWrite updates status=verify. Add JSON-pointer acceptance checks for discovered constraints before saving. Never use todo completion as evidence.',
    '- Record semantic ambiguity with TodoWrite updates concern; accurately describe existing behavior and continue other targets. Do not change business logic to resolve ambiguity. Use blocked only for a precise external blocker. Structural validation is not proof of semantic correctness.',
    ...(input.appState?.batchProgress
      ? [
          'Durable batch checkpoint (runtime-owned; continue remaining work, re-read uncertain saves before retrying mutations):',
          batchSummary(input.appState.batchProgress),
        ]
      : []),
    '- When the user limits this run to a small batch or asks for a checkpoint, call TodoWrite with checkpoint:{reason:"agreed boundary and remaining work"} after that batch. This stops tool dispatch immediately and retains the full task denominator. Text such as CHECKPOINT_READY alone is not a runtime boundary. Do not request a checkpoint to evade an unrestricted task.',
    ...(hasAgentTool
      ? [
          `- ${subagentDelegationGuidance(input.subagents?.delegationMode)}`,
          '- Parallel Agent calls are useful for independent page, API, research, and validation work. Give each sub-agent explicit file or directory ownership so two agents do not write the same file.',
          '- Prefer explore, review, and test for read-heavy delegation. They receive an isolated context and only their bounded summary returns here.',
          '- Every Agent call must provide explicit access. Use writer only for a clearly bounded implementation with access="write" plus least-privilege write_scopes. write_scopes authorize the allowed area; actual conflicting file operations are serialized automatically.',
          '- Use run_in_background only when useful parent work can continue independently; AgentWait is available when the result becomes a dependency.',
          '- Do not delegate simple work, tightly sequential reasoning, or a task whose shared mutable state cannot be separated safely.',
        ]
      : []),
    '',
    'Available sub-agents:',
    agents,
    '',
    'Available skills:',
    skills,
    '',
    'Skill rules:',
    '- If an available skill matches the user request, invoke the Skill tool before continuing the task.',
    '- Do not invoke skills marked as model-disabled or hidden.',
    ...planModePrompt(input),
    ...(input.memory ? ['', 'Memory and project instructions:', input.memory] : []),
  ].join('\n');
}

function buildSkillListing(skills: SkillDefinition[]): string {
  const visible = skills.filter((skill) => !skill.hidden && !skill.disableModelInvocation);
  if (visible.length === 0) return 'No skills are configured.';
  const budget = 8000;
  const lines: string[] = [];
  let used = 0;
  for (const skill of visible) {
    const details = [truncate(skill.description, 250)];
    if (skill.whenToUse) details.push(`Use when: ${truncate(skill.whenToUse, 250)}`);
    const source = skill.source ? ` [${skill.source}]` : '';
    const line = `- ${skill.name}${source}: ${details.filter(Boolean).join(' ')}`;
    if (used + line.length + 1 > budget) {
      lines.push('- [Additional skills omitted due to prompt budget.]');
      break;
    }
    lines.push(line);
    used += line.length + 1;
  }
  return lines.join('\n');
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, Math.max(0, max - 3))}...`;
}

function planModePrompt(input: {
  appState?: RuntimeAppState;
  planMode?: ResolvedPlanModeRuntimeOptions;
}): string[] {
  const notice = input.appState?.planModeExitNotice;
  if (notice) {
    return [
      '',
      'Plan mode status:',
      `You have exited plan mode. You can now make edits and take implementation actions. The approved plan file is ${notice.planFilePath}${notice.planExists ? '.' : ', but it was empty or missing at approval time.'}`,
    ];
  }
  if (input.appState?.permissionMode !== 'plan' || !input.planMode?.enabled) return [];
  return [
    '',
    'Plan mode:',
    'Plan mode is active. The user does not want implementation yet. This supersedes any other instruction to edit files or take implementation actions.',
    'You MUST NOT make edits except to the plan file, use Delete, run non-readonly tools, change configuration, make commits, or otherwise change the system.',
    `The only file you may create or edit is the plan file: ${input.planMode.planFilePath}`,
    'You may use read-only tools such as Read, Glob, and Grep to understand the codebase. You may use TodoWrite for planning state.',
    'Do not edit source files or claim implementation is complete while in plan mode.',
    'Write or update the plan file with the proposed approach and verification steps. When the plan is ready for user approval, call ExitPlanMode.',
    'Do not ask for plan approval in ordinary text. ExitPlanMode is the approval request.',
  ];
}
