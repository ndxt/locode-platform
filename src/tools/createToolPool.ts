import type { RuntimeContainer } from '../runtime/RuntimeContainer.js'
import type { RuntimeTool } from './types.js'
import { createAgentTool } from './agent/createAgentTool.js'
import { createEditTool } from './file/createEditTool.js'
import { createReadTool } from './file/createReadTool.js'
import { createWriteTool } from './file/createWriteTool.js'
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
  return tools
}
