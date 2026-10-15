import { artifactDiffDigest } from './artifactDiff.js';

export interface LocodeMarkdownPlanTask {
  id: string;
  title: string;
  status?: string;
  dependencies: string[];
  acceptance: Array<{ id: string; criterion: string }>;
  body: string;
  intent: string;
  intentDigest: string;
}
export interface LocodeMarkdownPlanDiagnostic {
  severity: 'warning' | 'error';
  code: string;
  taskId?: string;
  message: string;
}
export interface LocodeMarkdownPlan {
  context: string;
  tasks: LocodeMarkdownPlanTask[];
  diagnostics: LocodeMarkdownPlanDiagnostic[];
}

const heading = /^###\s+([A-Za-z][A-Za-z0-9_-]*)\s+(.+?)\s*#*\s*$/;
const field =
  /^\s*(?:[-*+]\s+)?(状态|进度|事实记录|工件与证据|下一步|Status|Facts|Evidence|Next)\s*[:：]/i;
const progressLogHeading = /^##[ \t]+(?:进度记录|成果与验证记录|Progress log)(?:[ \t]+#+)?[ \t]*$/i;

/** Extract stable readable task IDs. Markdown status is never machine evidence. */
export async function parseMarkdownPlan(source: string): Promise<LocodeMarkdownPlan> {
  const diagnostics: LocodeMarkdownPlanDiagnostic[] = [];
  let clean = source;
  try {
    const region = findGeneratedPlanProgress(source);
    if (region) clean = source.slice(0, region.start) + source.slice(region.end);
  } catch (error) {
    diagnostics.push({
      severity: 'error',
      code: 'plan.progress.section_invalid',
      message: error instanceof Error ? error.message : String(error),
    });
  }
  const lines = clean.split(/\r?\n/);
  const tasks: LocodeMarkdownPlanTask[] = [];
  const context: string[] = [];
  let current: { id: string; title: string; lines: string[] } | undefined;
  let fence: { character: string; length: number } | undefined;
  let progressLog = false;
  const append = (line: string) => {
    if (current) current.lines.push(line);
    else if (!progressLog) context.push(line);
  };
  const finish = async () => {
    if (!current) return;
    const body = current.lines.join('\n');
    const intent = [current.id, current.title, ...current.lines.filter((line) => !field.test(line))]
      .join('\n')
      .trimEnd();
    const status = body
      .match(/^\s*(?:[-*+]\s+)?(?:状态|进度|Status)\s*[:：]\s*(.+)$/im)?.[1]
      ?.trim();
    const deps = body
      .match(/^\s*(?:[-*+]\s+)?(?:依赖|Dependencies)\s*[:：]\s*(.+)$/im)?.[1]
      ?.trim();
    const dependencyList = deps?.replace(/[。．.]+$/u, '').trim();
    const dependencies =
      !dependencyList || /^(?:无|none|-|—)$/i.test(dependencyList)
        ? []
        : dependencyList.split(/[，,、；;\s]+/).filter(Boolean);
    const acceptance: LocodeMarkdownPlanTask['acceptance'] = [];
    let criteriaFence: { character: string; length: number } | undefined;
    for (const line of current.lines) {
      const code = line.match(/^ {0,3}(`{3,}|~{3,})(.*)/);
      if (code) {
        const marker = code[1]!;
        if (!criteriaFence) criteriaFence = { character: marker[0]!, length: marker.length };
        else if (
          marker[0] === criteriaFence.character &&
          marker.length >= criteriaFence.length &&
          !code[2]!.trim()
        )
          criteriaFence = undefined;
        continue;
      }
      if (criteriaFence) continue;
      const criteria = line.match(
        /^\s*(?:[-*+]\s+)?(?:核对|验收|Acceptance)\s*[:：]\s*(.+)$/i,
      )?.[1];
      if (!criteria) {
        const standalone = line.match(
          /^\s*-\s*(?:\[[ xX]\]\s*)?([A-Za-z][A-Za-z0-9_-]*-A[A-Za-z0-9_-]*)\s+(.+)$/,
        );
        if (standalone) acceptance.push({ id: standalone[1]!, criterion: standalone[2]!.trim() });
        continue;
      }
      for (const item of criteria.split(/[；;]/)) {
        const match = item.trim().match(/^([A-Za-z][A-Za-z0-9_-]*)\s+(.+)$/);
        if (match) acceptance.push({ id: match[1]!, criterion: match[2]!.trim() });
        else if (item.trim())
          diagnostics.push({
            severity: 'warning',
            code: 'plan.acceptance.id_missing',
            taskId: current.id,
            message: 'Use a stable acceptance ID such as T01-A01 before this criterion.',
          });
      }
    }
    tasks.push({
      id: current.id,
      title: current.title,
      ...(status ? { status } : {}),
      dependencies,
      acceptance,
      body,
      intent,
      intentDigest: await artifactDiffDigest(intent),
    });
    current = undefined;
  };
  for (const line of lines) {
    const code = line.match(/^ {0,3}(`{3,}|~{3,})(.*)/);
    if (code) {
      const marker = code[1]!;
      if (!fence) fence = { character: marker[0]!, length: marker.length };
      else if (marker[0] === fence.character && marker.length >= fence.length && !code[2]!.trim())
        fence = undefined;
      append(line);
      continue;
    }
    // Only the designated log is non-intent prose. Any real heading ends it,
    // including task headings and nested constraints; fenced examples do not.
    if (!fence && /^#{1,6}\s/.test(line)) progressLog = false;
    const task = !fence && line.match(heading);
    if (task) {
      await finish();
      current = { id: task[1]!, title: task[2]!, lines: [] };
    } else if (!fence && /^#{1,2}\s/.test(line)) {
      await finish();
      progressLog = progressLogHeading.test(line);
      append(line);
    } else append(line);
  }
  await finish();
  const ids = new Set<string>();
  const acceptanceIds = new Set<string>();
  for (const task of tasks) {
    if (ids.has(task.id))
      diagnostics.push({
        severity: 'error',
        code: 'plan.task.id_duplicate',
        taskId: task.id,
        message: `Duplicate task ID: ${task.id}.`,
      });
    ids.add(task.id);
    for (const criterion of task.acceptance) {
      if (acceptanceIds.has(criterion.id))
        diagnostics.push({
          severity: 'error',
          code: 'plan.acceptance.id_duplicate',
          taskId: task.id,
          message: `Duplicate acceptance ID: ${criterion.id}.`,
        });
      acceptanceIds.add(criterion.id);
    }
  }
  for (const task of tasks)
    for (const dependency of task.dependencies) {
      if (dependency === task.id || !ids.has(dependency))
        diagnostics.push({
          severity: 'error',
          code: 'plan.task.dependency_invalid',
          taskId: task.id,
          message: `Unresolved or self dependency: ${dependency}.`,
        });
    }
  if (!tasks.length)
    diagnostics.push({
      severity: 'warning',
      code: 'plan.tasks.none',
      message:
        'No stable task headings were found; the complete Markdown remains readable and editable.',
    });
  return { context: context.join('\n').trimEnd(), tasks, diagnostics };
}

/** Generated markers inside fenced examples are human content, not editable progress regions. */
export function findGeneratedPlanProgress(
  source: string,
): { start: number; end: number } | undefined {
  let fence: { character: string; length: number } | undefined;
  let start: number | undefined;
  let region: { start: number; end: number } | undefined;
  for (const match of source.matchAll(/[^\r\n]*(?:\r?\n|$)/g)) {
    const line = match[0];
    if (!line) continue;
    const code = line.match(/^ {0,3}(`{3,}|~{3,})(.*)/);
    if (code) {
      const marker = code[1]!;
      if (!fence) fence = { character: marker[0]!, length: marker.length };
      else if (marker[0] === fence.character && marker.length >= fence.length && !code[2]!.trim())
        fence = undefined;
      continue;
    }
    if (fence) continue;
    if (line.trim() === '<!-- locode-plan-progress -->') {
      if (start !== undefined || region)
        throw new Error('Plan contains duplicate generated progress sections.');
      start = match.index;
    } else if (line.trim() === '<!-- /locode-plan-progress -->') {
      if (start === undefined)
        throw new Error('Plan contains an unmatched generated progress marker.');
      region = { start, end: match.index + line.length };
      start = undefined;
    }
  }
  if (start !== undefined)
    throw new Error('Plan contains an incomplete generated progress section.');
  return region;
}
