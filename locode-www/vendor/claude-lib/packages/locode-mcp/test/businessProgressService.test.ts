import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { projectBusinessProgress, type BatchProgress } from '@local/claude-code-agent-core/browser';
import {
  LocodeBusinessProgressService,
  renderBusinessPlan,
} from '../src/businessProgressService.js';
import { parseMarkdownPlan } from '../src/planMarkdown.js';
import { markdownRequirementInventory } from '../../core/src/runtime/markdownRequirements.js';
import { artifactDiffDigest } from '../src/artifactDiff.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import {
  LOCODE_INTERNAL_TOOLS,
  LOCODE_PLAN_READ_TOOL_NAME,
  LOCODE_PLAN_STAGE_TOOL_NAME,
} from '../src/toolDefinitions.js';
import { validateLocodeToolInput } from '../src/toolInputValidation.js';
import type { LocodeArtifactInput, LocodeStageResult } from '../src/types.js';

const source =
  '# 开发计划\n\n## 目标与范围\n保留开发人员说明。\n\n## 任务\n### T01 修改查询\n- 完成结果：保存查询 API。\n- 核对：T01-A01 保留原筛选；T01-A02 新筛选正确。\n- 状态：进行中\n- 事实记录：尚未核验。\n\n### T02 修改页面\n- 完成结果：页面采用查询参数。\n- 依赖：T01\n- 核对：T02-A01 页面可查询。\n- 状态：待做\n';

function fixture() {
  const snapshot = {
    name: '开发计划',
    source,
    identity: {
      applicationId: 'app1',
      planDocId: 'plan1',
      generation: '3',
      nodeRevision: '10',
      contentRevision: '8',
    },
  };
  const staged: LocodeArtifactInput[][] = [];
  const service = new LocodeBusinessProgressService({
    applicationId: 'app1',
    listPlans: async () => [
      snapshot,
      { ...snapshot, name: '另一计划', identity: { ...snapshot.identity, planDocId: 'plan2' } },
    ],
    readPlan: async () => structuredClone(snapshot),
    stageArtifacts: async (artifacts) => {
      staged.push(structuredClone(artifacts));
      return {
        ok: true,
        stageId: 'stage1',
        validation: { ok: true, issues: [] },
      } as unknown as LocodeStageResult;
    },
  });
  const baseline = async () => ({
    planDocId: 'plan1',
    expectedGeneration: snapshot.identity.generation,
    expectedNodeRevision: snapshot.identity.nodeRevision,
    expectedContentRevision: snapshot.identity.contentRevision,
    expectedDigest: await artifactDiffDigest(snapshot.source),
  });
  return { snapshot, staged, service, baseline };
}
function ledger(): BatchProgress {
  return {
    id: 'T01',
    objective: '修改查询',
    scopes: [{ id: 'T01', objective: '修改查询', targets: ['/workspace/query.api.json'] }],
    items: [
      {
        path: '/workspace/query.api.json',
        status: 'pending',
        checks: [{ pointer: '/name', equals: 'Query' }],
      },
    ],
  };
}

test('lists multiple ordinary plans without choosing one and reads complete native source and intent', async () => {
  const f = fixture();
  const list = await f.service.read({ limit: 1 });
  assert.equal(list.total, 2);
  assert.equal(list.selectionRequired, true);
  assert.equal(list.nextOffset, 1);
  const read = await f.service.read({ planDocId: 'plan1' });
  assert.equal(read.source, source);
  assert.equal(read.digest, await artifactDiffDigest(source));
  assert.deepEqual(read.identity, f.snapshot.identity);
  assert.equal(read.freshAcceptanceVerified, false);
  assert.equal(Object.hasOwn(read, 'progress'), false);
  assert.deepEqual(
    read.plan?.tasks.map((task) => task.id),
    ['T01', 'T02'],
  );
  assert.deepEqual(read.plan?.tasks[1]?.dependencies, ['T01']);
  assert.equal(read.plan?.tasks[0]?.acceptance.length, 2);
  assert.equal(read.plan?.diagnostics.length, 0);
});

