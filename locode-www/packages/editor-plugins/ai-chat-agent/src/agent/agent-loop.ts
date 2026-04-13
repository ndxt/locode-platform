import type {
  AgentTracePromptSection,
  ChatRequest,
  ChatStreamChunk,
  RunAttachmentInput,
  ThinkingConfig,
} from '@shenbi/ai-contracts';
import { Conversation } from './conversation';
import {
  buildPlannerPromptSections,
  buildPlannerSystemPrompt,
  buildSpecialistPromptSections,
  buildSpecialistSystemPrompt,
  createPromptSection,
} from './prompt';
import { parseExecutionPlan, parseToolCall } from './tool-parser';
import type {
  AgentDatabaseSelectionCandidate,
  AgentExecutionPlan,
  AgentExecutionTask,
  AgentRunOptions,
  AgentRuntimeRole,
  AgentTaskArtifact,
  AgentTurnTraceDraft,
  AgentWorkerRole,
} from './types';
import { createSpecialistSkillRegistry, type SkillRegistry } from '../skills/registry';
import type { ToolRegistry } from '../tools/registry';
import {
  createDatabaseDocumentRepairHint,
  createDatabaseDocumentSkeleton,
} from '../tools/database-document-contract';

export interface AgentChatClient {
  chatStream(
    request: ChatRequest,
    options?: { signal?: AbortSignal },
  ): AsyncIterable<ChatStreamChunk>;
}

export interface AgentLoopOptions {
  client: AgentChatClient;
  plannerTools: ToolRegistry;
  executionTools: ToolRegistry;
  plannerSkills: SkillRegistry;
  maxIterations?: number;
}

function isMetaParagraph(paragraph: string): boolean {
  return /现在应该直接(回复|回答)用户|现在需要(?:向)?用户|现在需要直接|用户要求|用户只说了|我已经完成了|should[\s\S]{0,80}(answer|reply|respond|provide)[\s\S]{0,40}user|direct(?:ly)?[\s\S]{0,20}(answer|reply|respond)[\s\S]{0,20}user|根据规则|这是一个读取操作|首先[,，]?\s*我应该|让我(?:先|直接|继续|再)|我(?:需要|应该|先|再)(?:先)?(?:了解|查看|确认|询问|列出|判断|检查|回复)|可以使用.*工具|<tool|execution_plan|list_files|read_json|list_component_contracts|read_component_contracts|list_database_documents|read_database_document|create_json_file|modify_json|replace_json|delete_json_file|replace_database_document|modify_database_document/i.test(
    paragraph,
  );
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

function stripThinkTags(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<\/think>/gi, '')
    .replace(/<think>/gi, '')
    .trim();
}

function stripControlBlocks(text: string): string {
  return text
    .replace(/<tool\b[\s\S]*?<\/tool>/gi, '')
    .replace(/<execution_plan\b[\s\S]*?<\/execution_plan>/gi, '')
    .trim();
}

function stripThinkingArtifacts(text: string): string {
  const normalized = stripControlBlocks(stripThinkTags(text));
  const paragraphs = splitParagraphs(normalized);
  const firstUserFacingIndex = paragraphs.findIndex((paragraph) => !isMetaParagraph(paragraph));
  if (firstUserFacingIndex >= 0) {
    return paragraphs.slice(firstUserFacingIndex).join('\n\n').trim();
  }
  return '';
}

function isLowSignalAssistantText(text: string): boolean {
  const normalized = text
    .replace(/[：:。.!?？,，、\s]/gu, '')
    .trim()
    .toLowerCase();
  return normalized === '用户' || normalized === 'user';
}

function extractUserFacingAssistantText(text: string): string {
  const normalized = stripThinkingArtifacts(text);
  if (!normalized) {
    return '';
  }
  return isLowSignalAssistantText(normalized) ? '' : normalized;
}

function extractThinkBlocks(text: string): string[] {
  return Array.from(text.matchAll(/<think>([\s\S]*?)<\/think>/gi))
    .map((match) => match[1]?.trim() ?? '')
    .filter(Boolean);
}

function extractThoughtArtifacts(text: string): string {
  const thinkBlocks = extractThinkBlocks(text);
  const sanitizedThinkBlocks = thinkBlocks
    .map((block) => stripControlBlocks(block))
    .filter(Boolean);
  const normalized = stripControlBlocks(stripThinkTags(text));
  const metaParagraphs = splitParagraphs(normalized).filter(
    (paragraph) => isMetaParagraph(paragraph) && !containsControlTag(paragraph),
  );
  return [...sanitizedThinkBlocks, ...metaParagraphs].join('\n\n').trim();
}

function containsControlTag(text: string): boolean {
  return /<tool\b|<execution_plan\b/i.test(text);
}

function stripLeadingClosedThinkBlocks(text: string): string | null {
  let remaining = text;
  while (true) {
    const trimmed = remaining.trimStart();
    if (!trimmed.toLowerCase().startsWith('<think>')) {
      return remaining;
    }
    const closeIndex = trimmed.toLowerCase().indexOf('</think>');
    if (closeIndex === -1) {
      return null;
    }
    remaining = trimmed.slice(closeIndex + '</think>'.length);
  }
}

function detectResponseMode(responseText: string): 'assistant' | 'tool' | 'undecided' {
  const withoutLeadingThink = stripLeadingClosedThinkBlocks(responseText);
  if (withoutLeadingThink === null) {
    return 'undecided';
  }

  const trimmed = withoutLeadingThink.trimStart();
  if (!trimmed) {
    return 'undecided';
  }
  if (trimmed.startsWith('<tool')) {
    return 'tool';
  }
  if (trimmed.startsWith('<')) {
    return 'undecided';
  }
  return 'assistant';
}

function createAbortError(message: string): Error {
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}

function createTraceId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function buildConversationHistorySection(messages: ChatRequest['messages']): AgentTracePromptSection | null {
  if (messages.length <= 2) {
    return null;
  }
  const historyLines = messages
    .slice(1, -1)
    .map((message) => `${message.role.toUpperCase()}:\n${message.content}`)
    .join('\n\n');
  if (!historyLines.trim()) {
    return null;
  }
  return createPromptSection({
    id: 'conversation-history',
    kind: 'conversation_history',
    title: 'Conversation History',
    source: 'conversation/history',
    content: historyLines,
  });
}

function buildTraceRequest(
  request: Omit<ChatRequest, 'trace'>,
  traceSessionId: string | undefined,
  traceDraft: AgentTurnTraceDraft,
): ChatRequest {
  const historySection = buildConversationHistorySection(request.messages);
  const promptSections = historySection
    ? [...traceDraft.promptSections, historySection]
    : [...traceDraft.promptSections];
  return {
    ...request,
    ...(traceSessionId
      ? {
        trace: {
          traceSessionId,
          clientCallId: createTraceId('call'),
          turnId: createTraceId('turn'),
          role: traceDraft.role,
          ...(traceDraft.taskId ? { taskId: traceDraft.taskId } : {}),
          iteration: traceDraft.iteration,
          phase: traceDraft.phase,
          skillIds: [...traceDraft.skillIds],
          toolNames: [...traceDraft.toolNames],
          taskSummary: traceDraft.taskSummary,
          promptSections,
          ...(traceDraft.breakpointPolicy ? { breakpointPolicy: traceDraft.breakpointPolicy } : {}),
        },
      }
      : {}),
  };
}

