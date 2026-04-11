import type {
  AgentExecutionTask,
  AgentTaskAction,
  AgentPlanTarget,
  AgentSummaryChangeKind,
  AgentSummaryDocType,
  AgentWorkerRole,
  ParsedExecutionPlan,
  ParsedToolCall,
} from './types';

const TOOL_CALL_PATTERN = /<tool\s+name="([^"]+)"\s*>([\s\S]*?)<\/tool>/i;
const EXECUTION_PLAN_PATTERN = /<execution_plan\s*>([\s\S]*?)<\/execution_plan>/i;

const DOC_SUFFIXES = {
  page: '.page.json',
  api: '.api.json',
} as const;

function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith('```')) {
    return trimmed;
  }
  return trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function closeBalancedJsonObject(source: string): string {
  const start = source.indexOf('{');
  if (start === -1) {
    return source;
  }

  const closers: string[] = [];
  let inString = false;
  let escaped = false;
  let result = '';

  for (let index = start; index < source.length; index += 1) {
    const char = source[index]!;
    result += char;

    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === '\\') {
        escaped = true;
        continue;
      }
      if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '{') {
      closers.push('}');
      continue;
    }
    if (char === '[') {
      closers.push(']');
      continue;
    }
    if ((char === '}' || char === ']') && closers.length > 0) {
      const expected = closers[closers.length - 1];
      if (expected === char) {
        closers.pop();
        if (closers.length === 0) {
          return result;
        }
      }
    }
  }

  return `${result}${closers.reverse().join('')}`;
}

function extractFirstJsonObject(source: string): string {
  const start = source.indexOf('{');
  if (start === -1) {
    return source;
  }

  const closers: string[] = [];
  let inString = false;
  let escaped = false;
  let result = '';

  for (let index = start; index < source.length; index += 1) {
    const char = source[index]!;
    result += char;

    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === '\\') {
        escaped = true;
        continue;
      }
      if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '{') {
      closers.push('}');
      continue;
    }
    if (char === '[') {
      closers.push(']');
      continue;
    }
    if ((char === '}' || char === ']') && closers.length > 0) {
      const expected = closers[closers.length - 1];
      if (expected === char) {
        closers.pop();
        if (closers.length === 0) {
          return result;
        }
      }
    }
  }

  return result || source;
}

function parseJsonObject(name: string, rawInput: string, label: string): Record<string, unknown> {
  const normalized = stripCodeFence(rawInput);
  if (!normalized && name === 'list_files') {
    return {};
  }
  const attempts = [
    normalized,
    closeBalancedJsonObject(normalized),
    extractFirstJsonObject(normalized),
    closeBalancedJsonObject(extractFirstJsonObject(normalized)),
  ];

  for (const candidate of attempts) {
    if (!candidate && name === 'list_files') {
      return {};
    }
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next recovery strategy.
    }
  }

  throw new Error(`${label} "${name}" input must be a valid JSON object`);
}

function parseToolInput(name: string, rawInput: string): Record<string, unknown> {
  return parseJsonObject(name, rawInput, 'Tool');
}

function normalizeDocType(value: unknown): AgentSummaryDocType {
  return value === 'page' || value === 'api' || value === 'model' || value === 'unknown'
    ? value
    : 'unknown';
}

function normalizeChange(value: unknown): AgentSummaryChangeKind {
  return value === 'created' || value === 'modified' || value === 'deleted' ? value : 'modified';
}

function normalizeTaskAction(value: unknown): AgentTaskAction | null {
  return value === 'create' || value === 'modify' || value === 'delete' ? value : null;
}

function normalizeWorkerRole(value: unknown): AgentWorkerRole | null {
  return value === 'page-specialist' ||
    value === 'api-specialist' ||
    value === 'model-specialist' ||
    value === 'cleanup-specialist'
    ? value
    : null;
}