test('free Markdown remains readable and stageable without task headings or a machine block', async () => {
  const f = fixture();
  f.snapshot.source = '# A free note\nDo the next useful change.\n';
  const read = await f.service.readRecord('plan1');
  assert.equal(read.plan.tasks.length, 0);
  assert.equal(read.plan.diagnostics[0]?.code, 'plan.tasks.none');
  await f.service.stage({ ...(await f.baseline()), source: '# Updated free note\n' });
  assert.equal(f.staged[0]?.[0]?.source, '# Updated free note\n');
  assert.equal(f.snapshot.source, '# A free note\nDo the next useful change.\n');
});

test('dependency sentence punctuation is presentation and preserves the original Markdown', async () => {
  for (const value of ['T01。', 'T01.', 'T01．']) {
    const f = fixture();
    f.snapshot.source = source.replace('- 依赖：T01\n', `- 依赖：${value}\n`);
    const read = await f.service.read({ planDocId: 'plan1' });
    assert.equal(read.source, f.snapshot.source);
    assert.ok(read.plan.tasks[1]!.body.includes(`- 依赖：${value}`));
    assert.ok(read.plan.tasks[1]!.intent.includes(`- 依赖：${value}`));
    assert.deepEqual(read.plan.tasks[1]!.dependencies, ['T01']);
    assert.deepEqual(read.plan.diagnostics, []);
    await f.service.stageFromBatch(await f.baseline(), ledger(), undefined, undefined, ['T02']);
    assert.ok(f.staged[0]![0]!.source!.startsWith(f.snapshot.source));
  }
  for (const value of ['无。', 'none.', '—。']) {
    const plan = await parseMarkdownPlan(source.replace('- 依赖：T01\n', `- 依赖：${value}\n`));
    assert.deepEqual(plan.tasks[1]!.dependencies, []);
    assert.deepEqual(plan.diagnostics, []);
  }
});

test('dependency list punctuation never hides an unknown or self-referencing task', async () => {
  const suffix = '\n### T03 Integrate\n- 依赖：T01；T02。\n';
  const valid = await parseMarkdownPlan(source + suffix);
  assert.deepEqual(valid.tasks[2]!.dependencies, ['T01', 'T02']);
  assert.deepEqual(valid.diagnostics, []);
  for (const value of ['T99。', 'T02。', 'T01.unknown']) {
    const f = fixture();
    f.snapshot.source = source.replace('- 依赖：T01\n', `- 依赖：${value}\n`);
    const read = await f.service.read({ planDocId: 'plan1' });
    assert.ok(read.plan.diagnostics.some((item) => item.code === 'plan.task.dependency_invalid'));
    await assert.rejects(
      f.service.stageFromBatch(await f.baseline(), ledger(), undefined, undefined, ['T02']),
      /diagnostics/,
    );
    assert.equal(f.staged.length, 0);
    assert.equal(read.source, f.snapshot.source);
  }
});

test('staging requires the exact native baseline and never writes on a stale content digest', async () => {
  const f = fixture(),
    baseline = await f.baseline();
  f.snapshot.source += '\nHuman edit.\n';
  await assert.rejects(
    f.service.stage({ ...baseline, source: '# Replacement\n' }),
    /changed after the read/,
  );
  assert.equal(f.staged.length, 0);
  const current = await f.baseline();
  const result = await f.service.stage({
    ...current,
    source: f.snapshot.source + '\nMerged update.\n',
  });
  assert.equal(result.persisted, false);
  assert.equal(f.staged[0]?.[0]?.fileId, 'plan1');
  assert.equal(f.staged[0]?.[0]?.docType, 'plan');
  assert.equal(f.staged[0]?.[0]?.expectedContentRevision, '8');
});