function createTaskBriefSection(content: string, source: string): AgentTracePromptSection {
  return createPromptSection({
    id: createTraceId('task'),
    kind: 'task_brief',
    title: 'Task Brief',
    source,
    content,
  });
}

function createRepairSection(content: string, source: string): AgentTracePromptSection {
  return createPromptSection({
    id: createTraceId('repair'),
    kind: 'repair_prompt',
    title: 'Repair Prompt',
    source,
    content,
  });
}

function createToolObservationSection(content: string, source: string): AgentTracePromptSection {
  return createPromptSection({
    id: createTraceId('tool-observation'),
    kind: 'tool_observation',
    title: 'Tool Observation',
    source,
    content,
  });
}

function createPlanningContinuationPrompt(toolName: string, summary: string, output: unknown) {
  return [
    `只读工具 "${toolName}" 已完成。`,
    `摘要：${summary}`,
    '结果 JSON：',
    JSON.stringify(output, null, 2),
    '继续规划。接下来只能再调用一个只读工具，或输出 execution_plan，或直接回答用户。',
  ].join('\n');
}

function createBlockedMutatingToolPrompt(toolName: string) {
  return [
    `规划阶段不能直接执行写操作工具 "${toolName}"。`,
    '请改为输出 execution_plan，并把本轮准备执行的全部任务列出来。',
  ].join('\n');
}

function createExecutionFailurePrompt(task: AgentExecutionTask, message: string) {
  return `任务 ${task.id}（${task.fileName}）执行失败：${message}`;
}

function createExecutionPlanRepairPrompt(message: string) {
  return [
    '你刚刚输出了 execution_plan，但其中的 JSON 不合法，暂时无法继续执行。',
    `错误原因：${message}`,
    '请重新输出完整且合法的 execution_plan XML。',
    '只允许输出 <execution_plan> ... </execution_plan>，不要附带解释文字。',
  ].join('\n');
}

function createPlannerResponseRepairPrompt() {
  return [
    '你刚刚没有给出可直接展示给用户的有效回复，也没有输出合法的工具调用或 execution_plan。',
    '请继续完成当前轮次，只允许以下三种形式之一：',
    '1. 输出一个只读工具 XML（list_files、read_json、list_database_documents 或 read_database_document）',
    '2. 输出完整且合法的 execution_plan XML',
    '3. 直接给用户一句简短明确的中文回复',
    '不要输出内部分析、元话术、工具名解释或残留词。',
  ].join('\n');
}

function createSpecialistRepairPrompt() {
  return [
    '你是执行专家，不要输出 execution_plan。',
    '请直接调用工具执行当前任务，或在无法执行时直接简短说明原因。',
  ].join('\n');
}

function createPatchFallbackPrompt(task: AgentExecutionTask, message: string) {
  return [
    `你刚刚对任务 ${task.id}（${task.fileName}）使用 patch_json 失败了。`,
    `失败原因：${message}`,
    '请先重新读取当前文件结构，再决定继续使用 patch_json，还是降级为 modify_json 或 replace_json。',
    '如果要追加数组项，优先使用 JSON Patch 风格的 add，并使用 `/path/-` 这类数组尾部路径。',
    '如果只是单点明确修改，可以用 modify_json；如果要整体重写某段结构，可以用 replace_json。',
    '你的下一条回复只输出一个 XML 工具块，不要附带解释文字。',
    '<tool name="read_json">',
    JSON.stringify({ name: task.fileName }, null, 2),
    '</tool>',
  ].join('\n');
}

function createDuplicateCreateFallbackPrompt(task: AgentExecutionTask, message: string) {
  return [
    `你刚刚对任务 ${task.id}（${task.fileName}）再次调用 create_json_file，但该文件已经存在。`,
    `失败原因：${message}`,
    '这说明当前任务对应的目标文件已经存在；不要再继续 create_json_file。',
    '从现在起把这个任务当成“修改已有文件”来处理。',
    '请先读取当前文件，然后改用 patch_json、modify_json 或 replace_json 完成后续补充。',
    '你的下一条回复只输出一个 XML 工具块，不要附带解释文字。',
    '<tool name="read_json">',
    JSON.stringify({ name: task.fileName }, null, 2),
    '</tool>',
  ].join('\n');
}

function stripTaskFileSuffix(fileName: string): string {
  return fileName
    .replace(/\.page\.json$/, '')
    .replace(/\.api\.json$/, '');
}

function mapGatewayTaskTypeFromFileName(fileName: string): 'G' | 'P' | 'U' | 'D' {
  const normalized = fileName.toLowerCase();
  if (/(save|create|add|submit|post)\.api\.json$/.test(normalized)) {
    return 'P';
  }
  if (/(update|edit|modify|put|patch)\.api\.json$/.test(normalized)) {
    return 'U';
  }
  if (/(delete|remove)\.api\.json$/.test(normalized)) {
    return 'D';
  }
  return 'G';
}

