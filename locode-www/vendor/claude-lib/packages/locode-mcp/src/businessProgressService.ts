import {
  projectBusinessProgress,
  validateBusinessProgress,
  type BatchProgress,
  type BusinessProgress,
  type BusinessProgressEvidence,
  type BusinessProgressIdentity,
  type TaskVerificationContentProjection,
} from '@local/claude-code-agent-core/browser';
import { artifactDiffDigest } from './artifactDiff.js';
import {
  findGeneratedPlanProgress,
  parseMarkdownPlan,
  type LocodeMarkdownPlan,
} from './planMarkdown.js';
import type { LocodeArtifactInput, LocodeStageResult } from './types.js';

export interface LocodeBusinessPlanSnapshot {
  identity: BusinessProgressIdentity;
  name: string;
  source: string;
  moduleId?: string;
  path?: string;
}
export interface LocodeBusinessPlanBaseline {
  planDocId: string;
  expectedGeneration: string;
  expectedNodeRevision: string;
  expectedContentRevision: string;
  expectedDigest: string;
}
export interface LocodeBusinessProgressStageInput extends LocodeBusinessPlanBaseline {
  /** Complete Markdown after merging against the independently read baseline. */
  source: string;
}
export interface LocodeBusinessProgressServiceOptions {
  applicationId: string;
  listPlans(): Promise<Array<Omit<LocodeBusinessPlanSnapshot, 'source'>>>;
  readPlan(planDocId: string): Promise<LocodeBusinessPlanSnapshot>;
  stageArtifacts(artifacts: LocodeArtifactInput[]): Promise<LocodeStageResult>;
}
export interface LocodeBusinessPlanRecord {
  snapshot: LocodeBusinessPlanSnapshot;
  digest: string;
  plan: LocodeMarkdownPlan;
}

/** Ordinary Markdown plans. The execution ledger stays in session storage. */
export class LocodeBusinessProgressService {
  constructor(private readonly options: LocodeBusinessProgressServiceOptions) {}
  async readRecord(planDocId: string): Promise<LocodeBusinessPlanRecord> {
    const snapshot = await this.snapshot(planDocId);
    return {
      snapshot,
      digest: await artifactDiffDigest(snapshot.source),
      plan: await parseMarkdownPlan(snapshot.source),
    };
  }
  async readBoundRecord(baseline: LocodeBusinessPlanBaseline) {
    const record = await this.readRecord(baseline.planDocId);
    await assertBaseline(record.snapshot, baseline);
    return record;
  }
  async read(input: { planDocId?: string; offset?: number; limit?: number } = {}) {
    const offset = input.offset ?? 0;
    const limit = input.limit ?? 25;
    assertPage(offset, limit);
    if (!input.planDocId) {
      const plans = await this.options.listPlans();
      for (const plan of plans) this.assertPlanIdentity(plan.identity);
      const items = plans.slice(offset, offset + limit);
      return {
        applicationId: this.options.applicationId,
        selectionRequired: plans.length > 1,
        total: plans.length,
        offset,
        limit,
        hasMore: offset + items.length < plans.length,
        nextOffset: offset + items.length < plans.length ? offset + items.length : null,
        plans: items,
      };
    }
    const record = await this.readRecord(input.planDocId);
    return {
      ...record,
      identity: record.snapshot.identity,
      planName: record.snapshot.name,
      source: record.snapshot.source,
      observation: 'saved-plan-document' as const,
      freshAcceptanceVerified: false,
    };
  }
  /** Editing Markdown cannot supply machine evidence or change the execution ledger. */
  async stage(input: LocodeBusinessProgressStageInput) {
    assertStageInput(input);
    const snapshot = await this.snapshot(input.planDocId);
    await assertBaseline(snapshot, input);
    return this.stageSource(snapshot, input.source);
  }
  /** Host-only projection of genuine ledger observations. */
  async stageFromBatch(
    baseline: LocodeBusinessPlanBaseline,
    batch: BatchProgress,
    evidence?: BusinessProgressEvidence[],
    signal?: AbortSignal,
    taskIds?: string[],
  ) {
    signal?.throwIfAborted();
    const record = await this.readBoundRecord(baseline);
    const selected = taskIds ?? [];
    assertSelectedTasks(record.plan, selected);
    const progress = projectBusinessProgress(batch, {
      identity: record.snapshot.identity,
      ...(evidence ? { evidence } : {}),
    });
    signal?.throwIfAborted();
    return this.stageSource(
      record.snapshot,
      renderBusinessPlan(record.snapshot.source, progress, selected),
      {
        targetTotal: progress.targets.length,
        requirementTotal: progress.requirements?.knownIds.length ?? 0,
      },
    );
  }
  private async stageSource(
    snapshot: LocodeBusinessPlanSnapshot,
    source: string,
    counts: { targetTotal?: number; requirementTotal?: number } = {},
  ) {
    const stage = await this.options.stageArtifacts([
      {
        fileType: 'md',
        fileId: snapshot.identity.planDocId,
        docType: 'plan',
        name: snapshot.name,
        expectedNodeRevision: snapshot.identity.nodeRevision,
        expectedContentRevision: snapshot.identity.contentRevision,
        source,
      },
    ]);
    return {
      ...stage,
      ...counts,
      planDocId: snapshot.identity.planDocId,
      identity: snapshot.identity,
      persisted: false,
      nextAction:
        'Review the artifact stage and commit its existing stageId, then independently read the plan.',
    };
  }
  private async snapshot(planDocId: string) {
    exact(planDocId);
    const snapshot = await this.options.readPlan(planDocId);
    this.assertPlanIdentity(snapshot.identity);
    if (snapshot.identity.planDocId !== planDocId || typeof snapshot.source !== 'string')
      throw new Error('Plan document identity or Markdown source does not match.');
    return snapshot;
  }
  private assertPlanIdentity(identity: BusinessProgressIdentity) {
    if (identity.applicationId !== this.options.applicationId)
      throw new Error('Plan belongs to another application.');
    exact(identity.planDocId);
    for (const version of [identity.generation, identity.nodeRevision, identity.contentRevision])
      if (!/^(0|[1-9]\d*)$/.test(version))
        throw new Error('Plan requires canonical native version baselines.');
  }
}