test('host batch projection writes only readable progress and preserves human-authored sections', async () => {
  const f = fixture();
  await f.service.stageFromBatch(await f.baseline(), ledger(), undefined, undefined, ['T01']);
  const written = f.staged[0]![0]!.source!;
  assert.ok(written.startsWith(source));
  assert.match(written, /locode-plan-progress/);
  assert.doesNotMatch(written, /```locode-progress|"schemaVersion"|"targets"/);
  assert.match(written, /T01：已关联 1 个执行目标/);
  assert.match(written, /unverified/);
  const first = await parseMarkdownPlan(source),
    next = await parseMarkdownPlan(written);
  assert.deepEqual(
    next.tasks.map((task) => task.intentDigest),
    first.tasks.map((task) => task.intentDigest),
  );
  const projected = projectBusinessProgress(ledger(), { identity: f.snapshot.identity });
  const twice = renderBusinessPlan(written + '\nHuman suffix.\n', projected, ['T01']);
  assert.equal(twice.split('<!-- locode-plan-progress -->').length - 1, 1);
  assert.ok(twice.endsWith('\nHuman suffix.\n'));
});

test('unallocated task mapping remains unknown instead of copying a whole batch into the task', async () => {
  const f = fixture();
  await f.service.stageFromBatch(await f.baseline(), ledger(), undefined, undefined, ['T02']);
  assert.match(f.staged[0]![0]!.source!, /T02：尚无按任务 ID 登记的执行目标映射；任务完成情况未知/);
});

test('status and progress edits keep intent stable while actual acceptance changes invalidate it', async () => {
  const original = await parseMarkdownPlan(source);
  const progress = await parseMarkdownPlan(
    source.replace('进行中', '已完成').replace('尚未核验', '人工填写通过'),
  );
  assert.deepEqual(
    progress.tasks.map((task) => task.intentDigest),
    original.tasks.map((task) => task.intentDigest),
  );
  const changed = await parseMarkdownPlan(source.replace('新筛选正确', '支持组合筛选'));
  assert.notEqual(changed.tasks[0]?.intentDigest, original.tasks[0]?.intentDigest);
  assert.equal(changed.tasks[1]?.intentDigest, original.tasks[1]?.intentDigest);
});

test('manual progress logs keep context stable without hiding real task or constraint changes', async () => {
  for (const title of ['进度记录', '成果与验证记录', 'Progress log', '进度记录 ###']) {
    const before = `${source}\n## ${title}\n- T01：已保存草稿，尚未发布。\n`;
    const after = `${before}- T02：核对回写，结构检查通过，运行仍未验证。\n`;
    const original = await parseMarkdownPlan(before);
    const updated = await parseMarkdownPlan(after);
    assert.equal(updated.context, original.context, title);
    assert.deepEqual(
      updated.tasks.map((task) => task.intentDigest),
      original.tasks.map((task) => task.intentDigest),
    );
    assert.notEqual(
      (await parseMarkdownPlan(`${after}\n## 风险与约束\n保留原权限，禁止扩展范围。\n`)).context,
      original.context,
    );
    assert.notEqual(
      (await parseMarkdownPlan(`${after}\n### 新约束\n必须由用户发布。\n`)).context,
      original.context,
    );
    const changed = await parseMarkdownPlan(after.replace('新筛选正确', '支持组合筛选'));
    assert.notEqual(changed.tasks[0]?.intentDigest, original.tasks[0]?.intentDigest);
    const duplicate = await parseMarkdownPlan(`${after}\n### T01 Duplicate\n依赖：T99\n`);
    assert.ok(duplicate.diagnostics.some((item) => item.code === 'plan.task.id_duplicate'));
    assert.ok(duplicate.diagnostics.some((item) => item.code === 'plan.task.dependency_invalid'));
  }
});

test('progress log recognition respects headings, fenced examples and the next real section', async () => {
  const before = `${source}\n## 进度记录\n- 尚未核验。\n\`\`\`md\n## 风险\n只是记录中的例子。\n\`\`\`\n## 约束\n保留身份校验。\n`;
  const original = await parseMarkdownPlan(before);
  assert.equal(
    (await parseMarkdownPlan(before.replace('只是记录中的例子。', '更新记录中的例子。'))).context,
    original.context,
  );
  assert.notEqual(
    (await parseMarkdownPlan(before.replace('保留身份校验。', '增加另一条真实约束。'))).context,
    original.context,
  );
  for (const heading of [
    '### 进度记录',
    '## 进度记录与范围调整',
    '## 调整记录',
    '## 进度记录#',
    '## Progress log###',
  ]) {
    const plan = `${source}\n${heading}\n必须先审阅。\n`;
    const original = await parseMarkdownPlan(plan);
    const changed = await parseMarkdownPlan(plan.replace('必须先审阅。', '允许新的范围。'));
    assert.notEqual(
      JSON.stringify([original.context, original.tasks.map((task) => task.intentDigest)]),
      JSON.stringify([changed.context, changed.tasks.map((task) => task.intentDigest)]),
    );
  }
  const example = `\`\`\`md\n## 进度记录\n只是文档范例。\n\`\`\`\n${source}`;
  assert.notEqual(
    (await parseMarkdownPlan(example)).context,
    (await parseMarkdownPlan(example.replace('只是文档范例。', '修改范例内容。'))).context,
  );
});