function createGatewayFallbackContent(fileName: string): Record<string, unknown> {
  const baseName = stripTaskFileSuffix(fileName);
  const routeUrl = `/${baseName.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`).replace(/^-/, '')}`;
  return {
    id: baseName,
    name: baseName,
    type: 'api-gateway',
    meta: {
      taskType: mapGatewayTaskTypeFromFileName(fileName),
      routeUrl,
      requestBodyType: 'obj',
      exitWhenError: false,
      logLevel: 1,
    },
    nodes: [
      {
        id: 'node-start',
        kind: 'start',
        label: '开始',
        position: { x: 80, y: 180 },
        config: {
          httpMethod: mapGatewayTaskTypeFromFileName(fileName) === 'G' ? 'GET' : 'POST',
          path: routeUrl,
        },
      },
      {
        id: 'node-service',
        kind: mapGatewayTaskTypeFromFileName(fileName) === 'G' ? 'query' : 'update',
        label: '业务节点',
        position: { x: 320, y: 180 },
        config: {},
      },
      {
        id: 'node-end',
        kind: 'end',
        label: '结束',
        position: { x: 560, y: 180 },
        config: { resultType: 'data', returnData: '{{ result }}' },
      },
    ],
    edges: [
      {
        id: 'edge-start-service',
        source: 'node-start',
        sourceHandle: 'next',
        target: 'node-service',
        targetHandle: 'input',
      },
      {
        id: 'edge-service-end',
        source: 'node-service',
        sourceHandle: 'result',
        target: 'node-end',
        targetHandle: 'input',
      },
    ],
  };
}

function createMalformedSpecialistToolInputRepairPrompt(task: AgentExecutionTask, message: string) {
  return [
    `你刚刚对任务 ${task.id}（${task.fileName}）输出了工具调用，但工具输入不是合法 JSON object。`,
    `失败原因：${message}`,
    '请重新输出同一个任务需要的 XML 工具块；<tool> 内部必须是单个合法 JSON object。',
    '常见错误包括：字符串值里包含未转义换行、尾随逗号、中文引号、把对象包成数组、或在 JSON 外附带解释文字。',
    '如果 JSFunction.body 需要多行，请写成 JSON 字符串中的 \\n，或改成单行字符串。',
    '下一条回复只输出一个 XML 工具块，不要附带解释文字。',
  ].join('\n');
}

function createObjectContentFallbackPrompt(
  task: AgentExecutionTask,
  toolName: 'create_json_file' | 'replace_json' | 'replace_database_document',
  message: string,
) {
  const baseName = stripTaskFileSuffix(task.fileName);
  const sampleContent =
    task.docType === 'model'
      ? createDatabaseDocumentSkeleton(task.targetDatabaseName ?? task.fileName)
      : task.docType === 'api'
        ? createGatewayFallbackContent(task.fileName)
        : { name: baseName, components: [] };
  const sampleToolInput =
    toolName === 'create_json_file'
      ? { docType: task.docType, baseName, content: sampleContent }
      : toolName === 'replace_database_document'
        ? {
          ...(task.targetDatabaseFileId
            ? { fileId: task.targetDatabaseFileId }
            : { name: task.targetDatabaseName ?? task.fileName }),
          content: sampleContent,
        }
        : { name: task.fileName, content: sampleContent };

  return [
    `你刚刚对任务 ${task.id}（${task.fileName}）调用 ${toolName} 时失败了。`,
    `失败原因：${message}`,
    `${toolName}.content 的顶层必须是 JSON object。不要输出数组 [...]、字符串或 null。`,
    task.docType === 'model'
      ? `模型任务必须写入真实 DatabaseERDocument。${createDatabaseDocumentRepairHint(task.targetDatabaseName ?? task.fileName)}`
      : '即使核心结构是 components/nodes 数组，也必须包在对象字段里。',
    '请直接重新输出一个合法的 XML 工具块；下一条回复不要附带解释文字。',
    `<tool name="${toolName}">`,
    JSON.stringify(sampleToolInput, null, 2),
    '</tool>',
  ].join('\n');
}

function getTaskInspectionToolHint(task: AgentExecutionTask): string {
  if (task.docType === 'model') {
    return '如果信息不足，可以先只输出一个 list_database_documents 或 read_database_document 工具块补充上下文。';
  }
  return '如果信息不足，可以先只输出一个 list_files 或 read_json 工具块补充上下文。';
}

function createSpecialistToolCallExample(task: AgentExecutionTask): string[] {
  if (task.docType === 'model') {
    if (task.action === 'modify') {
      return [
        '<tool name="modify_database_document">',
        JSON.stringify(
          {
            ...(task.targetDatabaseFileId
              ? { fileId: task.targetDatabaseFileId }
              : { name: task.targetDatabaseName ?? task.fileName }),
            path: '$.groups',
            value: [],
          },
          null,
          2,
        ),
        '</tool>',
      ];
    }

    return [
      '<tool name="replace_database_document">',
      JSON.stringify(
        {
          ...(task.targetDatabaseFileId
            ? { fileId: task.targetDatabaseFileId }
            : { name: task.targetDatabaseName ?? task.fileName }),
          content: createDatabaseDocumentSkeleton(task.targetDatabaseName ?? task.fileName),
        },
        null,
        2,
      ),
      '</tool>',
    ];
  }

  if (task.action === 'delete') {
    return [
      '<tool name="delete_json_file">',
      JSON.stringify({ name: task.fileName }, null, 2),
      '</tool>',
    ];
  }

  if (task.action === 'modify') {
    return [
      '<tool name="patch_json">',
      JSON.stringify(
        {
          name: task.fileName,
          operations: [{ op: 'set', path: '$.exampleField', value: 'example' }],
        },
        null,
        2,
      ),
      '</tool>',
    ];
  }

  return [
    '<tool name="create_json_file">',
    JSON.stringify(
      {
        docType: task.docType,
        baseName: stripTaskFileSuffix(task.fileName),
      },
      null,
      2,
    ),
    '</tool>',
  ];
}

function createMissingTaskExecutionPrompt(task: AgentExecutionTask) {
  return [
    `你还没有真正执行任务 ${task.id}（${task.fileName}）。`,
    '当前任务不是纯分析任务，不能只给口头说明。',
    `请继续调用合适的工具真实完成这个任务；${getTaskInspectionToolHint(task)}`,
    '你的下一条回复优先只输出一个 XML 工具块，不要附带解释文字。可参考：',
    ...createSpecialistToolCallExample(task),
  ].join('\n');
}

function createSpecialistKickoffPrompt(task: AgentExecutionTask): string {
  const actionText = task.action === 'create' ? '创建' : task.action === 'modify' ? '修改' : '删除';
  return [
    `当前任务是${actionText}${task.fileName}。`,
    '如果当前简报已经足够，请直接输出一个 XML 工具块开始执行，不要先写分析说明。',
    getTaskInspectionToolHint(task),
    task.docType === 'model'
      ? `这是一个真实数据库文档任务，目标数据库是 ${task.targetDatabaseName ?? task.fileName}。必须先读取数据库，再写入 nodes / edges / groups。`
      : '',
    task.action === 'create' && task.docType !== 'model'
      ? '创建文件时，必须一次性在 create_json_file 的 content 中提供完整内容，不要先创建骨架再 patch。'
      : '',
    '示例：',
    ...createSpecialistToolCallExample(task),
  ].filter(Boolean).join('\n');
}

function describeSpecialistRole(role: AgentWorkerRole): string {
  switch (role) {
    case 'page-specialist':
      return '页面专家';
    case 'api-specialist':
      return '接口专家';
    case 'model-specialist':
      return '模型专家';
    case 'cleanup-specialist':
      return '清理专家';
  }
}

function createTaskPrompt(
  originalPrompt: string,
  plan: AgentExecutionPlan,
  task: AgentExecutionTask,
  dependencyArtifacts: AgentTaskArtifact[],
): string {
  return [
    `原始用户需求：${originalPrompt}`,
    `本轮计划摘要：${plan.summary}`,
    `你的身份：${describeSpecialistRole(task.owner)}`,
    '当前只需要完成下面这个已确认任务：',
    JSON.stringify(task, null, 2),
    task.docType === 'model'
      ? `目标数据库：${task.targetDatabaseName ?? task.fileName}${task.targetDatabaseFileId ? `（fileId: ${task.targetDatabaseFileId}）` : ''}`
      : '',
    dependencyArtifacts.length > 0
      ? ['已完成依赖任务产物：', JSON.stringify(dependencyArtifacts, null, 2)].join('\n')
      : '',
    '请根据这个任务简报和当前工作区状态，决定具体文件内容并真实执行工具。',
    task.owner === 'page-specialist' && dependencyArtifacts.some((artifact) => artifact.docType === 'api')
      ? '当前依赖里已经包含 Gateway 任务产物。页面中的 callGateway 必须写真实的 callGateway.gatewayFileId，并直接使用这些 artifact.fileId；不要写 path、routeUrl 或占位字符串。'
      : '',
    task.owner === 'model-specialist'
      ? '模型任务不再生成 .model.json.txt。只能修改已选中的真实 db 文档；若数据库信息缺失，必须中止，不能猜测。'
      : '',
    task.docType === 'model'
      ? '如果需要补充上下文，只能先用 list_database_documents 或 read_database_document。'
      : '如果需要查看现有文档，可以先 list_files 或 read_json。',
    '不要输出 execution_plan。',
    createSpecialistKickoffPrompt(task),
  ].join('\n');
}

function createDependencyFailurePrompt(task: AgentExecutionTask, failedDependencies: string[]) {
  return `任务 ${task.id}（${task.fileName}）因依赖失败未执行：${failedDependencies.join('、')}`;
}

function isCleanupDeleteTask(task: AgentExecutionTask): boolean {
  return task.owner === 'cleanup-specialist' && task.action === 'delete';
}

function canBatchCleanupDeleteTask(
  task: AgentExecutionTask,
  currentBatch: AgentExecutionTask[],
  failed: Map<string, string>,
): boolean {
  if (!isCleanupDeleteTask(task)) {
    return false;
  }
  const failedDependencies = (task.dependsOn ?? []).filter((dependency) => failed.has(dependency));
  if (failedDependencies.length > 0) {
    return false;
  }
  const currentBatchIds = new Set(currentBatch.map((item) => item.id));
  return !(task.dependsOn ?? []).some((dependency) => currentBatchIds.has(dependency));
}

function createSpecialistToolObservationPrompt(
  task: AgentExecutionTask,
  toolName: string,
  summary: string,
  output: unknown,
  hasExecutedMutatingTool: boolean,
) {
  const nextStepGuidance =
    toolName === 'create_json_file'
      ? '文件已创建成功。正常情况下文件应已包含完整内容，你可以直接用一句简短中文说明已完成。如果确实遗漏了关键内容，可以改用 patch_json 或 replace_json 补充，但不能再次 create_json_file。'
      : hasExecutedMutatingTool
        ? '如果任务已经完成，可以直接用一句简短中文说明已完成；否则继续只调用一个工具。'
        : '你还没有真正完成任务。下一条回复必须继续输出一个 XML 工具块，不要直接总结。';
  return [
    `工具 "${toolName}" 已执行完成。`,
    `摘要：${summary}`,
    '结果 JSON：',
    JSON.stringify(output, null, 2),
    `当前任务：${task.id}（${task.fileName}）`,
    nextStepGuidance,
  ].join('\n');
}

function isReadOnlyToolName(toolName: string): boolean {
  return [
    'list_files',
    'read_json',
    'list_component_contracts',
    'read_component_contracts',
    'list_gateway_node_contracts',
    'read_gateway_node_contracts',
    'list_database_documents',
    'read_database_document',
  ].includes(toolName);
}

function sortTasksByDependency(tasks: AgentExecutionTask[]): AgentExecutionTask[] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const ordered: AgentExecutionTask[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();

  const visit = (task: AgentExecutionTask) => {
    if (visited.has(task.id)) {
      return;
    }
    if (visiting.has(task.id)) {
      ordered.push(task);
      visited.add(task.id);
      return;
    }
    visiting.add(task.id);
    for (const dependency of task.dependsOn ?? []) {
      const dependentTask = byId.get(dependency);
      if (dependentTask) {
        visit(dependentTask);
      }
    }
    visiting.delete(task.id);
    visited.add(task.id);
    ordered.push(task);
  };

  for (const task of tasks) {
    visit(task);
  }

  return ordered.filter(
    (task, index, list) => list.findIndex((candidate) => candidate.id === task.id) === index,
  );
}

function getSpecialistToolRegistry(
  executionTools: ToolRegistry,
  role: AgentWorkerRole,
): ToolRegistry {
  switch (role) {
    case 'page-specialist':
      return executionTools.subset([
        'list_files',
        'read_json',
        'list_component_contracts',
        'read_component_contracts',
        'create_json_file',
        'patch_json',
        'replace_json',
        'modify_json',
      ]);
    case 'api-specialist':
      return executionTools.subset([
        'list_files',
        'read_json',
        'list_gateway_node_contracts',
        'read_gateway_node_contracts',
        'create_json_file',
        'patch_json',
        'replace_json',
        'modify_json',
      ]);
    case 'model-specialist':
      return executionTools.subset([
        'list_database_documents',
        'read_database_document',
        'replace_database_document',
        'modify_database_document',
      ]);
    case 'cleanup-specialist':
      return executionTools.subset(['list_files', 'read_json', 'delete_json_file']);
  }
}

function isArtifactLike(value: unknown): value is {
  fileId: string;
  name: string;
  path?: string;
  docType?: AgentExecutionTask['docType'];
} {
  return Boolean(value) && typeof value === 'object' && typeof (value as { fileId?: unknown }).fileId === 'string' && typeof (value as { name?: unknown }).name === 'string';
}

function extractArtifactsFromToolOutput(
  task: AgentExecutionTask,
  output: unknown,
): AgentTaskArtifact[] {
  if (!output || typeof output !== 'object') {
    return [];
  }

  const record = output as { file?: unknown; files?: unknown };
  const files = [
    ...(isArtifactLike(record.file) ? [record.file] : []),
    ...(Array.isArray(record.files) ? record.files.filter(isArtifactLike) : []),
  ];

  return files.map((file) => ({
    taskId: task.id,
    fileId: file.fileId,
    name: file.name,
    ...(typeof file.path === 'string' ? { path: file.path } : {}),
    docType: file.docType ?? task.docType,
    ...(task.purpose ? { purpose: task.purpose } : {}),
  }));
}

function resolveDependencyArtifacts(
  task: AgentExecutionTask,
  tasksById: Map<string, AgentExecutionTask>,
  artifactStore: Map<string, AgentTaskArtifact[]>,
): AgentTaskArtifact[] {
  const dependencyIds = task.dependsOn ?? [];
  const artifacts = dependencyIds.flatMap((dependencyId) => artifactStore.get(dependencyId) ?? []);
  const requiredApiDependencies = dependencyIds.flatMap((dependencyId) => {
    const dependencyTask = tasksById.get(dependencyId);
    return dependencyTask && dependencyTask.docType === 'api' ? [dependencyTask] : [];
  });

  if (
    task.owner === 'page-specialist' &&
    requiredApiDependencies.length > 0 &&
    !requiredApiDependencies.every((dependencyTask) =>
      artifacts.some((artifact) => artifact.taskId === dependencyTask.id && artifact.docType === 'api'),
    )
  ) {
    throw new Error(
      `任务 ${task.id}（${task.fileName}）依赖的 Gateway 任务未产出可用 fileId，无法回填 callGateway.gatewayFileId`,
    );
  }

  if (task.owner === 'model-specialist' && !task.targetDatabaseFileId) {
    throw new Error(`任务 ${task.id}（${task.fileName}）缺少 targetDatabaseFileId，无法执行真实数据库写入`);
  }

  return artifacts;
}

function isDatabaseCandidateLike(value: unknown): value is AgentDatabaseSelectionCandidate {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof (value as { fileId?: unknown }).fileId === 'string' &&
    typeof (value as { name?: unknown }).name === 'string'
  );
}

function normalizeLookupValue(value: string | undefined): string {
  return value?.trim().toLowerCase() ?? '';
}

function normalizePromptText(value: string): string {
  return value.replace(/\s+/g, '').toLowerCase();
}

interface StreamResponseOptions extends Pick<AgentRunOptions, 'signal' | 'onEvent'> {
  agentRole: AgentRuntimeRole;
  taskId?: string;
  emitAssistantDeltas: boolean;
}

export class AgentLoop {
  private readonly client: AgentChatClient;
  private readonly plannerTools: ToolRegistry;
  private readonly executionTools: ToolRegistry;
  private readonly plannerSkills: SkillRegistry;
  private readonly maxIterations: number;

  constructor(options: AgentLoopOptions) {
    this.client = options.client;
    this.plannerTools = options.plannerTools;
    this.executionTools = options.executionTools;
    this.plannerSkills = options.plannerSkills;
    this.maxIterations = options.maxIterations ?? 10;
  }

  private emitStatus(
    options: Pick<AgentRunOptions, 'onEvent'>,
    agentRole: AgentRuntimeRole,
    message: string,
    taskId?: string,
  ) {
    options.onEvent?.({
      type: 'status',
      agentRole,
      ...(taskId ? { taskId } : {}),
      message,
    });
  }

  private async streamResponse(request: ChatRequest, options: StreamResponseOptions) {
    let responseText = '';
    let streamedAssistantText = '';
    let streamedThoughtText = '';
    let preparedUserMessage: string | undefined;
    let responseMode: 'assistant' | 'tool' | 'undecided' = 'undecided';
    let resetAssistantText = false;

    for await (const chunk of this.client.chatStream(request, {
      ...(options.signal ? { signal: options.signal } : {}),
    })) {
      if (chunk.preparedUserMessage) {
        preparedUserMessage = chunk.preparedUserMessage;
        options.onEvent?.({
          type: 'prepared_user_message',
          content: chunk.preparedUserMessage,
        });
      }
      responseText += chunk.delta ?? '';
      const nextThoughtText = extractThoughtArtifacts(responseText);
      if (nextThoughtText.startsWith(streamedThoughtText)) {
        const thoughtDelta = nextThoughtText.slice(streamedThoughtText.length);
        if (thoughtDelta) {
          streamedThoughtText = nextThoughtText;
          options.onEvent?.({
            type: 'thought_delta',
            agentRole: options.agentRole,
            ...(options.taskId ? { taskId: options.taskId } : {}),
            delta: thoughtDelta,
          });
        }
      }
      if (containsControlTag(responseText)) {
        if (streamedAssistantText && !resetAssistantText && options.emitAssistantDeltas) {
          options.onEvent?.({
            type: 'assistant_reset',
          });
          resetAssistantText = true;
          streamedAssistantText = '';
        }
        responseMode = 'tool';
        continue;
      }
      if (responseMode !== 'tool') {
        responseMode = detectResponseMode(responseText);
        if (responseMode === 'assistant' && options.emitAssistantDeltas) {
          const nextAssistantText = extractUserFacingAssistantText(responseText);
          if (!nextAssistantText && streamedAssistantText) {
            options.onEvent?.({
              type: 'assistant_reset',
            });
            streamedAssistantText = '';
            continue;
          }
          if (nextAssistantText.startsWith(streamedAssistantText)) {
            const delta = nextAssistantText.slice(streamedAssistantText.length);
            if (delta) {
              streamedAssistantText = nextAssistantText;
              options.onEvent?.({
                type: 'assistant_delta',
                delta,
              });
            }
          } else if (nextAssistantText !== streamedAssistantText) {
            if (streamedAssistantText) {
              options.onEvent?.({
                type: 'assistant_reset',
              });
            }
            streamedAssistantText = nextAssistantText;
            if (nextAssistantText) {
              options.onEvent?.({
                type: 'assistant_delta',
                delta: nextAssistantText,
              });
            }
          }
        }
      }
    }

    return {
      responseText,
      streamedAssistantText,
      streamedThoughtText,
      preparedUserMessage,
    };
  }

  private async executeTool(
    registry: ToolRegistry,
    toolName: string,
    input: Record<string, unknown>,
    options: Pick<AgentRunOptions, 'onEvent'>,
    agentRole: AgentRuntimeRole,
    taskId?: string,
    turnId?: string,
  ) {
    options.onEvent?.({
      type: 'tool_call',
      agentRole,
      ...(taskId ? { taskId } : {}),
      ...(turnId ? { turnId } : {}),
      toolName,
      input,
    });
    const result = await registry.execute(toolName, input);
    options.onEvent?.({
      type: 'tool_result',
      agentRole,
      ...(taskId ? { taskId } : {}),
      ...(turnId ? { turnId } : {}),
      toolName,
      ok: true,
      summary: result.summary,
      ...(result.output !== undefined ? { output: result.output } : {}),
    });
    return result;
  }

  private async listDatabaseSelectionCandidates(
    options: Pick<AgentRunOptions, 'onEvent'>,
    turnId?: string,
  ): Promise<AgentDatabaseSelectionCandidate[]> {
    const result = await this.executeTool(
      this.executionTools.subset(['list_database_documents']),
      'list_database_documents',
      {},
      options,
      'planner',
      undefined,
      turnId,
    );
    const files = Array.isArray((result.output as { files?: unknown }).files)
      ? (result.output as { files: unknown[] }).files
      : [];
    return files
      .filter(isDatabaseCandidateLike)
      .map((candidate) => ({
        fileId: candidate.fileId,
        name: candidate.name,
        ...(typeof candidate.path === 'string' ? { path: candidate.path } : {}),
      }));
  }

  private matchDatabaseCandidate(
    task: AgentExecutionTask,
    candidates: AgentDatabaseSelectionCandidate[],
  ): AgentDatabaseSelectionCandidate | undefined {
    if (task.targetDatabaseFileId) {
      return candidates.find((candidate) => candidate.fileId === task.targetDatabaseFileId);
    }

    const exactNames = new Set(
      [task.targetDatabaseName, task.fileName]
        .map((value) => normalizeLookupValue(value))
        .filter(Boolean),
    );
    if (exactNames.size === 0) {
      return undefined;
    }

    return candidates.find((candidate) => exactNames.has(normalizeLookupValue(candidate.name)));
  }

  private async bindModelTaskDatabases(
    plan: AgentExecutionPlan,
    options: AgentRunOptions,
    turnId?: string,
  ): Promise<AgentExecutionPlan> {
    const modelTasks = plan.tasks.filter((task) => task.docType === 'model');
    if (modelTasks.length === 0) {
      return plan;
    }

    const candidates = await this.listDatabaseSelectionCandidates(options, turnId);
    if (candidates.length === 0) {
      throw new Error('当前没有可用数据库文档，模型任务无法继续执行。');
    }

    const nextTasks = plan.tasks.map((task) => ({
      ...task,
      ...(task.dependsOn ? { dependsOn: [...task.dependsOn] } : {}),
    }));
    const unresolvedTaskIndexes: number[] = [];
    const normalizedPrompt = normalizePromptText(options.prompt);

    for (let index = 0; index < nextTasks.length; index += 1) {
      const task = nextTasks[index]!;
      if (task.docType !== 'model') {
        continue;
      }

      if (candidates.length === 1) {
        const onlyCandidate = candidates[0]!;
        task.targetDatabaseFileId = onlyCandidate.fileId;
        task.targetDatabaseName = onlyCandidate.name;
        task.fileName = onlyCandidate.name;
        continue;
      }

      const matched = this.matchDatabaseCandidate(task, candidates);
      if (matched) {
        const explicitByPrompt = normalizedPrompt.includes(normalizePromptText(matched.name));
        if (explicitByPrompt) {
          task.targetDatabaseFileId = matched.fileId;
          task.targetDatabaseName = matched.name;
          task.fileName = matched.name;
          continue;
        }

        unresolvedTaskIndexes.push(index);
        continue;
      }

      unresolvedTaskIndexes.push(index);
    }

    if (unresolvedTaskIndexes.length > 0) {
      if (!options.requestDatabaseSelection) {
        throw new Error('存在多个数据库候选，且当前环境无法请求用户选择目标数据库。');
      }

      const unresolvedTasks = unresolvedTaskIndexes.map((index) => nextTasks[index]!);
      const selection = await options.requestDatabaseSelection(candidates, unresolvedTasks);
      if (selection.outcome !== 'confirmed') {
        throw createAbortError('Database selection cancelled');
      }

      const selectedCandidate = candidates.find((candidate) => candidate.fileId === selection.fileId);
      if (!selectedCandidate) {
        throw new Error(`所选数据库不存在：${selection.fileId}`);
      }

      for (const index of unresolvedTaskIndexes) {
        const task = nextTasks[index]!;
        task.targetDatabaseFileId = selectedCandidate.fileId;
        task.targetDatabaseName = selectedCandidate.name;
        task.fileName = selectedCandidate.name;
      }
    }

    const previousTaskByDatabase = new Map<string, string>();
    for (const task of nextTasks) {
      if (task.docType !== 'model' || !task.targetDatabaseFileId) {
        continue;
      }
      const previousTaskId = previousTaskByDatabase.get(task.targetDatabaseFileId);
      if (previousTaskId) {
        const dependsOn = task.dependsOn ?? [];
        if (!dependsOn.includes(previousTaskId)) {
          task.dependsOn = [...dependsOn, previousTaskId];
        }
      }
      previousTaskByDatabase.set(task.targetDatabaseFileId, task.id);
    }

    return {
      ...plan,
      tasks: nextTasks,
    };
  }

  private async runSpecialistTask(
    task: AgentExecutionTask,
    plan: AgentExecutionPlan,
    options: AgentRunOptions,
    dependencyArtifacts: AgentTaskArtifact[],
  ): Promise<{ message: string; artifacts: AgentTaskArtifact[] }> {
    const tools = getSpecialistToolRegistry(this.executionTools, task.owner);
    const skills = createSpecialistSkillRegistry(task.owner);
    const systemPromptSections = buildSpecialistPromptSections(task.owner, skills, tools);
    const conversation = new Conversation(buildSpecialistSystemPrompt(task.owner, skills, tools));
    const taskPrompt = createTaskPrompt(options.prompt, plan, task, dependencyArtifacts);
    conversation.addUserMessage(taskPrompt);

    const thinking: ThinkingConfig = {
      type: options.thinkingEnabled ? 'enabled' : 'disabled',
    };
    let hasExecutedMutatingTool = false;
    let attemptedPatchFallback = false;
    let attemptedDuplicateCreateFallback = false;
    let attemptedObjectContentFallback = false;
    const artifactMap = new Map<string, AgentTaskArtifact>();
    let nextTraceSections: AgentTracePromptSection[] = [
      createTaskBriefSection(taskPrompt, `${task.owner}/task-brief`),
      ...(dependencyArtifacts.length > 0
        ? [createPromptSection({
          id: `${task.id}-dependency-artifacts`,
          kind: 'dependency_artifacts',
          title: 'Dependency Artifacts',
          source: `${task.owner}/dependencies`,
          content: JSON.stringify(dependencyArtifacts, null, 2),
        })]
        : []),
    ];
    let phase = 'task_execution';

    for (let iteration = 0; iteration < this.maxIterations; iteration += 1) {
      this.emitStatus(
        options,
        task.owner,
        iteration === 0 ? 'Starting specialist task' : `Continuing specialist task ${iteration}`,
        task.id,
      );
      const traceRequest = buildTraceRequest(
        {
          messages: conversation.toChatMessages(),
          model: options.model,
          thinking,
          stream: true,
        },
        options.traceSessionId,
        {
          role: task.owner,
          taskId: task.id,
          iteration,
          phase,
          taskSummary: `${task.id}: ${task.fileName}`,
          promptSections: [...systemPromptSections, ...nextTraceSections],
          toolNames: tools.list().map((tool) => tool.name),
          skillIds: skills.list().map((skill) => skill.id),
        },
      );
      const turnId = traceRequest.trace?.turnId;
      const { responseText, streamedThoughtText } = await this.streamResponse(
        traceRequest,
        {
          ...(options.signal ? { signal: options.signal } : {}),
          ...(options.onEvent ? { onEvent: options.onEvent } : {}),
          agentRole: task.owner,
          taskId: task.id,
          emitAssistantDeltas: false,
        },
      );

      if (streamedThoughtText) {
        options.onEvent?.({
          type: 'thought_complete',
          agentRole: task.owner,
          taskId: task.id,
          summary: '已完成思考过程，点击查看',
        });
      }

      if (/<execution_plan\b/i.test(responseText)) {
        const repairPrompt = createSpecialistRepairPrompt();
        conversation.addUserMessage(repairPrompt);
        nextTraceSections = [createRepairSection(repairPrompt, `${task.owner}/execution-plan-repair`)];
        phase = 'repair';
        options.onEvent?.({
          type: 'repair_triggered',
          agentRole: task.owner,
          taskId: task.id,
          reason: 'specialist 输出了 execution_plan',
          repairPrompt,
          ...(turnId ? { turnId } : {}),
        });
        this.emitStatus(options, task.owner, 'Repairing specialist response', task.id);
        continue;
      }

      let parsedToolCall = null;
      try {
        parsedToolCall = parseToolCall(responseText);
      } catch (error) {
        if (/<tool\b/i.test(responseText)) {
          const message = error instanceof Error ? error.message : 'Tool input is invalid';
          const repairPrompt = createMalformedSpecialistToolInputRepairPrompt(task, message);
          conversation.addUserMessage(repairPrompt);
          nextTraceSections = [createRepairSection(repairPrompt, `${task.owner}/tool-json-repair`)];
          phase = 'repair';
          options.onEvent?.({
            type: 'repair_triggered',
            agentRole: task.owner,
            taskId: task.id,
            reason: message,
            repairPrompt,
            ...(turnId ? { turnId } : {}),
          });
          this.emitStatus(options, task.owner, 'Repairing specialist response', task.id);
          continue;
        }
        throw error;
      }
      if (!parsedToolCall) {
        const finalText = extractUserFacingAssistantText(responseText);
        if (!hasExecutedMutatingTool) {
          const repairPrompt = createMissingTaskExecutionPrompt(task);
          conversation.addUserMessage(repairPrompt);
          nextTraceSections = [createRepairSection(repairPrompt, `${task.owner}/missing-execution-repair`)];
          phase = 'repair';
          options.onEvent?.({
            type: 'repair_triggered',
            agentRole: task.owner,
            taskId: task.id,
            reason: 'specialist 尚未执行写工具',
            repairPrompt,
            ...(turnId ? { turnId } : {}),
          });
          this.emitStatus(options, task.owner, 'Repairing specialist response', task.id);
          continue;
        }
        if (finalText) {
          conversation.addAssistantMessage(finalText);
        }
        return {
          message: finalText,
          artifacts: Array.from(artifactMap.values()),
        };
      }

      try {
        const result = await this.executeTool(
          tools,
          parsedToolCall.name,
          parsedToolCall.input,
          options,
          task.owner,
          task.id,
          turnId,
        );
        if (!isReadOnlyToolName(parsedToolCall.name)) {
          hasExecutedMutatingTool = true;
        }
        for (const artifact of extractArtifactsFromToolOutput(task, result.output)) {
          artifactMap.set(`${artifact.taskId}:${artifact.fileId}`, artifact);
        }
        const observationPrompt = createSpecialistToolObservationPrompt(
          task,
          parsedToolCall.name,
          result.summary,
          result.output,
          hasExecutedMutatingTool,
        );
        conversation.addUserMessage(observationPrompt);
        nextTraceSections = [
          createToolObservationSection(
            observationPrompt,
            `${task.owner}/tool/${parsedToolCall.name}`,
          ),
        ];
        phase = 'tool_observation';
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Tool execution failed';
        options.onEvent?.({
          type: 'tool_result',
          agentRole: task.owner,
          taskId: task.id,
          ...(turnId ? { turnId } : {}),
          toolName: parsedToolCall.name,
          ok: false,
          summary: message,
          output: { error: message },
        });
        if (
          parsedToolCall.name === 'patch_json' &&
          !attemptedPatchFallback &&
          /Current value does not match oldValue|patch_json .*?:|Object segment can only be used on objects|Array segment can only be used on arrays|Final object segment can only be used on objects|Final array segment can only be used on arrays|Replace target does not exist|Delete target does not exist|Insert index is out of bounds|Add index is out of bounds|Append token|Test operation failed/i.test(
            message,
          )
        ) {
          attemptedPatchFallback = true;
          const repairPrompt = createPatchFallbackPrompt(task, message);
          conversation.addUserMessage(repairPrompt);
          nextTraceSections = [createRepairSection(repairPrompt, `${task.owner}/patch-fallback`)];
          phase = 'repair';
          options.onEvent?.({
            type: 'repair_triggered',
            agentRole: task.owner,
            taskId: task.id,
            reason: message,
            repairPrompt,
            ...(turnId ? { turnId } : {}),
          });
          this.emitStatus(options, task.owner, 'Repairing specialist response', task.id);
          continue;
        }
        if (
          parsedToolCall.name === 'create_json_file' &&
          task.action === 'create' &&
          !attemptedDuplicateCreateFallback &&
          /already exists/i.test(message)
        ) {
          attemptedDuplicateCreateFallback = true;
          const repairPrompt = createDuplicateCreateFallbackPrompt(task, message);
          conversation.addUserMessage(repairPrompt);
          nextTraceSections = [createRepairSection(repairPrompt, `${task.owner}/duplicate-create-fallback`)];
          phase = 'repair';
          options.onEvent?.({
            type: 'repair_triggered',
            agentRole: task.owner,
            taskId: task.id,
            reason: message,
            repairPrompt,
            ...(turnId ? { turnId } : {}),
          });
          this.emitStatus(options, task.owner, 'Repairing specialist response', task.id);
          continue;
        }
        if (
          (
            parsedToolCall.name === 'create_json_file' ||
            parsedToolCall.name === 'replace_json' ||
            parsedToolCall.name === 'replace_database_document'
          ) &&
          !attemptedObjectContentFallback &&
          /content must be a JSON object/i.test(message)
        ) {
          attemptedObjectContentFallback = true;
          const repairPrompt = createObjectContentFallbackPrompt(task, parsedToolCall.name, message);
          conversation.addUserMessage(repairPrompt);
          nextTraceSections = [createRepairSection(repairPrompt, `${task.owner}/object-content-fallback`)];
          phase = 'repair';
          options.onEvent?.({
            type: 'repair_triggered',
            agentRole: task.owner,
            taskId: task.id,
            reason: message,
            repairPrompt,
            ...(turnId ? { turnId } : {}),
          });
          this.emitStatus(options, task.owner, 'Repairing specialist response', task.id);
          continue;
        }
        throw new Error(createExecutionFailurePrompt(task, message));
      }
    }

    throw new Error(`任务 ${task.id}（${task.fileName}）超过最大执行轮次`);
  }

  private async runCleanupBatch(
    tasks: AgentExecutionTask[],
    options: AgentRunOptions,
  ): Promise<void> {
    const tools = getSpecialistToolRegistry(this.executionTools, 'cleanup-specialist');
    this.emitStatus(options, 'cleanup-specialist', 'Starting specialist task');
    await this.executeTool(
      tools,
      'delete_json_file',
      { names: tasks.map((task) => task.fileName) },
      options,
      'cleanup-specialist',
    );
  }

  private async executePlan(plan: AgentExecutionPlan, options: AgentRunOptions) {
    const orderedTasks = sortTasksByDependency(plan.tasks);
    const tasksById = new Map(orderedTasks.map((task) => [task.id, task]));
    const succeeded = new Set<string>();
    const failed = new Map<string, string>();
    const artifactStore = new Map<string, AgentTaskArtifact[]>();

    for (let index = 0; index < orderedTasks.length; index += 1) {
      const task = orderedTasks[index]!;
      const failedDependencies = (task.dependsOn ?? []).filter((dependency) =>
        failed.has(dependency),
      );
      if (failedDependencies.length > 0) {
        const message = createDependencyFailurePrompt(task, failedDependencies);
        failed.set(task.id, message);
        options.onEvent?.({ type: 'error', message, agentRole: task.owner, taskId: task.id });
        continue;
      }

      if (isCleanupDeleteTask(task)) {
        const batch: AgentExecutionTask[] = [task];
        let cursor = index + 1;
        while (cursor < orderedTasks.length) {
          const candidate = orderedTasks[cursor]!;
          if (!canBatchCleanupDeleteTask(candidate, batch, failed)) {
            break;
          }
          batch.push(candidate);
          cursor += 1;
        }

        if (batch.length > 1) {
          try {
            await this.runCleanupBatch(batch, options);
            for (const item of batch) {
              succeeded.add(item.id);
            }
          } catch (error) {
            const message = error instanceof Error ? error.message : '批量删除执行失败';
            for (const item of batch) {
              const failureMessage = createExecutionFailurePrompt(item, message);
              failed.set(item.id, failureMessage);
              options.onEvent?.({
                type: 'error',
                message: failureMessage,
                agentRole: item.owner,
                taskId: item.id,
              });
            }
          }
          index = cursor - 1;
          continue;
        }
      }

      try {
        const dependencyArtifacts = resolveDependencyArtifacts(task, tasksById, artifactStore);
        const result = await this.runSpecialistTask(task, plan, options, dependencyArtifacts);
        if (result.artifacts.length > 0) {
          artifactStore.set(task.id, result.artifacts);
        }
        succeeded.add(task.id);
      } catch (error) {
        failed.set(task.id, error instanceof Error ? error.message : '任务执行失败');
        options.onEvent?.({
          type: 'error',
          message: failed.get(task.id) ?? '任务执行失败',
          agentRole: task.owner,
          taskId: task.id,
        });
      }
    }

    if (failed.size > 0) {
      throw new Error(Array.from(failed.values()).join('；'));
    }
    return succeeded;
  }

  async run(options: AgentRunOptions): Promise<string> {
    const plannerPromptSections = buildPlannerPromptSections(this.plannerSkills, this.plannerTools);
    const conversation = new Conversation(
      buildPlannerSystemPrompt(this.plannerSkills, this.plannerTools),
      options.history,
    );
    conversation.addUserMessage(options.prompt);
    let remainingTurnAttachments: RunAttachmentInput[] | undefined = options.attachments;

    const thinking: ThinkingConfig = {
      type: options.thinkingEnabled ? 'enabled' : 'disabled',
    };
    let nextTraceSections: AgentTracePromptSection[] = [
      createTaskBriefSection(options.prompt, 'planner/task-brief'),
    ];
    let phase = 'planning';

    for (let iteration = 0; iteration < this.maxIterations; iteration += 1) {
      this.emitStatus(
        options,
        'planner',
        iteration === 0 ? 'Planning request' : `Continuing planning after inspection ${iteration}`,
      );
      const traceRequest = buildTraceRequest(
        {
          messages: conversation.toChatMessages(),
          model: options.model,
          ...(remainingTurnAttachments ? { attachments: remainingTurnAttachments } : {}),
          thinking,
          stream: true,
        },
        options.traceSessionId,
        {
          role: 'planner',
          iteration,
          phase,
          taskSummary: options.prompt,
          promptSections: [...plannerPromptSections, ...nextTraceSections],
          toolNames: this.plannerTools.list().map((tool) => tool.name),
          skillIds: this.plannerSkills.list().map((skill) => skill.id),
          ...(options.breakpointPolicy ? { breakpointPolicy: options.breakpointPolicy } : {}),
        },
      );
      const turnId = traceRequest.trace?.turnId;
      const { responseText, streamedAssistantText, streamedThoughtText, preparedUserMessage } =
        await this.streamResponse(
          traceRequest,
          {
            ...(options.signal ? { signal: options.signal } : {}),
            ...(options.onEvent ? { onEvent: options.onEvent } : {}),
            agentRole: 'planner',
            emitAssistantDeltas: true,
          },
        );
      if (preparedUserMessage) {
        conversation.replaceLastUserMessage(preparedUserMessage);
      }
      remainingTurnAttachments = undefined;

      if (streamedThoughtText) {
        options.onEvent?.({
          type: 'thought_complete',
          agentRole: 'planner',
          summary: '已完成思考过程，点击查看',
        });
      }
      if (
        iteration === 0
        && options.breakpointPolicy === 'after_planner_first_turn'
        && options.waitForPlannerResume
      ) {
        await options.waitForPlannerResume({
          responseText,
          ...(preparedUserMessage ? { preparedUserMessage } : {}),
          thoughtText: streamedThoughtText,
        });
      }

      let parsedExecutionPlan = null;
      try {
        parsedExecutionPlan = parseExecutionPlan(responseText);
      } catch (error) {
        if (/<execution_plan\b/i.test(responseText)) {
          const message = error instanceof Error ? error.message : 'Execution plan is invalid';
          const repairPrompt = createExecutionPlanRepairPrompt(message);
          conversation.addUserMessage(repairPrompt);
          nextTraceSections = [createRepairSection(repairPrompt, 'planner/execution-plan-repair')];
          phase = 'repair';
          options.onEvent?.({
            type: 'repair_triggered',
            agentRole: 'planner',
            reason: message,
            repairPrompt,
            ...(turnId ? { turnId } : {}),
          });
          this.emitStatus(options, 'planner', 'Repairing execution plan');
          continue;
        }
        throw error;
      }

      if (parsedExecutionPlan) {
        conversation.addAssistantMessage(parsedExecutionPlan.raw);
        if (!options.requestExecutionConfirmation) {
          throw new Error('Execution confirmation callback is unavailable');
        }

        const executablePlan = await this.bindModelTaskDatabases(parsedExecutionPlan.plan, options, turnId);
        options.onEvent?.({
          type: 'plan_parsed',
          agentRole: 'planner',
          ...(turnId ? { turnId } : {}),
          plan: executablePlan,
        });
        this.emitStatus(options, 'planner', 'Waiting for execution confirmation');
        const confirmation = await options.requestExecutionConfirmation(executablePlan);
        if (confirmation !== 'confirmed') {
          throw createAbortError('Execution plan cancelled');
        }

        this.emitStatus(options, 'planner', 'Executing approved plan');
        await this.executePlan(executablePlan, options);
        options.onEvent?.({ type: 'done', content: '' });
        return '';
      }

      const parsedToolCall = parseToolCall(responseText);
      if (!parsedToolCall) {
        const finalText = extractUserFacingAssistantText(responseText);
        if (!finalText) {
          options.onEvent?.({ type: 'assistant_reset' });
          const repairPrompt = createPlannerResponseRepairPrompt();
          conversation.addUserMessage(repairPrompt);
          nextTraceSections = [createRepairSection(repairPrompt, 'planner/response-repair')];
          phase = 'repair';
          options.onEvent?.({
            type: 'repair_triggered',
            agentRole: 'planner',
            reason: 'planner 没有输出合法回复、工具或 execution_plan',
            repairPrompt,
            ...(turnId ? { turnId } : {}),
          });
          this.emitStatus(options, 'planner', 'Repairing planner response');
          continue;
        }
        if (finalText.startsWith(streamedAssistantText)) {
          const remainingDelta = finalText.slice(streamedAssistantText.length);
          if (remainingDelta) {
            options.onEvent?.({
              type: 'assistant_delta',
              delta: remainingDelta,
            });
          }
        } else if (finalText && !streamedAssistantText) {
          options.onEvent?.({
            type: 'assistant_delta',
            delta: finalText,
          });
        }
        if (finalText) {
          conversation.addAssistantMessage(finalText);
        }
        options.onEvent?.({ type: 'done', content: finalText });
        return finalText;
      }

      conversation.addAssistantMessage(parsedToolCall.raw);
      if (!isReadOnlyToolName(parsedToolCall.name)) {
        const observationPrompt = conversation.addToolObservation(
          parsedToolCall.name,
          'Planning stage blocked a mutating tool call.',
          { guidance: createBlockedMutatingToolPrompt(parsedToolCall.name) },
        );
        nextTraceSections = [
          createToolObservationSection(
            observationPrompt,
            `planner/blocked-tool/${parsedToolCall.name}`,
          ),
        ];
        phase = 'tool_observation';
        this.emitStatus(options, 'planner', 'Preparing execution plan');
        continue;
      }

      try {
        const result = await this.executeTool(
          this.plannerTools,
          parsedToolCall.name,
          parsedToolCall.input,
          options,
          'planner',
          undefined,
          turnId,
        );
        const observationPrompt = createPlanningContinuationPrompt(
          parsedToolCall.name,
          result.summary,
          result.output,
        );
        conversation.addUserMessage(observationPrompt);
        nextTraceSections = [
          createToolObservationSection(
            observationPrompt,
            `planner/tool/${parsedToolCall.name}`,
          ),
        ];
        phase = 'tool_observation';
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Tool execution failed';
        const observationPrompt = createPlanningContinuationPrompt(
          parsedToolCall.name,
          message,
          { error: message },
        );
        conversation.addUserMessage(observationPrompt);
        nextTraceSections = [
          createToolObservationSection(
            observationPrompt,
            `planner/tool-error/${parsedToolCall.name}`,
          ),
        ];
        phase = 'tool_observation';
        options.onEvent?.({
          type: 'tool_result',
          agentRole: 'planner',
          ...(turnId ? { turnId } : {}),
          toolName: parsedToolCall.name,
          ok: false,
          summary: message,
          output: { error: message },
        });
      }
    }

    const timeoutMessage = 'Agent stopped after reaching the maximum number of planning iterations';
    options.onEvent?.({ type: 'error', message: timeoutMessage });
    throw new Error(timeoutMessage);
  }
}