const progressTableHeader =
  '| 目标 | 工作状态 | 保存 | 结构 | 验收条款 | 发布 | 运行 | 核验时间 | 原生身份 |';
const progressTableRule = '| --- | --- | --- | --- | --- | --- | --- | --- | --- |';
const progressFooter =
  '上述记录来自本次执行账本的观测；工作状态与静态、发布、运行验收分别记录。历史结果不代表当前验收，阅读或勾选计划不会产生通过证据。';

/** Update only designated generated prose. Preserve human-authored intent, tasks and decisions. */
export function renderBusinessPlan(
  source: string,
  value: BusinessProgress,
  selectedTaskIds: readonly string[] = [],
): string {
  const progress = validateBusinessProgress(value);
  const rows = progress.targets.map((target) => {
    const checkedAt = target.verification?.checkedAt;
    const native = target.identity
      ? Object.entries(target.identity)
          .map(([key, entry]) => `${key}=${entry}`)
          .join(', ')
      : '尚未取得';
    return (
      '| ' +
      [
        target.path,
        target.status,
        ...Object.values(target.layers),
        checkedAt ? new Date(checkedAt).toISOString() : '尚未核验',
        native,
      ]
        .map(markdown)
        .join(' | ') +
      ' |'
    );
  });
  const taskRows = selectedTaskIds.map((taskId) => {
    const scope = progress.scopes.find((entry) => entry.id === taskId);
    const mapped =
      scope?.targets.filter((path) => progress.targets.some((target) => target.path === path)) ??
      [];
    return `- ${markdown(taskId)}：${mapped.length ? `已关联 ${mapped.length} 个执行目标；任务验收仍按实际检查与未决项核对。` : '尚无按任务 ID 登记的执行目标映射；任务完成情况未知。'}`;
  });
  const body = [
    '<!-- locode-plan-progress -->',
    '## 执行进展',
    '',
    `当前批次：${markdown(progress.objective)}。已登记目标：${progress.targets.length}；已登记需求：${progress.requirements?.knownIds.length ?? 0}。`,
    ...taskRows,
    '',
    progressTableHeader,
    progressTableRule,
    ...rows,
    '',
    ...progress.targets
      .filter((target) => target.concern || target.blocker)
      .map(
        (target) =>
          `- ${markdown(target.path)}：${markdown(target.concern ?? target.blocker ?? '')}`,
      ),
    progressFooter,
    '<!-- /locode-plan-progress -->',
  ].join('\n');
  const region = findGeneratedPlanProgress(source);
  return region
    ? source.slice(0, region.start) + body + '\n' + source.slice(region.end)
    : source + (source.endsWith('\n') ? '\n' : '\n\n') + body + '\n';
}