test('task IDs in fenced examples are not tasks, and duplicate IDs and bad dependencies remain diagnosed', async () => {
  const nested = await parseMarkdownPlan(
    '````md\n```\n### Fake Fake task\n核对：Fake-A01 Not real\n````\n' + source,
  );
  assert.deepEqual(
    nested.tasks.map((task) => task.id),
    ['T01', 'T02'],
  );
  const plan = await parseMarkdownPlan(
    '```md\n### T00 Example only\n```\n' + source + '\n### T01 Duplicate\n依赖：T99\n',
  );
  assert.equal(
    plan.tasks.some((task) => task.id === 'T00'),
    false,
  );
  assert.ok(plan.diagnostics.some((item) => item.code === 'plan.task.id_duplicate'));
  assert.ok(plan.diagnostics.some((item) => item.code === 'plan.task.dependency_invalid'));
  const f = fixture();
  f.snapshot.source += '\n### T01 Duplicate\n';
  await assert.rejects(
    f.service.stageFromBatch(await f.baseline(), ledger(), undefined, undefined, ['T01']),
    /diagnostics/,
  );
  assert.equal(f.staged.length, 0);
});

test('stable ASCII task IDs and bullet acceptance match the core Markdown inventory without requiring digits', async () => {
  const markdown = [
    '# Plan',
    '### discover Confirm the rule',
    '- 完成结果：The rule is explicit.',
    '- 验收：discover-Afirst Confirm empty values；discover-Asecond Confirm combinations.',
    '- [ ] discover-Athird Preserve old behavior.',
    '```md',
    '- 核对：fake-A01 This is only an example.',
    '```',
    '### build Implement the rule',
    '- 依赖：discover',
    '- Completion: The API follows the rule.',
  ].join('\n');
  const parsed = await parseMarkdownPlan(markdown);
  assert.deepEqual(
    parsed.tasks.map((task) => task.id),
    ['discover', 'build'],
  );
  assert.deepEqual(parsed.tasks[0]!.acceptance, [
    { id: 'discover-Afirst', criterion: 'Confirm empty values' },
    { id: 'discover-Asecond', criterion: 'Confirm combinations.' },
    { id: 'discover-Athird', criterion: 'Preserve old behavior.' },
  ]);
  assert.deepEqual(parsed.tasks[1]!.dependencies, ['discover']);
  assert.deepEqual(markdownRequirementInventory(markdown), [
    ...parsed.tasks[0]!.acceptance,
    { id: 'build', criterion: 'The API follows the rule.' },
  ]);
  assert.equal(parsed.diagnostics.length, 0);
});

test('the bundled skill plan template shares task and acceptance identities with both Markdown readers', async () => {
  const template = await readFile(
    new URL('../../../../../skills/locode/assets/plan-template.md', import.meta.url),
    'utf8',
  );
  const parsed = await parseMarkdownPlan(template);
  assert.deepEqual(
    parsed.tasks.map((task) => task.id),
    ['T01', 'T02'],
  );
  assert.deepEqual(
    parsed.tasks.flatMap((task) => task.acceptance.map((criterion) => criterion.id)),
    ['T01-A01', 'T02-A01'],
  );
  assert.deepEqual(
    markdownRequirementInventory(template),
    parsed.tasks.flatMap((task) => task.acceptance),
  );
  assert.equal(parsed.diagnostics.length, 0);
});

