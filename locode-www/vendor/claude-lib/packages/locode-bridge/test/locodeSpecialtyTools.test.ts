import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  LocodeSpecialtySession,
  requestsSpecialty,
  type SpecialtyPreview,
} from '../src/locodeSpecialtyTools.js';

const signal = new AbortController().signal;
const catalogOffer = '是否检索领域中心的知识作为参考？';
const entryId = 'approval.experience';
const ref = entryId + '@1.0.0';
const hash = 'b'.repeat(64);
const entry = { entryId, title: '独立的业务判断' };
const source = {
  artifactRef: '需求/受理.md',
  permission: '仅公开脱敏结论',
  content: '第七条：在受理时核对原件。',
};
const item = {
  itemId: 'i1',
  artifactRef: source.artifactRef,
  anchor: '第七条',
  permission: source.permission,
  excerpt: source.content,
  proposal: 'reuse',
  rationale: '核对同一规则',
  targetRef: ref,
  baseHash: hash,
  entry,
  sources: [{ title: '公开卡' }],
};
const page = {
  items: [{ entry, ref, contentHash: hash }],
  total: 1,
  confirmedSeq: 2,
  watermark: 2,
};
function fixture() {
  const events: SpecialtyPreview[] = [];
  const calls: unknown[] = [];
  const responses: unknown[] = [];
  const host = new LocodeSpecialtySession(
    'app',
    async (action, body) => {
      calls.push({ action, body });
      return responses.shift() ?? (action === 'search' ? page : { ref, contentHash: hash, entry });
    },
    async (e) => events.push(e),
  );
  const search = (query = '受理') => host.run('search', { query }, 's', signal);
  const read = () => host.run('read', { entryId }, 's', signal);
  const preview = (i = item) => host.run('submission_preview', { items: [i] }, 's', signal);
  return { host, events, calls, responses, search, read, preview };
}

test('plain design requests, examples, silence, and declined offers do not authorize catalog traffic', async () => {
  const { host, calls, search } = fixture();
  for (const [text, offer] of [
    ['生成本体模型', ''],
    ['好', '之前已读条目'],
    ['不用检索领域中心', ''],
    ['如何检索领域知识？', ''],
    ['Explain how to search the domain knowledge center.', ''],
    ['请把“检索领域知识”翻译成英文。', ''],
    ['Please translate "search the domain knowledge center" into Chinese.', ''],
    ['继续', catalogOffer],
    ['可以', '之前已检索领域知识。继续生成本体吗？'],
    ['好', '如何检索领域中心？'],
    ['我不希望你查领域知识', ''],
    ['整理项目领域知识，但这次不需要做比对。', ''],
  ]) {
    host.begin('s', text, offer);
    await assert.rejects(search(), /requires a request|declined public catalog/);
  }
  assert.equal(calls.length, 0);
  for (const [text, offer] of [
    ['请检索领域中心已有知识', ''],
    ['从领域中心查找有关审批期限的知识', ''],
    ['可以', catalogOffer],
    ['好的，先查一下。', catalogOffer],
    ['请在“领域中心”查询受理期限', ''],
    ['可以，帮我查一下。', '需要我帮你检索领域中心的知识吗？'],
    ['能否帮我检索领域中心的知识，再把结果列出来？', ''],
    ['Search the domain knowledge center for examples.', ''],
    ['请根据以下材料生成项目领域知识，并与领域中心的现有条目比对。', ''],
    ['请根据以下材料生成项目领域知识。', ''],
    ['Generate project domain knowledge from these files.', ''],
    ['Compare this proposal with the existing entries in the domain knowledge center.', ''],
  ])
    assert.equal(requestsSpecialty(text, offer), true, text);
});

test('in plan mode the registry exposes only public reads', async () => {
  const { createLocodeRuntimeToolRegistry } = await import('../src/runtimeHost.js');
  const { host } = fixture();
  const tools = createLocodeRuntimeToolRegistry({
    chatMode: 'design',
    specialty: host,
  }).createTools({ planMode: { enabled: true } } as never);
  assert.deepEqual(
    tools
      .filter((tool) => tool.name.startsWith('mcp__locode_domain_knowledge__'))
      .map((tool) => tool.name)
      .sort(),
    ['mcp__locode_domain_knowledge__read', 'mcp__locode_domain_knowledge__search'],
  );
});

test('a confirmed withdrawal also discards an outstanding catalog response', async () => {
  const { host, responses, search, calls } = fixture();
  let release!: (value: typeof page) => void;
  responses.push(
    new Promise<typeof page>((resolve) => {
      release = resolve;
    }),
  );
  host.begin('s', '请检索领域中心', '');
  const pending = search();
  host.supplement('s', '不要再检索');
  release(page);
  await assert.rejects(pending, /no longer active/);
  await assert.rejects(search(), /requires a request/);
  assert.equal(calls.length, 1);
});