function normalizeTaskOwner(
  action: AgentTaskAction,
  owner: AgentWorkerRole,
  docType: Extract<AgentSummaryDocType, 'page' | 'api' | 'model'>,
): AgentWorkerRole {
  if (action === 'delete') {
    return 'cleanup-specialist';
  }
  if (owner !== 'cleanup-specialist') {
    return owner;
  }
  if (docType === 'page') {
    return 'page-specialist';
  }
  if (docType === 'api') {
    return 'api-specialist';
  }
  return 'model-specialist';
}

function hasValidTaskFileName(
  action: AgentTaskAction,
  docType: Extract<AgentSummaryDocType, 'page' | 'api' | 'model'>,
  fileName: string,
): boolean {
  if (!fileName) {
    return false;
  }
  const normalized = fileName.trim().toLowerCase();
  if (
    normalized === '(none)' ||
    normalized === 'none' ||
    normalized === 'n/a' ||
    normalized === 'null'
  ) {
    return false;
  }
  if (docType === 'model') {
    return normalized !== '.model.json.txt';
  }
  if (action === 'delete' || action === 'modify' || action === 'create') {
    return normalized.endsWith(DOC_SUFFIXES[docType]);
  }
  return true;
}

function normalizeModelTaskFileName(fileName: string): string {
  const normalized = fileName.trim();
  return normalized.endsWith('.model.json.txt')
    ? normalized.slice(0, -'.model.json.txt'.length)
    : normalized;
}

function hasBundledCrudDescription(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized) {
    return false;
  }

  return (
    /增删改查|删改查|crud/.test(normalized) ||
    (normalized.includes('管理接口') && !normalized.includes('详情')) ||
    (normalized.includes('管理') && normalized.includes('接口')) ||
    ((normalized.includes('create') || normalized.includes('新增')) &&
      (normalized.includes('delete') || normalized.includes('删除')) &&
      (normalized.includes('update') || normalized.includes('更新') || normalized.includes('修改')) &&
      (normalized.includes('query') || normalized.includes('list') || normalized.includes('查询')))
  );
}

function isBundledCrudApiTask(
  docType: Extract<AgentSummaryDocType, 'page' | 'api' | 'model'>,
  fileName: string,
  purpose: string,
  acceptanceCriteria: string[],
): boolean {
  if (docType !== 'api') {
    return false;
  }

  const normalizedFileName = fileName.trim().toLowerCase();
  if (
    /(?:^|[-_])(manage|manager|crud|api)(?:\.api\.json)$/.test(normalizedFileName) ||
    /(?:manage|manager|crud)\.api\.json$/.test(normalizedFileName)
  ) {
    return true;
  }

  if (hasBundledCrudDescription(purpose)) {
    return true;
  }

  return acceptanceCriteria.some((criterion) => hasBundledCrudDescription(criterion));
}

