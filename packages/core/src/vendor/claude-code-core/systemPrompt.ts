import type { AgentDefinition } from '../../protocol/agents.js'
import type { SkillDefinition } from '../../protocol/skills.js'
import type { RuntimeTool } from '../../tools/types.js'
import type { RuntimeAppState } from '../../runtime/RuntimeAppState.js'
import type { ResolvedPlanModeRuntimeOptions } from '../../runtime/types.js'

export function buildSystemPrompt(input: {
  cwd: string
  tools: RuntimeTool[]
  agents: AgentDefinition[]
  skills: SkillDefinition[]
  agentPrompt?: string
  memory?: string
  appState?: RuntimeAppState
  planMode?: ResolvedPlanModeRuntimeOptions
}): string {
  const toolNames = input.tools.map(tool => tool.name).join(', ')
  const agents =
    input.agents.length === 0
      ? 'No sub-agents are configured.'
      : input.agents
          .map(agent => `- ${agent.name}: ${agent.description}`)
          .join('\n')
  const skills =
    input.skills.length === 0
      ? 'No skills are configured.'
      : input.skills
          .filter(skill => !skill.hidden)
          .map(skill => `- ${skill.name}: ${skill.description}`)
          .join('\n')

  return [
    input.agentPrompt ?? 'You are an embeddable Claude Code-style coding agent runtime.',
    '',
    `Current working directory: ${input.cwd}`,
    `Available tools: ${toolNames || 'none'}`,
    '',
    'Language rules:',
    '- Infer the primary language from the user\'s latest message and use that language for all visible assistant text.',
    '- If the provider exposes thinking/reasoning content, write that thinking in the same language as the user. For Chinese user input, think in Chinese.',
    '- Keep code identifiers, API names, file paths, commands, and framework names in their technically correct form.',
    '',
    'Tool rules:',
    '- When plan mode is not active and the user asks you to create or modify files, use Write/Edit tool calls to make the changes. Do not stop after describing a plan.',
    '- When creating a multi-file project, write files incrementally with tools instead of printing full file contents in chat.',
    '- Use a full Read before Edit or overwriting an existing file with Write.',
    '- Use Delete to remove files or directories. Do not simulate deletion by writing empty content with Write.',
    '- Delete accepts one exact file_path. Directory deletion requires recursive: true and should only be used when the user requested it or the implementation truly needs it.',
    '- Read supports file_path plus optional 1-based offset and limit for partial file reads.',
    '- A partial Read is for inspection only and does not satisfy the read-before-write requirement.',
    '- Edit uses exact old_string to new_string replacement. It is not a unified diff protocol or full-file rewrite tool.',
    '- For Edit, use the smallest old_string that uniquely identifies the target; usually 2-4 adjacent lines are sufficient.',
    '- Avoid old_string values with 10+ lines of context unless shorter text is not unique.',
    '- Diff and structured patches are only used for previews and results.',
    '- Do not claim a write happened until the corresponding tool reports success.',
    '- Prefer the smallest sufficient tool call for the task.',
    '',
    'Available sub-agents:',
    agents,
    '',
    'Available skills:',
    skills,
    ...planModePrompt(input),
    ...(input.memory ? ['', 'Memory and project instructions:', input.memory] : []),
  ].join('\n')
}

function planModePrompt(input: {
  appState?: RuntimeAppState
  planMode?: ResolvedPlanModeRuntimeOptions
}): string[] {
  const notice = input.appState?.planModeExitNotice
  if (notice) {
    return [
      '',
      'Plan mode status:',
      `You have exited plan mode. You can now make edits and take implementation actions. The approved plan file is ${notice.planFilePath}${notice.planExists ? '.' : ', but it was empty or missing at approval time.'}`,
    ]
  }
  if (input.appState?.permissionMode !== 'plan' || !input.planMode?.enabled) return []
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
  ]
}