test('public search and read are limited to the requested session and user turn', async () => {
  const { host, calls } = fixture();
  host.begin('s', '好', catalogOffer);
  await host.run('search', { query: '受理' }, 's', signal);
  await host.run('read', { entryId }, 's', signal);
  await assert.rejects(host.run('read', { entryId }, 'other', signal), /current agent session/);
  host.finish();
  await assert.rejects(host.run('read', { entryId }, 's', signal), /current agent session/);
  assert.deepEqual(calls, [
    { action: 'search', body: { query: '受理' } },
    { action: 'read', body: { entryId } },
  ]);
});

test('a later edit can use an established catalog comparison with no repeat lookup', async () => {
  const { host, events, calls, search, read, preview } = fixture();
  host.begin('s', '根据需求文档和上传的补充说明整理项目领域知识', '');
  await search();
  await read();
  await assert.rejects(preview({ ...item, baseHash: 'invalid' }), /exact targetRef/);
  await assert.rejects(preview({ ...item, targetRef: 'incomplete' }), /exact targetRef/);
  await preview();
  host.begin('s', '不用再查领域中心。按刚才核对的结果修正来源说明。', '');
  await assert.rejects(search(), /requires a request/);
  await assert.rejects(read(), /requires a request/);
  await preview({ ...item, artifactRef: '补充材料.pdf' });
  assert.equal(events.length, 2);
  assert.deepEqual(events[0], { applicationId: 'app', items: [item] });
  assert.equal(events[1]?.items[0]?.artifactRef, '补充材料.pdf');
  assert.deepEqual(calls, [
    { action: 'search', body: { query: '受理' } },
    { action: 'read', body: { entryId } },
  ]);
  // A model-supplied destination cannot redirect the current project's draft update.
  await host.run(
    'submission_preview',
    { applicationId: 'different-app', items: [item] },
    's',
    signal,
  );
  assert.equal(events.at(-1)?.applicationId, 'app');
});

test('public lookups check index freshness and source baselines independently of any draft', async () => {
  const { host, search, read, responses } = fixture();
  host.begin('s', '请检索领域中心', '');
  responses.push({ ...page, watermark: 1 });
  await assert.rejects(search(), /current public catalog/);
  responses.push({ ...page, items: [] });
  await assert.rejects(search(), /current public catalog/);
  responses.push({ ...page, items: [{ entry: {} }] });
  await assert.rejects(search(), /Missing public entry ID/);
  responses.push({ entry, ref, contentHash: 'invalid' });
  await assert.rejects(read(), /Invalid current public knowledge reference/);
  responses.push({ ...page, items: [], total: 0 });
  assert.deepEqual(await search(), { ...page, items: [], total: 0 });
});

test('ShenBi forwards citation filters and keeps source-specific conclusions from search and read', async () => {
  const { host, responses, calls } = fixture();
  host.begin('s', '请检索领域中心', '');
  const filters = {
    sourceRef: 'guide@1.0.0#notice',
    sourceMatchMode: 'discovery',
    sourceRole: 'transition',
    sourceSubject: '存量项目',
    date: '2026-01-01',
  };
  const citation = {
    ref: 'guide@1.0.0',
    anchor: 'notice',
    supports: ['/summary'],
    claim: '存量项目按已公布的期限过渡。',
    role: 'transition',
    subjects: ['存量项目'],
    validity: { mode: 'period', from: '2026-01-01' },
  };
  const matched = {
    ...page,
    items: [
      {
        ...page.items[0],
        sourceMatch: 'related',
        matchedSourceRefs: [
          {
            ...citation,
            match: 'related',
            reasons: ['source-period-mismatch'],
            entryValidity: { mode: 'reference' },
          },
        ],
      },
    ],
  };
  const published = {
    ref,
    contentHash: hash,
    entry: { ...entry, sourceRefs: [citation] },
    sources: [{ documentNumberStatus: 'unnumbered' }],
  };
  responses.push(matched, published);
  assert.deepEqual(await host.run('search', filters, 's', signal), matched);
  assert.deepEqual(await host.run('read', { entryId }, 's', signal), published);
  assert.deepEqual(calls[0], { action: 'search', body: filters });
  await assert.rejects(
    host.run('search', { sourceMatchMode: 'strict' }, 's', signal),
    /topic or search filter/,
  );
});