function parseExecutionPlanObject(rawInput: string): ParsedExecutionPlan['plan'] {
  const parsed = parseJsonObject('execution_plan', rawInput, 'Execution plan');
  if (Array.isArray((parsed as { steps?: unknown }).steps)) {
    throw new Error('Execution plan uses deprecated steps format; use tasks instead');
  }
  const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : '';
  const tasksValue = Array.isArray((parsed as { tasks?: unknown }).tasks)
    ? (parsed as { tasks: unknown[] }).tasks
    : [];
  if (!summary) {
    throw new Error('Execution plan requires summary');
  }
  if (tasksValue.length === 0) {
    throw new Error('Execution plan requires at least one task');
  }

  const tasks = tasksValue.flatMap((task) => {
    if (!task || typeof task !== 'object') {
      return [];
    }
    const id =
      typeof (task as { id?: unknown }).id === 'string' ? (task as { id: string }).id.trim() : '';
    const owner = normalizeWorkerRole((task as { owner?: unknown }).owner);
    const action = normalizeTaskAction((task as { action?: unknown }).action);
    const docType = normalizeDocType((task as { docType?: unknown }).docType);
    const fileName =
      typeof (task as { fileName?: unknown }).fileName === 'string'
        ? (task as { fileName: string }).fileName.trim()
        : '';
    const purpose =
      typeof (task as { purpose?: unknown }).purpose === 'string'
        ? (task as { purpose: string }).purpose.trim()
        : '';
    const acceptanceCriteria = Array.isArray(
      (task as { acceptanceCriteria?: unknown }).acceptanceCriteria,
    )
      ? (task as { acceptanceCriteria: unknown[] }).acceptanceCriteria.filter(
          (value): value is string => typeof value === 'string' && value.trim().length > 0,
        )
      : [];
    const dependsOn = Array.isArray((task as { dependsOn?: unknown }).dependsOn)
      ? (task as { dependsOn: unknown[] }).dependsOn.filter(
          (value): value is string => typeof value === 'string' && value.trim().length > 0,
        )
      : [];
    const contextHints = Array.isArray((task as { contextHints?: unknown }).contextHints)
      ? (task as { contextHints: unknown[] }).contextHints.filter(
          (value): value is string => typeof value === 'string' && value.trim().length > 0,
        )
      : [];
    if (
      !id ||
      !owner ||
      !action ||
      (docType !== 'page' && docType !== 'api' && docType !== 'model') ||
      !hasValidTaskFileName(action, docType, fileName) ||
      acceptanceCriteria.length === 0
    ) {
      return [];
    }
    if (isBundledCrudApiTask(docType, fileName, purpose, acceptanceCriteria)) {
      throw new Error(
        `API task "${fileName}" bundles multiple CRUD actions. Query/create/update/delete must be split into separate .api.json files`,
      );
    }
    const normalizedTask: AgentExecutionTask = {
      id,
      owner: normalizeTaskOwner(action, owner, docType),
      action,
      docType,
      fileName: docType === 'model' ? normalizeModelTaskFileName(fileName) : fileName,
      acceptanceCriteria,
      ...(typeof (task as { targetDatabaseFileId?: unknown }).targetDatabaseFileId === 'string'
        && (task as { targetDatabaseFileId: string }).targetDatabaseFileId.trim()
        ? { targetDatabaseFileId: (task as { targetDatabaseFileId: string }).targetDatabaseFileId.trim() }
        : {}),
      ...(typeof (task as { targetDatabaseName?: unknown }).targetDatabaseName === 'string'
        && (task as { targetDatabaseName: string }).targetDatabaseName.trim()
        ? { targetDatabaseName: (task as { targetDatabaseName: string }).targetDatabaseName.trim() }
        : {}),
      ...(purpose ? { purpose } : {}),
      ...(dependsOn.length > 0 ? { dependsOn } : {}),
      ...(contextHints.length > 0 ? { contextHints } : {}),
    };
    return [normalizedTask];
  });
  if (tasks.length === 0) {
    throw new Error('Execution plan requires at least one valid task');
  }

  return {
    summary,
    tasks,
    ...(Array.isArray(parsed.nextSuggestions)
      ? {
          nextSuggestions: parsed.nextSuggestions.filter(
            (value): value is string => typeof value === 'string' && value.trim().length > 0,
          ),
        }
      : {}),
  };
}

export function parseToolCall(responseText: string): ParsedToolCall | null {
  const match = TOOL_CALL_PATTERN.exec(responseText);
  if (!match) {
    return null;
  }

  const name = match[1];
  const rawInput = match[2];
  if (!name || rawInput === undefined) {
    return null;
  }

  return {
    name,
    input: parseToolInput(name, rawInput),
    raw: match[0],
  };
}

export function parseExecutionPlan(responseText: string): ParsedExecutionPlan | null {
  const match = EXECUTION_PLAN_PATTERN.exec(responseText);
  if (!match) {
    return null;
  }

  const rawInput = match[1];
  if (rawInput === undefined) {
    return null;
  }

  const plan = parseExecutionPlanObject(rawInput);
  return {
    plan,
    raw: match[0],
  };
}