test('generated progress markers inside code examples are preserved and malformed real sections reject sync', async () => {
  const f = fixture();
  const example =
    '```md\n<!-- locode-plan-progress -->\nHuman example\n<!-- /locode-plan-progress -->\n```\n';
  const written = renderBusinessPlan(
    example + source,
    projectBusinessProgress(ledger(), { identity: f.snapshot.identity }),
    ['T01'],
  );
  assert.ok(written.startsWith(example + source));
  assert.throws(
    () =>
      renderBusinessPlan(
        source + '<!-- locode-plan-progress -->\n',
        projectBusinessProgress(ledger(), { identity: f.snapshot.identity }),
      ),
    /incomplete/,
  );
});

test('plain plan schema has no evidence fields or legacy tools and requires canonical baselines', () => {
  assert.ok(LOCODE_INTERNAL_TOOLS.some((tool) => tool.name === LOCODE_PLAN_READ_TOOL_NAME));
  assert.ok(LOCODE_INTERNAL_TOOLS.some((tool) => tool.name === LOCODE_PLAN_STAGE_TOOL_NAME));
  assert.equal(
    LOCODE_INTERNAL_TOOLS.some((tool) => tool.name.startsWith('mcp__locode_progress__')),
    false,
  );
  assert.throws(() =>
    validateLocodeToolInput(LOCODE_PLAN_STAGE_TOOL_NAME, {
      planDocId: 'p',
      expectedGeneration: '0',
      expectedNodeRevision: '0',
      expectedContentRevision: '0',
      expectedDigest: 'a'.repeat(64),
      source: '',
      proof: true,
    }),
  );
  assert.throws(() => validateLocodeToolInput(LOCODE_PLAN_READ_TOOL_NAME, { kind: 'targets' }));
});

test('external plan selection does not fabricate a trusted ledger or erase authorized native results', async () => {
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://fixture.invalid',
    token: 'fixture-token',
    projectGeneration: '3',
  });
  const internals = service as unknown as {
    businessProgressService: { readBoundRecord: () => Promise<unknown> };
  };
  internals.businessProgressService.readBoundRecord = async () => ({
    snapshot: {},
    plan: { tasks: [{ status: 'passed' }] },
  });
  let executions = 0;
  const result = (await service.executeWithAcceptancePlan(
    {
      planDocId: 'plan1',
      expectedGeneration: '3',
      expectedNodeRevision: '10',
      expectedContentRevision: '8',
      expectedDigest: 'a'.repeat(64),
    },
    async (batch) => {
      assert.equal(batch, undefined);
      executions++;
      return { status: 'published', nativeReceipt: { operationId: 'original' } };
    },
  )) as Record<string, any>;
  assert.equal(executions, 1);
  assert.equal(result.status, 'published');
  assert.equal(result.nativeReceipt.operationId, 'original');
  assert.equal(result.acceptancePlan.state, 'unverified');
  assert.equal(result.acceptancePlan.bindingMatched, true);
  assert.equal(result.progressStage, undefined);
});

test('Chinese status and progress prose changes preserve task intent without creating evidence', async () => {
  for (const label of ['状态', '进度']) {
    const before = source.replace('- 状态：进行中', `- ${label}：进行中（批次2）`);
    const after = before.replace(
      `- ${label}：进行中（批次2）`,
      `- ${label}：已完成。本体草稿 v17 已独立回读，结构校验无 error。`,
    );
    const previous = await parseMarkdownPlan(before);
    const current = await parseMarkdownPlan(after);
    assert.equal(current.tasks[0]!.intentDigest, previous.tasks[0]!.intentDigest);
    assert.equal(current.tasks[0]!.status, '已完成。本体草稿 v17 已独立回读，结构校验无 error。');
    assert.deepEqual(current.tasks[0]!.acceptance, previous.tasks[0]!.acceptance);
    assert.deepEqual(current.tasks[0]!.dependencies, previous.tasks[0]!.dependencies);
    const f = fixture();
    f.snapshot.source = after;
    const read = await f.service.read({ planDocId: 'plan1' });
    assert.equal(read.source, after);
    assert.equal(read.freshAcceptanceVerified, false);
    assert.equal(Object.hasOwn(read, 'progress'), false);
  }
});