test('explicit removals can be combined with upserts and apply only to the active project draft', async () => {
  const { host, events, calls } = fixture();
  const save = (patch: object) => host.run('submission_preview', patch, 's', signal);
  const remove = { items: [], removeItemIds: ['i2'] };
  host.begin('s', '移除草稿条目', '');
  await save(remove);
  assert.equal(calls.length, 0);
  await save({ ...remove, items: [item] });
  await assert.rejects(save({ items: [item], removeItemIds: [item.itemId] }), /unique/);
  await assert.rejects(save({ items: [], removeItemIds: ['i2', 'i2'] }), /unique/);
  await assert.rejects(save({ items: [], removeItemIds: [' '] }), /nonblank/);
  await assert.rejects(save({ ...remove, noKnowledgeReason: '一个结论' }), /noKnowledgeReason/);
  assert.deepEqual(events, [
    { applicationId: 'app', ...remove },
    { applicationId: 'app', ...remove, items: [item] },
  ]);
  host.finish();
  await assert.rejects(save(remove), /current agent session/);
});

test('only an explicit no-knowledge finding writes an empty preview, with a checkable reason', async () => {
  const { host, events } = fixture();
  host.begin('s', '请整理', '');
  const save = (body: object) => host.run('submission_preview', body, 's', signal);
  await assert.rejects(save({ items: [] }), /specific noKnowledgeReason/);
  await assert.rejects(
    save({ items: [item], noKnowledgeReason: '矛盾' }),
    /specific noKnowledgeReason/,
  );
  await save({ items: [], noKnowledgeReason: '只有测试占位，没有业务条件。' });
  assert.deepEqual(events, [
    { applicationId: 'app', items: [], noKnowledgeReason: '只有测试占位，没有业务条件。' },
  ]);
});

