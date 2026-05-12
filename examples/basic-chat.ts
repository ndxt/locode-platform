import process from 'node:process'
import { createInterface } from 'node:readline/promises'
import {
  createClaudeCodeAgentRuntime,
  createFileSystemAgentProvider,
  createFileSystemSkillProvider,
  createNodeWorkspaceAdapter,
  createOpenAICompatibleModelAdapter,
  type AgentStreamEvent,
  type ClaudeCodeAgentSession,
  type PermissionAdapter,
  type PermissionDecision,
} from '../src/index.ts'
import { loadExampleProviderConfig } from './providerConfig.ts'

let providerConfig
try {
  providerConfig = await loadExampleProviderConfig()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  console.error('Example .env.local:')
  console.error('  AI_PROVIDER=centit')
  console.error('  CENTIT_BASE_URL=https://cloud.centit.com/locode/api/llvm')
  console.error('  CENTIT_API_KEY=replace-me')
  console.error('  CENTIT_BLOCK_MODEL=qwq')
  console.error('  pnpm run example:basic -- --cwd C:\\path\\to\\workspace')
  process.exit(1)
}

const permissionAdapter: PermissionAdapter = {
  async decide() {
    return {
      behavior: 'ask',
      message: 'Approve this workspace change?',
      suggestions: [
        { label: 'Allow', decision: { behavior: 'allow' } },
        { label: 'Deny', decision: { behavior: 'deny', message: 'Denied by CLI user.' } },
      ],
    }
  },
}

const runtime = await createClaudeCodeAgentRuntime({
  defaultModel: providerConfig.model,
  thinking: { mode: 'provider-blocks' },
  adapters: {
    model: createOpenAICompatibleModelAdapter({
      baseURL: providerConfig.baseURL,
      apiKey: providerConfig.apiKey,
      model: providerConfig.model,
      debug: providerConfig.debugModelStream,
      debugRaw: providerConfig.debugModelStreamRaw,
    }),
    workspace: createNodeWorkspaceAdapter(providerConfig.cwd),
    permissions: permissionAdapter,
    agents: createFileSystemAgentProvider(),
    skills: createFileSystemSkillProvider(),
  },
})

const session = await runtime.createSession({
  cwd: providerConfig.cwd,
  permissionMode: 'default',
})

const rl = createInterface({
  input: process.stdin,
  output: process.stdout,
})

console.log('Claude Code Agent Runtime basic chat')
if (providerConfig.envFile) console.log(`env: ${providerConfig.envFile}`)
console.log(`provider: ${providerConfig.provider}`)
console.log(`baseURL: ${providerConfig.baseURL}`)
console.log(`runtime dir: ${providerConfig.runtimeCwd}`)
console.log(`workspace cwd: ${providerConfig.cwd}`)
console.log(`model: ${providerConfig.model}`)
if (providerConfig.debugModelStream) console.log('model debug: enabled')
console.log('Type /exit to quit.\n')

try {
  while (true) {
    let input: string
    try {
      input = (await rl.question('you> ')).trim()
    } catch (error) {
      if (isClosedReadlineError(error)) break
      throw error
    }
    if (!input) continue
    if (input === '/exit' || input === '/quit') break

    let sawTextDelta = false
    for await (const event of session.send(input)) {
      const wroteText = await renderEvent(event, session, rl, '')
      sawTextDelta ||= wroteText
    }
    if (sawTextDelta) process.stdout.write('\n')
  }
} finally {
  rl.close()
  await session.dispose()
  await runtime.dispose()
}

async function renderEvent(
  event: AgentStreamEvent,
  session: ClaudeCodeAgentSession,
  rl: ReturnType<typeof createInterface>,
  indent: string,
): Promise<boolean> {
  switch (event.type) {
    case 'session_init':
      console.log(
        `${indent}[session] tools=${event.tools.join(', ')} agents=${event.agents
          .map(agent => agent.name)
          .join(', ')}`,
      )
      return false
    case 'thinking_delta':
      if (event.text) process.stderr.write(`${indent}[thinking] ${event.text}\n`)
      return false
    case 'assistant_text_delta':
      process.stdout.write(event.text)
      return true
    case 'assistant_message':
      return false
    case 'tool_use_start':
      console.log(`\n${indent}[tool] ${event.toolName} ${JSON.stringify(event.input)}`)
      return false
    case 'file_read':
      console.log(
        `${indent}[file_read] ${event.filePath}:${event.startLine} lines=${event.numLines}/${event.totalLines}`,
      )
      return false
    case 'file_edit_preview':
      console.log(`${indent}[edit_preview] ${event.filePath}`)
      console.log(formatPreview(event.structuredPatch, indent))
      return false
    case 'file_edit_applied':
      console.log(`${indent}[edit_applied] ${event.filePath}`)
      return false
    case 'file_write_applied':
      console.log(`${indent}[write_applied] ${event.mode} ${event.filePath}`)
      return false
    case 'permission_request':
      console.log(`\n${indent}[permission] ${event.message}`)
      if (event.preview) console.log(formatPreview(event.preview, indent))
      await session.resolvePermission(event.requestId, await askPermissionDecision(rl))
      return false
    case 'permission_resolved':
      console.log(`${indent}[permission] ${event.decision.behavior}`)
      return false
    case 'tool_result':
      if (event.isError) console.log(`${indent}[tool_error] ${String(event.result)}`)
      return false
    case 'skill_start':
      console.log(`${indent}[skill] ${event.skill}`)
      return false
    case 'skill_result':
      if (event.isError) console.log(`${indent}[skill_error] ${String(event.result)}`)
      return false
    case 'subagent_start':
      console.log(`${indent}[subagent] ${event.agentType}: ${event.description}`)
      return false
    case 'subagent_event':
      await renderEvent(event.event, session, rl, `${indent}  `)
      return false
    case 'subagent_result':
      console.log(`${indent}[subagent_result] ${String(event.result)}`)
      return false
    case 'runtime_error':
      console.error(`${indent}[error] ${event.message}`)
      return false
    case 'result':
      if (event.isError) console.error(`${indent}[result:error] ${event.text}`)
      else console.log(`${indent}[done] stopReason=${event.stopReason ?? 'unknown'}`)
      return false
    case 'tool_progress':
    case 'tool_preview':
    case 'task_update':
    case 'compact_boundary':
      console.log(`${indent}[${event.type}] ${JSON.stringify(event)}`)
      return false
    default:
      return assertNever(event)
  }
}

async function askPermissionDecision(
  rl: ReturnType<typeof createInterface>,
): Promise<PermissionDecision> {
  while (true) {
    const answer = (await rl.question('Allow this change? [y/N] ')).trim().toLowerCase()
    if (answer === 'y' || answer === 'yes' || answer === 'allow') return { behavior: 'allow' }
    if (!answer || answer === 'n' || answer === 'no' || answer === 'deny') {
      return { behavior: 'deny', message: 'Denied by CLI user.' }
    }
  }
}

function formatPreview(preview: unknown, indent: string): string {
  if (Array.isArray(preview)) {
    return preview
      .flatMap(item => {
        if (item && typeof item === 'object' && 'lines' in item && Array.isArray(item.lines)) {
          return item.lines.map(line => `${indent}${line}`)
        }
        return `${indent}${JSON.stringify(item)}`
      })
      .join('\n')
  }
  return `${indent}${JSON.stringify(preview, null, 2)}`
}

function assertNever(value: never): never {
  throw new Error(`Unhandled event: ${JSON.stringify(value)}`)
}

function isClosedReadlineError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ERR_USE_AFTER_CLOSE'
}
