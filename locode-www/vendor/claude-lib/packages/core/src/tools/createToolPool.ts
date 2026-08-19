import type { LspAdapter, McpAdapter, SkillProvider } from '../adapters/types.js';
import type { RuntimeTool } from './types.js';
import type { ToolRegistryContext } from './types.js';
import {
  createAgentCancelTool,
  createAgentListTool,
  createAgentTool,
  createAgentWaitTool,
} from './agent/createAgentTool.js';
import {
  createListAttachmentsTool,
  createReadAttachmentTool,
  createSearchAttachmentsTool,
} from './attachments/createAttachmentTools.js';
import { createDirectoryTool } from './file/createDirectoryTool.js';
import { createDeleteTool } from './file/createDeleteTool.js';
import { createEditTool } from './file/createEditTool.js';
import { createMoveTool } from './file/createMoveTool.js';
import { createReadTool } from './file/createReadTool.js';
import { createWriteTool } from './file/createWriteTool.js';
import { createLspTool } from './lsp/createLspTool.js';
import { createListMcpResourcesTool } from './mcp/createListMcpResourcesTool.js';
import { createReadMcpResourceTool } from './mcp/createReadMcpResourceTool.js';
import { createGlobTool } from './search/createGlobTool.js';
import { createGrepTool } from './search/createGrepTool.js';
import { createSkillTool } from './skill/createSkillTool.js';
import { createTodoWriteTool } from './todo/createTodoWriteTool.js';
import { createWebFetchTool } from './web/createWebFetchTool.js';
import { createEnterPlanModeTool } from './plan/createEnterPlanModeTool.js';
import { createExitPlanModeTool } from './plan/createExitPlanModeTool.js';
import { createAskUserQuestionTool } from './user/createAskUserQuestionTool.js';
import { createDeclaredSkillTool } from './skill/createDeclaredSkillTool.js';

type ToolPoolContext = ToolRegistryContext & {
  adapters?: {
    skills?: SkillProvider;
    mcp?: McpAdapter;
    lsp?: LspAdapter;
  };
};

export function createToolPool(context: ToolPoolContext): RuntimeTool[] {
  const tools: RuntimeTool[] = [
    createReadTool(),
    createEditTool(),
    createWriteTool(),
    createDirectoryTool(),
    createDeleteTool(),
    createMoveTool(),
    createGlobTool(),
    createGrepTool(),
    createTodoWriteTool(),
    createAskUserQuestionTool(),
  ];
  if (context.subagents?.enabled !== false) {
    tools.push(
      createAgentTool(),
      createAgentListTool(),
      createAgentWaitTool(),
      createAgentCancelTool(),
    );
  }
  if (context.planMode.enabled) {
    tools.push(createEnterPlanModeTool(), createExitPlanModeTool());
  }
  if (context.attachments?.enabled && context.attachmentStore) {
    tools.push(
      createListAttachmentsTool(),
      createReadAttachmentTool(),
      createSearchAttachmentsTool(),
    );
  }
  const skillsProvider = context.skillsProvider ?? context.adapters?.skills;
  const mcp = context.mcp ?? context.adapters?.mcp;
  const lsp = context.lsp ?? context.adapters?.lsp;
  if (skillsProvider || mcp?.listSkills || mcp?.loadSkill) tools.push(createSkillTool());
  if (context.activeSkillTools?.length) {
    tools.push(...context.activeSkillTools.map((tool) => createDeclaredSkillTool(tool)));
  }
  if (mcp) tools.push(createListMcpResourcesTool(), createReadMcpResourceTool());
  if (lsp) tools.push(createLspTool());
  if (context.webFetch?.enabled && context.webFetchClient) tools.push(createWebFetchTool());
  return tools.map(classifyBuiltInTool);
}

function classifyBuiltInTool(tool: RuntimeTool): RuntimeTool {
  if (tool.effects) return tool;
  if (
    [
      'Edit',
      'Write',
      'CreateDirectory',
      'Delete',
      'Move',
      'TodoWrite',
      'EnterPlanMode',
      'ExitPlanMode',
    ].includes(tool.name)
  ) {
    return { ...tool, effects: { workspace: 'write' } };
  }
  if (
    [
      'Read',
      'Glob',
      'Grep',
      'LSP',
      'ListAttachments',
      'ReadAttachment',
      'SearchAttachments',
    ].includes(tool.name)
  ) {
    return { ...tool, effects: { workspace: 'read' } };
  }
  if (['WebFetch', 'ListMcpResources', 'ReadMcpResource'].includes(tool.name)) {
    return { ...tool, effects: { workspace: 'none', external: 'read' } };
  }
  if (['AskUserQuestion', 'Skill'].includes(tool.name) || tool.name.startsWith('skill__')) {
    return { ...tool, effects: { workspace: 'none' } };
  }
  return tool;
}