/** Only a trusted host may supply the independently rendered, durable progress baseline. */
export function createBusinessPlanContentProjection(
  observedSource: string,
  renderedSource: string,
): TaskVerificationContentProjection | undefined {
  const observed = findGeneratedPlanProgress(observedSource);
  const rendered = findGeneratedPlanProgress(renderedSource);
  if (
    !observed ||
    !rendered ||
    observedSource.slice(observed.start, observed.end) !==
      renderedSource.slice(rendered.start, rendered.end)
  )
    return;
  const observedBody = observedSource.slice(0, observed.start) + observedSource.slice(observed.end);
  return {
    id: 'locode-bound-plan-generated-progress-v1',
    normalize(value) {
      if (typeof value !== 'string')
        throw new Error('A bound Markdown plan comparison requires complete text.');
      const region = findGeneratedPlanProgress(value);
      if (!region) {
        // The renderer's first append adds exactly one separator, outside the
        // marker. Recognize only that exact observed append; never trim prose.
        const appended = value + (value.endsWith('\n') ? '\n' : '\n\n');
        return appended === observedBody ? appended : value;
      }
      // Historical frozen snapshots may contain an older generated table, but an
      // arbitrary marker cannot hide human headings, tasks, or free-form prose.
      const lines = value.slice(region.start, region.end).trimEnd().split('\n');
      const table = lines.indexOf(progressTableHeader);
      const footer = lines.indexOf(progressFooter);
      const valid =
        lines[0] === '<!-- locode-plan-progress -->' &&
        lines[1] === '## 执行进展' &&
        lines[2] === '' &&
        /^当前批次：.*。已登记目标：\d+；已登记需求：\d+。$/.test(lines[3] ?? '') &&
        table >= 5 &&
        lines[table - 1] === '' &&
        lines.slice(4, table - 1).every((line) => /^- [A-Za-z][A-Za-z0-9_-]*：/.test(line)) &&
        lines[table + 1] === progressTableRule &&
        footer === lines.length - 2 &&
        lines[footer + 1] === '<!-- /locode-plan-progress -->' &&
        lines
          .slice(table + 2, footer)
          .every((line) => line === '' || /^\| .* \|$/.test(line) || /^- .+：/.test(line));
      if (!valid) throw new Error('The frozen progress region is not host-generated plan prose.');
      return value.slice(0, region.start) + value.slice(region.end);
    },
  };
}

async function assertBaseline(
  snapshot: LocodeBusinessPlanSnapshot,
  input: LocodeBusinessPlanBaseline,
) {
  if (
    snapshot.identity.planDocId !== input.planDocId ||
    snapshot.identity.generation !== input.expectedGeneration ||
    snapshot.identity.nodeRevision !== input.expectedNodeRevision ||
    snapshot.identity.contentRevision !== input.expectedContentRevision ||
    (await artifactDiffDigest(snapshot.source)) !== input.expectedDigest
  )
    throw new Error(
      'Plan changed after the read. Reload its exact identity and versions before staging.',
    );
}
function assertSelectedTasks(plan: LocodeMarkdownPlan, taskIds: readonly string[]) {
  if (
    new Set(taskIds).size !== taskIds.length ||
    taskIds.some((id) => !plan.tasks.some((task) => task.id === id))
  )
    throw new Error('Selected task IDs must be unique tasks in the current Markdown plan.');
  if (
    plan.diagnostics.some(
      (diagnostic) =>
        diagnostic.severity === 'error' &&
        (!diagnostic.taskId || taskIds.includes(diagnostic.taskId)),
    )
  )
    throw new Error(
      'Resolve selected Markdown task identity or dependency diagnostics before synchronizing progress.',
    );
}
function assertStageInput(input: LocodeBusinessProgressStageInput) {
  const allowed = [
    'planDocId',
    'expectedGeneration',
    'expectedNodeRevision',
    'expectedContentRevision',
    'expectedDigest',
    'source',
  ];
  if (
    !input ||
    typeof input !== 'object' ||
    Object.keys(input).some((key) => !allowed.includes(key))
  )
    throw new Error('Unknown plan staging field.');
  for (const key of allowed.filter((key) => key !== 'source'))
    exact(input[key as keyof LocodeBusinessPlanBaseline]);
  if (typeof input.source !== 'string') throw new Error('A complete Markdown source is required.');
}
function assertPage(offset: number, limit: number) {
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    throw new Error('Invalid plan page; limit must be between 1 and 100.');
}
function exact(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim())
    throw new Error('A canonical non-empty planning value is required.');
}
function markdown(value: string) {
  return value.replaceAll('|', '\\|').replace(/[\r\n]/g, ' ');
}
