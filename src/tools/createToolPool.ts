import type { RuntimeContainer } from '../runtime/RuntimeContainer.js'
import type { RuntimeTool } from './types.js'
import { createAgentTool } from './agent/createAgentTool.js'
import { createEditTool } from './file/createEditTool.js'
import { createReadTool } from './file/createReadTool.js'
import { createWriteTool } from './file/createWriteTool.js'
import { createLspTool } from './lsp/createLspTool.js'
import { createListMcpResourcesTool } from './mcp/createListMcpResourcesTool.js'
import { createReadMcpResourceTool } from './mcp/createReadMcpResourceTool.js'
import { createGlobTool } from './search/createGlobTool.js'
import { createGrepTool } from './search/createGrepTool.js'
import { createSkillTool } from './skill/createSkillTool.js'
import { createTodoWriteTool } from './todo/createTodoWriteTool.js'

export function createToolPool(container: RuntimeContainer): RuntimeTool[] {
  const tools: RuntimeTool[] = [
    createReadTool(),
    createEditTool(),
    createWriteTool(),
    createGlobTool(),
    createGrepTool(),
    createTodoWriteTool(),
    createAgentTool(),
  ]
  if (container.adapters.skills) tools.push(createSkillTool())
  if (container.adapters.mcp) tools.push(createListMcpResourcesTool(), createReadMcpResourceTool())
  if (container.adapters.lsp) tools.push(createLspTool())
  return tools
}