for (const engine of ['Max', 'Mini'] as const) {
  test(engine + ' loads the curation Skill and updates a project draft', async () => {
    const { ClaudeCodeRuntime } = await import('../../core/src/runtime/ClaudeCodeRuntime.js');
    const { createMemoryStorageAdapter } = await import('../../core/src/adapters/memoryStorage.js');
    const { createPiAgentRuntime } = await import('../../../../../packages/agent-pi/src/index.ts');
    const { createLocodeRuntimeToolRegistry } = await import('../src/runtimeHost.js');
    const {
      ClaudeWebDatabase,
      createBrowserSkillProvider,
      createIndexedDbAttachmentServiceFactory,
      runtimeAttachmentFromFile,
    } = await import('@local/claude-code-agent-web');
    const {
      ScriptedBrowserModel,
      browserStreamEvents,
      collectBrowserEvents,
      createMemoryWorkspaceAdapter,
      browserAutoPermission,
    } = await import('../../../test/browserHarness.js');
    const { host, events, calls } = fixture();
    const skillName = 'locode-domain-knowledge-curation';
    const skillText = await readFile(
      new URL('../../../../../skills/locode-domain-knowledge-curation/SKILL.md', import.meta.url),
      'utf8',
    );
    const standardUri = `skill://${skillName}/references/authoring.md`;
    const resourceReader = engine === 'Max' ? 'ReadMcpResource' : 'ReadSkillResource';
    const readStandard = async (uri: string) => {
      assert.equal(uri, standardUri);
      return readFile(
        new URL(
          '../../../../../skills/locode-domain-knowledge-curation/references/authoring.md',
          import.meta.url,
        ),
        'utf8',
      );
    };
    const uploadedFact = '补充条款：收存原件时须记录接收日期。';
    const upload = await runtimeAttachmentFromFile(
      new File(['合成测试说明。'.repeat(70) + '\n' + uploadedFact], '补充条款.txt', {
        type: 'text/plain',
      }),
    );
    const prefix = 'mcp__locode_domain_knowledge__';
    const candidate = {
      ...item,
      artifactRef: upload.name,
      anchor: '第 2 行',
      excerpt: uploadedFact,
      entry: {
        ...entry,
        schemaVersion: '1',
        version: '1.0.0',
        kind: 'term',
        summary: '受理时核验材料',
        bodyMarkdown: '受理时核验材料。',
        aliases: [],
        tags: { industry: [], business: [] },
        applicability: { conditions: [], exceptions: [], validity: { mode: 'reference' } },
        details: {},
        generationTargets: ['requirement'],
        generationGuidance: {},
        sourceRefs: [
          {
            ref: 'project.case@1.0.0',
            anchor: 's1',
            supports: ['/summary'],
            claim: '受理时核验材料。',
            role: 'primary',
            subjects: ['申请材料'],
            validity: { mode: 'reference' },
          },
        ],
        relations: [],
        openQuestions: [],
      },
      sources: [
        {
          schemaVersion: '1',
          sourceKind: 'project-experience',
          sourceId: 'project.case',
          version: '1.0.0',
          title: '公开卡',
          anchors: [{ id: 's1', locator: '第七条' }],
        },
      ],
    };
    const planned = [
      { name: 'Skill', input: { name: skillName } },
      { name: resourceReader, input: { uri: standardUri } },
      { name: 'Read', input: { file_path: '/workspace/' + source.artifactRef } },
      { name: 'ReadAttachment', input: { offset: 2, limit: 1 } },
      { name: prefix + 'search', input: { query: '受理' } },
      { name: prefix + 'read', input: { entryId } },
      {
        name: prefix + 'submission_preview',
        input: { items: [candidate] },
      },
    ];
    const schemas: string[][] = [];
    let step = 0;
    const model = new ScriptedBrowserModel((req) => {
      const firstPrompt = req.messages.find((message) =>
        message.content.includes('<attachment id='),
      );
      const attachmentId = firstPrompt?.content.match(/<attachment id="([^"]+)"/)?.[1];
      assert.ok(
        attachmentId,
        'The shared attachment service gives the model an attachment handle.',
      );
      if (schemas.length === 0) {
        assert.ok(
          req.system.includes(skillName),
          'The ordinary Skill catalog advertises curation.',
        );
        assert.ok(!req.messages.some((message) => message.content.includes(standardUri)));
        assert.ok(
          !firstPrompt?.content.includes(uploadedFact),
          'The uploaded clause is outside its inline preview.',
        );
      }
      const available = req.tools?.map((tool) => tool.name) ?? [];
      schemas.push(available);
      const action = planned[step];
      if (!action || schemas.length > 14)
        return browserStreamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: '请在项目领域知识页签核对结果。' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      if (action.name === prefix + 'submission_preview') {
        assert.ok(req.messages.some((message) => message.content.includes(standardUri)));
        for (const [name, evidence] of [
          [resourceReader, '## 选择成条边界'],
          ['Read', source.content],
          ['ReadAttachment', uploadedFact],
        ]) {
          assert.ok(
            req.messages.some(
              (message) =>
                message.role === 'tool' &&
                message.name === name &&
                message.content.includes(evidence),
            ),
            `Missing ${name} evidence before saving the draft.`,
          );
        }
      }
      const tool = available.includes(action.name)
        ? (step++,
          action.name === 'ReadAttachment'
            ? { ...action, input: { ...action.input, id: attachmentId } }
            : action)
        : {
            name: 'ToolSearch',
            input: { names: [action.name] },
          };
      return browserStreamEvents([
        { type: 'message_start', messageId: 't' + schemas.length },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'u' + schemas.length,
          name: tool.name,
          inputDelta: JSON.stringify(tool.input),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    });
    const workspace = createMemoryWorkspaceAdapter({
      ['/workspace/' + source.artifactRef]: source.content,
      [`/workspace/.claude/skills/${skillName}/SKILL.md`]: skillText,
    });
    const db = new ClaudeWebDatabase(`curation-${engine}-${crypto.randomUUID()}`);
    const options = {
      toolRegistry: createLocodeRuntimeToolRegistry({ specialty: host }),
      attachments: { enabled: true },
      services: {
        createAttachmentService: createIndexedDbAttachmentServiceFactory({
          db,
          maxModelCharsPerAttachment: 24,
        }),
      },
      adapters: {
        model,
        workspace,
        skills: createBrowserSkillProvider(),
        ...(engine === 'Max'
          ? { mcp: { listResources: async () => [], readResource: readStandard } }
          : {}),
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
    };
    const runtime =
      engine === 'Max'
        ? new ClaudeCodeRuntime(options)
        : await createPiAgentRuntime({
            ...options,
            skillResources: {
              listResources: async () => [],
              readResource: async (uri) => ({ uri, resource: await readStandard(uri) }),
            },
          });
    try {
      const session = await runtime.createSession({ cwd: workspace.cwd() });
      const text = '请依据 @需求/受理.md 和上传的补充条款整理项目领域知识。';
      host.begin(session.id, text, '');
      const trace = await collectBrowserEvents(
        session.send({
          text,
          attachments: [upload],
        }),
      );
      assert.ok(
        trace.some(
          (event) => event.type === 'skill_result' && event.skill === skillName && !event.isError,
        ),
      );
      assert.ok(schemas.some((group) => group.includes('Read')));
      assert.deepEqual(
        events.at(-1)?.items[0],
        candidate,
        JSON.stringify(trace.filter((x) => x.type === 'tool_result')),
      );
      assert.deepEqual(calls, [
        { action: 'search', body: { query: '受理' } },
        { action: 'read', body: { entryId } },
      ]);
    } finally {
      await runtime.dispose();
      await db.delete();
    }
  });
}
