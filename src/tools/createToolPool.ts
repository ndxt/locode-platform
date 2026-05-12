import type { RuntimeContainer } from '../runtime/RuntimeContainer.js'
import type { RuntimeTool } from './types.js'
import { createAgentTool } from './agent/createAgentTool.js'
import {
  createListAttachmentsTool,
  createReadAttachmentTool,
  createSearchAttachmentsTool,
} from './attachments/createAttachmentTools.js'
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
import { createWebFetchTool } from './web/createWebFetchTool.js'
import { createEnterPlanModeTool } from './plan/createEnterPlanModeTool.js'
import { createExitPlanModeTool } from './plan/createExitPlanModeTool.js'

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
  if (container.planMode.enabled) {
    tools.push(createEnterPlanModeTool(), createExitPlanModeTool())
  }
  if (container.attachments?.enabled && container.attachmentStore) {
    tools.push(createListAttachmentsTool(), createReadAttachmentTool(), createSearchAttachmentsTool())
  }
  if (container.adapters.skills) tools.push(createSkillTool())
  if (container.adapters.mcp) tools.push(createListMcpResourcesTool(), createReadMcpResourceTool())
  if (container.adapters.lsp) tools.push(createLspTool())
  if (container.webFetch?.enabled && container.webFetchClient) tools.push(createWebFetchTool())
  return tools
}
