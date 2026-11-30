import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createRuntimeAgentRouter,
  parseRuntimeCandidates,
  type RuntimeAgentStreamInput,
} from '../src/runtimeAgent.ts';
import { parseRuntimePolicy } from '../src/runtimePolicy.ts';
import {
  executeLocodeGatewayTool,
  resolveAuthorizedRuntimeTools,
  revalidateRuntimeHistory,
  prepareRuntimeAgentTools,
  streamRuntimeAgentModelWithAdapter,
} from '../src/server.ts';
import { createRuntimeDiscovery, namedPageEntrance } from '../src/runtimeDiscovery.ts';
import type { NavigationTarget } from '../src/runtimeNavigation.ts';

test('only a full request for a named page entrance can bypass model selection', () => {
  for (const request of [
    '帮我找到「申请详情」的入口。我只想看看这个页面，不用办理。',
    '请给我申请详情的入口',
    '申请详情入口在哪儿？',
    '我想查看申请详情，帮我打开这个页面的入口。',
    '申请详情页从哪里进？我只是查看。',
    '只找申请详情入口',
    'Find the page link to "申请详情".',
  ])
    assert.equal(namedPageEntrance(request)?.keyword, '申请详情', request);
  for (const request of [
    '「申请详情」的入口有哪些参数？',
    '比较「申请详情」和「登记详情」的入口',
    '查找接口「申请详情」的入口',
    '帮我找到「申请详情」的入口，主键为 123',
    '帮我找到「申请详情」的入口。然后帮我提交。',
    '帮我查申请详情有几笔',
    '查找关于页面入口的资料',
    '先打开申请详情再统计',
    '我想看申请详情，帮我找登记详情的入口',
  ])
    assert.equal(namedPageEntrance(request), undefined, request);
});

test('only a unique authorized page issues a normal parameter card before a text-only model can finish', async () => {
  const scope = { applicationId: 'app', topUnit: 'tenant' };
  const page = { ...scope, pageId: 'detail', title: '记录详情', definitionDigest: 'a'.repeat(64) };
  const scenarios = [
    'exact',
    'duplicate',
    'paged',
    'no-match',
    'revoked',
    'republished',
    'context',
  ] as const;
  for (const scenario of scenarios) {
    const userQuestion = '给我记录详情的入口';
    const input = {
      policy: parseRuntimePolicy(undefined),
      session: { ...scope, userId: 'reader' },
      profile: { id: 'default', model: 'test', systemInstructionMarkdown: '' },
      tools: [],
      prompt: scenario === 'context' ? 'Prior reference: REF-42. ' + userQuestion : userQuestion,
      hasAdditionalPromptContext: scenario === 'context',
      messages: [{ id: 'question', role: 'user', content: userQuestion, createdAt: '' }],
      signal: new AbortController().signal,
    } as unknown as RuntimeAgentStreamInput;
    const success = (data: unknown) => Response.json({ code: 0, data });
    const fetcher: typeof fetch = async (url) => {
      const { pathname, searchParams } = new URL(String(url));
      if (pathname === '/app/info/app') return success(scope);
      if (pathname === '/dde/meta/mcp-tools') return success({ tools: [{}] });
      if (pathname === '/page/meta/entries') {
        assert.equal(searchParams.get('keyword'), page.title);
        const entries = scenario === 'no-match' ? [] : [page];
        if (scenario === 'duplicate') entries.push({ ...page, pageId: 'also-detail' });
        return success({ ...scope, entries, hasMore: scenario === 'paged', nextPage: 2 });
      }
      assert.equal(
        pathname,
        '/page/meta/entries/detail',
        'Only scope and page metadata may be read',
      );
      if (scenario === 'revoked') return new Response(null, { status: 403 });
      return success({
        ...page,
        definitionDigest: scenario === 'republished' ? 'b'.repeat(64) : page.definitionDigest,
        paramsSchema: { reference: { kind: 'string', required: true } },
      });
    };
    const prepared = await prepareRuntimeAgentTools(input, {
      locodeApiBaseUrl: 'https://example.invalid',
      fetcher,
    });
    let modelRequests = 0;
    const chunks = [];
    for await (const chunk of streamRuntimeAgentModelWithAdapter(
      { ...input, tools: prepared.tools },
      {
        async *stream(request) {
          modelRequests++;
          if (scenario === 'context')
            assert.match(String(request.messages.at(-1)?.content), /REF-42/);
          yield { type: 'text_delta', text: 'metadata only' };
        },
      },
      { provider: 'test', model: 'test' },
      prepared.execute,
    ))
      chunks.push(chunk);
    const cards = chunks.flatMap((chunk) =>
      typeof chunk === 'object' &&
      chunk.type === 'tool_result' &&
      chunk.result &&
      typeof chunk.result === 'object' &&
      'navigation' in chunk.result
        ? [chunk.result.navigation as NavigationTarget]
        : [],
    );
    assert.equal(cards.length, scenario === 'exact' ? 1 : 0, scenario);
    assert.equal(modelRequests, scenario === 'exact' ? 0 : 1, scenario);
    if (scenario === 'exact') {
      const [target] = cards;
      assert.equal(target.pageId, page.pageId);
      assert.ok(target.navigationId && target.parameterRevision);
      assert.equal(target.pageAction, undefined);
      assert.deepEqual(target.parameterValues, {});
      assert.deepEqual(target.inputSchema?.required, ['reference']);
    }
  }
});

test('loading a report exposes its metric, filters and mentioned choices to the next model call', async () => {
  const scope = { applicationId: 'app', topUnit: 'tenant' };
  const page = {
    ...scope,
    pageId: 'utilization',
    title: 'Equipment utilization',
    description: 'Usage by campus and period',
    definitionDigest: 'a'.repeat(64),
  };
  const choices = Array.from({ length: 40 }, (_, i) => ({
    label: 'Campus ' + i,
    value: 'site-' + i,
    aliases: i >= 38 ? ['North'] : [],
  }));
  const fetcher: typeof fetch = async (raw) => {
    const { pathname } = new URL(String(raw));
    const ok = (data: unknown) => Response.json({ code: 0, data });
    if (pathname === '/app/info/app') return ok(scope);
    if (pathname === '/dde/meta/mcp-tools') return ok({ tools: [{}] });
    if (pathname === '/page/meta/entries') return ok({ ...scope, entries: [page], hasMore: false });
    assert.equal(pathname, '/page/meta/entries/utilization');
    return ok({
      ...page,
      paramsSchema: {
        period: { kind: 'string', description: 'Accounting year' },
        campus: {
          kind: 'string',
          required: true,
          enum: choices.map((o) => o.value),
          enumOptions: choices,
        },
      },
      assistantActions: {
        refresh: {
          label: 'Read utilization',
          effect: 'query',
          inputs: ['campus', 'period'],
          gateways: [{ gatewayFileId: 'usage', bindings: { scope: 'campus', interval: 'period' } }],
          result: { apiId: 'usage', path: ['total'], label: 'Equipment time', unit: 'hours' },
        },
      },
    });
  };
  const question = 'Open the report for North in 2024. The word Northernmost is unrelated.';
  const input = {
    policy: parseRuntimePolicy(undefined),
    supportsPageActions: true,
    session: { ...scope, userId: 'reader' },
    profile: { id: 'default', model: 'test', systemInstructionMarkdown: '' },
    prompt: question,
    tools: [],
    navigationCandidates: [],
    messages: [
      { role: 'user', content: 'Earlier campus was Campus 2' },
      { role: 'user', content: question },
    ],
    signal: new AbortController().signal,
  } as unknown as RuntimeAgentStreamInput;
  const p = await prepareRuntimeAgentTools(input, {
    locodeApiBaseUrl: 'https://example.invalid',
    fetcher,
  });
  const call = (id: string, value: object) =>
    p.execute({ tool: p.tools.find((t) => t.id === id)!, input: value, session: input.session });
  await call('search_capabilities', { source: 'page', keyword: 'utilization' });
  const result = (await call('load_capability', { source: 'page', id: 'utilization' })) as any;
  assert.equal(result.report.tool, 'navigation_page_utilization');
  assert.equal(result.report.uniquePageMatch, true);
  assert.deepEqual(result.report.modes, ['open']);
  assert.deepEqual(result.report.actions, [
    {
      id: 'refresh',
      label: 'Read utilization',
      metric: 'Equipment time',
      unit: 'hours',
      inputs: ['campus', 'period'],
    },
  ]);
  assert.deepEqual(
    result.report.fields[0].mentionedChoices.map((x: any) => x.value),
    ['site-38', 'site-39'],
  );
  assert.equal(result.report.fields[0].required, true);
  assert.equal(result.report.fields[1].description, 'Accounting year');
  assert.equal(result.navigation, undefined);
  assert.ok(!JSON.stringify(result).includes('Campus 2'));
  const dynamic = p.tools.find((t) => t.id === result.report.tool)!;
  assert.match(dynamic.description, /site-39/);
  assert.doesNotMatch(dynamic.description, /Campus 2/);
});

test('a handling page carries known values and excludes a competing API card while an explicit API retains its own route', async () => {
  const preparedValues: unknown[] = [];
  const remembered: string[] = [];
  const digest = 'a'.repeat(64);
  const layoutOptions = [
    { value: 'C', label: 'Compact layout', aliases: ['condensed'] },
    { value: 'F', label: 'Full layout' },
  ];
  const input = {
    policy: parseRuntimePolicy(undefined),
    session: { applicationId: 'app', topUnit: 'tenant', userId: 'user' },
    profile: { id: 'default', model: 'test', systemInstructionMarkdown: '' },
    prompt: 'Please continue with the same request',
    messages: [
      { id: 'earlier', role: 'user', content: 'Create a registration for 7 units', createdAt: '' },
      {
        id: 'current',
        role: 'user',
        content: 'Please continue in the condensed view',
        createdAt: '',
      },
    ],
    tools: [],
    formCandidates: [],
    navigationCandidates: [],
    signal: new AbortController().signal,
    prepareForm: async (_ref: unknown, values: unknown) => {
      preparedValues.push(values);
      return { formId: 'draft' };
    },
    rememberCapability: (tool: { id: string }) => remembered.push(tool.id),
  } as unknown as RuntimeAgentStreamInput;
  let reads = 0;
  let handlingPagePublished = true;
  const fetcher: typeof fetch = async (url) => {
    const parsed = new URL(String(url));
    assert.ok(
      !parsed.pathname.includes('/dde/run/'),
      'Discovery and preparation must not dispatch business',
    );
    if (parsed.pathname.startsWith('/app/info/'))
      return Response.json({ code: 0, data: { applicationId: 'app', topUnit: 'tenant' } });
    if (parsed.pathname === '/dde/meta/mcp-tools') {
      if (parsed.searchParams.has('keyword')) {
        reads++;
        assert.equal(parsed.searchParams.get('keyword'), 'registration');
      }
      return Response.json({
        code: 0,
        data: {
          tools: [
            {
              title: 'Create registration',
              _meta: {
                applicationId: 'app',
                optApiId: 'register',
                definitionDigest: digest,
              },
            },
          ],
        },
      });
    }
    if (parsed.pathname === '/page/meta/entries')
      return Response.json({
        code: 0,
        data: {
          applicationId: 'app',
          topUnit: 'tenant',
          hasMore: false,
          entries: parsed.searchParams.get('keyword') === 'registration' ? [
            {
              pageId: 'registry-list',
              applicationId: 'app',
              topUnit: 'tenant',
              title: 'Registration',
              description: 'View existing records only',
              definitionDigest: digest,
            },
            ...(handlingPagePublished
              ? [
                  {
                    pageId: 'registration',
                    applicationId: 'app',
                    topUnit: 'tenant',
                    title: 'Registration',
                    description: 'Create a new registration',
                    definitionDigest: digest,
                  },
                ]
              : []),
          ] : [],
        },
      });
    if (parsed.pathname === '/page/meta/entries/registry-list')
      return Response.json({ code: 0, data: { applicationId: 'app', topUnit: 'tenant',
        pageId: 'registry-list', title: 'Registration', description: 'View existing records only',
        paramsSchema: {}, definitionDigest: digest } });
    if (parsed.pathname === '/page/meta/entries/registration')
      return Response.json({
        code: 0,
        data: {
          pageId: 'registration',
          applicationId: 'app',
          topUnit: 'tenant',
          title: 'Registration',
          description: 'Create a new registration',
          definitionDigest: digest,
          paramsSchema: {
            quantity: { kind: 'number', required: true },
            layout: { kind: 'string', enum: ['C', 'F'], enumOptions: layoutOptions },
          },
        },
      });
    assert.equal(parsed.pathname, '/dde/meta/mcp-tools/register');
    return Response.json({
      code: 0,
      data: {
        title: 'Create registration',
        inputSchema: {
          type: 'object',
          properties: { quantity: { type: 'number' } },
          additionalProperties: false,
        },
        _meta: {
          applicationId: 'app',
          optApiId: 'register',
          definitionDigest: digest,
          execution: { effect: 'write' },
        },
      },
    });
  };
  const prepared = await prepareRuntimeAgentTools(input, {
    locodeApiBaseUrl: 'https://locode.invalid',
    fetcher,
  });
  const sequence = [
    ['search_capabilities', { source: 'page', keyword: 'registration' }],
    ['load_capability', { source: 'page', id: 'registration' }],
    ['navigation_page_registration', { handling: true, values: { quantity: 7, layout: 'C' } }],
    // Even if the model subsequently tries to prepare the matching API, this turn stays on the page.
    ['search_capabilities', { source: 'api', keyword: 'registration' }],
    ['load_capability', { source: 'api', id: 'register' }],
    ['form_register', { values: { quantity: 7 } }],
  ] as const;
  let step = 0;
  const chunks = [];
  for await (const chunk of streamRuntimeAgentModelWithAdapter(
    { ...input, tools: prepared.tools },
    {
      async *stream(request) {
        assert.match(JSON.stringify(request.messages), /7 units/);
        const next = sequence[step++];
        if (!next) {
          assert.match(
            JSON.stringify(request.messages.at(-1)),
            /handling page is already prepared/,
          );
          yield { type: 'text_delta', text: 'Open the registration page to review the values.' };
          return;
        }
        if (step === 2) {
          const catalog = JSON.parse(String(request.messages.at(-1)?.content));
          assert.deepEqual(
            catalog.entries.map((entry: { title: string }) => entry.title),
            ['Registration', 'Registration'],
          );
          assert.equal(
            catalog.entries.find(
              (entry: { description: string }) => entry.description === 'Create a new registration',
            ).id,
            next[1].id,
          );
        }
        const tool = request.tools?.find((entry) => entry.name === next[0]);
        assert.ok(tool, `tool available at step ${step}`);
        if (tool.name === 'navigation_page_registration') {
          assert.match(tool.description, /Compact layout/);
          assert.match(tool.description, /condensed/);
        }
        if (step === 1) assert.ok(!request.tools?.some((tool) => tool.name === 'form_register'));
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `call-${step}`,
          name: next[0],
          inputDelta: JSON.stringify(next[1]),
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
      },
    },
    { provider: 'test', model: 'test' },
    prepared.execute,
  ))
    chunks.push(chunk);
  assert.equal(step, 7, 'Must support discovery beyond the obsolete four-step model loop');
  assert.equal(reads, 1);
  assert.deepEqual(preparedValues, []);
  assert.deepEqual(remembered, ['navigation_page_registration']);
  assert.equal(input.formCandidates?.[0]?.gatewayFileId, 'register');
  const opened = chunks.find(
    (chunk) =>
      typeof chunk === 'object' &&
      chunk.type === 'tool_result' &&
      chunk.toolId === 'navigation_page_registration',
  );
  assert.ok(
    opened && typeof opened === 'object' && opened.type === 'tool_result' && opened.success,
  );
  const { navigation } = opened.result as { navigation: NavigationTarget };
  assert.deepEqual(navigation.parameterOptions, { layout: layoutOptions });
  assert.deepEqual(navigation.parameterValues, { quantity: 7, layout: 'C' });
  assert.deepEqual(navigation.params, { quantity: '7', layout: 'C' });

  // A new, explicit API request may prepare a card directly. A continuation can correct
  // the card on the same route, while ordinary entrance lookup is still available.
  const apiInput = {
    ...input,
    prompt: 'Use the API card for seven units',
    formCandidates: [],
    navigationCandidates: [],
  };
  const api = await prepareRuntimeAgentTools(apiInput, {
    locodeApiBaseUrl: 'https://locode.invalid',
    fetcher,
  });
  const invoke = (id: string, args: unknown) => {
    const tool = api.tools.find((entry) => entry.id === id);
    assert.ok(tool);
    return api.execute({ tool, input: args, session: apiInput.session });
  };
  await invoke('search_capabilities', { source: 'api', keyword: 'registration' });
  await invoke('load_capability', { source: 'api', id: 'register' });
  const premature = await invoke('form_register', { values: { quantity: 7 } });
  assert.equal((premature as { success: boolean }).success, false);
  assert.deepEqual(preparedValues, []);
  assert.equal(
    (
      (await invoke('form_register', { userRequestedApi: true, values: { quantity: 7 } })) as {
        formId: string;
      }
    ).formId,
    'draft',
  );
  await invoke('search_capabilities', { source: 'page', keyword: 'registration' });
  const metadata = await invoke('load_capability', { source: 'page', id: 'registration' }) as {
    message: string;
  };
  assert.match(metadata.message, /no card has been created/);
  assert.match(metadata.message, /call navigation_page_registration/);
  assert.ok(!('navigation' in metadata));
  const conflicting = await invoke('navigation_page_registration', { handling: true });
  assert.equal((conflicting as { success: boolean }).success, false);
  const entrance = (await invoke('navigation_page_registration', {}) as { navigation: NavigationTarget }).navigation;
  assert.equal(entrance.pageId, 'registration');
  assert.deepEqual(entrance.inputSchema?.required, ['quantity']);
  assert.deepEqual(entrance.parameterValues, {});
  assert.ok(entrance.navigationId);
  await invoke('form_register', { values: { quantity: 9 } });
  assert.deepEqual(preparedValues, [{ quantity: 7 }, { quantity: 9 }]);

  handlingPagePublished = false;
  const fallback = await prepareRuntimeAgentTools(
    { ...input, formCandidates: [], navigationCandidates: [] },
    { locodeApiBaseUrl: 'https://locode.invalid', fetcher },
  );
  const run = (id: string, args: unknown) =>
    fallback.execute({
      tool: fallback.tools.find((tool) => tool.id === id)!,
      input: args,
      session: input.session,
    });
  await run('search_capabilities', { source: 'api', keyword: 'registration' });
  await run('load_capability', { source: 'api', id: 'register' });
  await run('search_capabilities', { source: 'page', keyword: 'project-code' });
  await run('search_capabilities', { source: 'page', keyword: 'PROJECT-CODE' });
  const afterSingleMiss = await run('form_register', { values: { quantity: 7 } });
  assert.equal((afterSingleMiss as { success: boolean }).success, false);
  const pages = await run('search_capabilities', { source: 'page', keyword: 'registration' });
  assert.deepEqual(
    (pages as { entries: { description: string }[] }).entries.map((item) => item.description),
    ['View existing records only'],
  );
  const beforeReview = await run('form_register', { values: { quantity: 7 } });
  assert.equal((beforeReview as { success: boolean }).success, false);
  await run('load_capability', { source: 'page', id: 'registry-list' });
  const fallbackCard = await run('form_register', { values: { quantity: 7 } });
  assert.equal((fallbackCard as { formId: string }).formId, 'draft');

  const absent = await prepareRuntimeAgentTools(
    { ...input, formCandidates: [], navigationCandidates: [] },
    { locodeApiBaseUrl: 'https://locode.invalid', fetcher },
  );
  const call = (id: string, args: unknown) => absent.execute({
    tool: absent.tools.find((tool) => tool.id === id)!,
    input: args,
    session: input.session,
  });
  await call('search_capabilities', { source: 'api', keyword: 'registration' });
  await call('load_capability', { source: 'api', id: 'register' });
  await call('search_capabilities', { source: 'page', keyword: 'custom enrollment' });
  await call('search_capabilities', { source: 'page', keyword: 'enrollment' });
  const withoutPage = await call('form_register', { values: { quantity: 7 } });
  assert.equal((withoutPage as { formId: string }).formId, 'draft');
});

test('discovery rejects guessed IDs and foreign scopes, propagates unavailable catalogs and pagination', async () => {
  let mode = 'valid';
  const digest = 'a'.repeat(64);
  const input = { policy: parseRuntimePolicy(undefined), session: { applicationId: 'app', topUnit: 'tenant', userId: 'user' } } as RuntimeAgentStreamInput;
  const discovery = createRuntimeDiscovery(input, { baseUrl: 'https://locode.invalid', fetch: async (url) => {
    const parsed = new URL(String(url));
    if (parsed.pathname.startsWith('/app/info/')) return Response.json({ code: 0, data: { applicationId: 'app', topUnit: 'tenant' } });
    if (!parsed.searchParams.has('keyword')) return Response.json({ code: 0, data: { tools: [{}] } });
    if (mode === 'unavailable') return new Response('', { status: 503 });
    return Response.json({ code: 0, data: { nextCursor: 'later', tools: [{ title: 'Available', _meta: {
      applicationId: mode === 'foreign' ? 'other' : 'app', optApiId: 'available', definitionDigest: digest,
    } }] } });
  } });
  assert.throws(() => discovery.select({ source: 'api', id: 'guessed' }), { status: 409 });
  const result = await discovery.search({ source: 'api', keyword: 'record' });
  assert.equal(result.nextCursor, 'later');
  assert.equal(discovery.select({ source: 'api', id: 'available' }).definitionDigest, digest);
  mode = 'foreign';
  await assert.rejects(discovery.search({ source: 'api', keyword: 'record' }), { status: 503 });
  mode = 'unavailable';
  await assert.rejects(discovery.search({ source: 'api', keyword: 'record' }), { status: 503 });
});

test('cold discovery finds an authorized menu and paginates the current person’s active tasks', async () => {
  const session = { applicationId: 'app', topUnit: 'tenant', userId: 'user' };
  const input = {
    session,
    policy: parseRuntimePolicy(undefined),
    tools: [],
  } as RuntimeAgentStreamInput;
  const menu = {
    moduleType: 'O',
    isInToolbar: true,
    moduleId: 'workspace',
    pageCode: 'workspace-page',
  };
  const task = {
    userCode: session.userId,
    applicationId: 'app',
    nodeType: 'C',
    instState: 'N',
    nodeInstId: 'mine',
    flowInstId: 'instance',
    flowOptName: 'Case-579',
    nodeName: 'Review',
  };
  let showTask = true;
  let menuApplication = 'app';
  const reads: string[] = [];
  const fetcher: typeof fetch = async (url) => {
    const { pathname, searchParams } = new URL(String(url));
    reads.push(pathname);
    const data = (value: unknown) => Response.json({ code: 0, data: value });
    if (pathname === '/app/info/app') return data(session);
    if (pathname === '/dde/meta/mcp-tools') return data({ tools: [{}] });
    if (pathname === '/sys/auth/modules/app') {
      return data([
        ...Array.from({ length: 22 }, (_, i) => ({
          ...menu,
          moduleId: `menu-${i}`,
          moduleName: 'Archive',
        })),
        {
          ...menu,
          applicationId: menuApplication,
          moduleName: 'Workspace',
          moduleDesc: 'Pending reviews',
        },
        { ...menu, moduleId: 'hidden', moduleDesc: 'Pending reviews', isInToolbar: false },
      ]);
    }
    if (pathname === '/flow/task/userTasks') {
      assert.equal(searchParams.get('userCode'), session.userId);
      assert.equal(searchParams.get('applicationId'), session.applicationId);
      if (['1', '20'].includes(searchParams.get('pageNo')!))
        return data({
          objList: Array.from({ length: 50 }, (_, i) => ({
            ...task,
            nodeInstId: `other-${i}`,
            flowOptName: 'Routine',
          })),
        });
      assert.equal(searchParams.get('pageNo'), '2');
      return data({
        objList: [
          { ...task, nodeInstId: 'not-mine', userCode: 'someone-else' },
          { ...task, nodeInstId: 'other-app', applicationId: 'other' },
          { ...task, nodeInstId: 'finished', instState: 'C' },
          ...(showTask ? [task] : []),
        ],
      });
    }
    if (pathname === '/flow/manager/instance/instance/nodeList')
      return data([{ nodeInstId: 'mine', optParamsJson: { pageId: 'task-page' } }]);
    for (const pageId of ['workspace-page', 'task-page']) {
      if (pathname === `/page/info/definition/${pageId}`)
        return data({ ...session, pageId, page: { name: pageId } });
    }
    assert.fail(`Unexpected request ${pathname}`);
  };
  const prepared = await prepareRuntimeAgentTools(input, {
    locodeApiBaseUrl: 'https://locode.invalid',
    fetcher,
  });
  assert.deepEqual(reads, []);
  assert.deepEqual(
    prepared.tools.map((tool) => tool.id),
    ['search_capabilities', 'load_capability'],
  );
  const invoke = async (id: string, args: unknown) => {
    const tool = prepared.tools.find((item) => item.id === id);
    assert.ok(tool);
    return (await prepared.execute({ tool, input: args, session: input.session })) as {
      entries: { id: string }[];
      nextPage: number | null;
      tools: { id: string }[];
      message: string;
      success?: boolean;
    };
  };
  const menus = await invoke('search_capabilities', { source: 'menu', keyword: 'REVIEWS' });
  assert.deepEqual(
    menus.entries.map((item) => item.id),
    ['workspace'],
  );
  assert.equal(menus.nextPage, null);
  assert.ok(!reads.includes('/flow/task/userTasks'));
  const loadedMenu = await invoke('load_capability', { source: 'menu', id: 'workspace' });
  assert.deepEqual(
    loadedMenu.tools.map((tool) => tool.id),
    ['navigation_menu_workspace'],
  );
  menuApplication = 'other';
  await assert.rejects(invoke('navigation_menu_workspace', {}), { status: 403 });

  const lookup = { source: 'task', keyword: 'case-579' };
  const firstPage = await invoke('search_capabilities', lookup);
  assert.deepEqual(firstPage.entries, []);
  assert.equal(firstPage.nextPage, 2);
  const next = await invoke('search_capabilities', { ...lookup, pageNo: firstPage.nextPage });
  assert.deepEqual(
    next.entries.map((item) => item.id),
    ['mine'],
  );
  assert.equal(next.nextPage, null);
  assert.equal(
    (await invoke('load_capability', { source: 'task', id: 'not-mine' })).success,
    false,
  );
  const loadedTask = await invoke('load_capability', { source: 'task', id: 'mine' });
  assert.deepEqual(
    loadedTask.tools.map((tool) => tool.id),
    ['navigation_task_mine'],
  );
  const target = prepared.tools.find((tool) => tool.id === 'navigation_task_mine')?.navigation;
  assert.equal(target?.pageId, 'task-page');
  assert.deepEqual(target.params, { nodeInstId: 'mine', flowInstId: 'instance' });
  showTask = false;
  assert.deepEqual((await invoke('load_capability', { source: 'task', id: 'mine' })).tools, []);
  await assert.rejects(invoke('navigation_task_mine', {}), { status: 403 });
  const capped = await invoke('search_capabilities', { ...lookup, pageNo: 20 });
  assert.deepEqual(capped.entries, []);
  assert.equal(capped.nextPage, null);
  assert.match(capped.message, /partial/);
});

const config = { schemaVersion: 2, enabled: true, executionMode: 'read-only' };
const digest = 'a'.repeat(64);
const candidate = { optApiId: 'newly-published', definitionDigest: digest };
const policy = parseRuntimePolicy(config);

test('dynamic policy needs no IDs and rejects mixed legacy or write policies', () => {
  assert.equal(policy.schemaVersion, 2);
  assert.throws(() => parseRuntimePolicy({ ...config, allowedApiIds: [] }), /Invalid/);
  assert.throws(() => parseRuntimePolicy({ ...config, executionMode: 'write' }), /Invalid/);
  assert.deepEqual(
    parseRuntimeCandidates([candidate])?.map((t) => t.gatewayFileId),
    ['newly-published'],
  );
  for (const value of [
    [{ ...candidate, inputSchema: {} }],
    [{ ...candidate, url: 'https://invalid' }],
    [{ ...candidate, optApiId: '../other' }],
    [candidate, candidate],
    Array(11).fill(candidate),
  ]) {
    assert.equal(parseRuntimeCandidates(value), undefined);
  }
});

test('v2 session ignores obsolete toolSetId and uses request-only candidates', async () => {
  const observed: string[][] = [];
  const prompts: string[] = [];
  const app = createRuntimeAgentRouter({
    authenticate: async () => ({ userId: 'A' }),
    authorizeScope: async () => ({ applicationId: 'app', topUnit: 'tenant', policy }),
    streamModel: async function* (input) {
      observed.push(input.tools.map((t) => t.gatewayFileId));
      prompts.push(input.prompt);
      yield 'ok';
    },
  });
  const post = (body: unknown) => ({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const response = await app.request(
    '/sessions',
    post({ applicationId: 'app', toolSetId: 'obsolete' }),
  );
  assert.equal(response.status, 200);
  const session = await response.json();
  assert.equal(session.toolSetId, undefined);
  for (const candidates of [[candidate], []]) {
    const reply = await app.request(
      `/sessions/${session.sessionId}/messages/stream`,
      post({ message: 'query', candidates }),
    );
    assert.equal(reply.status, 200);
    await reply.text();
  }
  assert.deepEqual(observed, [['newly-published'], []]);
  assert.match(prompts[1]!, /configured business tools/);
  const invalid = await app.request(
    `/sessions/${session.sessionId}/messages/stream`,
    post({ message: 'query', candidates: [{ ...candidate, method: 'DELETE' }] }),
  );
  assert.equal(invalid.status, 400);
  assert.equal(observed.length, 2);
});

test('loading a read API exposes its direct query; its editable filter card is opt-in', async () => {
  const input = {
    policy,
    session: { applicationId: 'app', topUnit: 'tenant', userId: 'user' },
    tools: [],
    prepareForm: async () => assert.fail('Capability loading must not create a card'),
  } as unknown as RuntimeAgentStreamInput;
  const contract = {
    title: 'Records by date',
    inputSchema: {
      type: 'object',
      properties: { date: { type: 'string' } },
      required: ['date'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    _meta: {
      applicationId: 'app',
      optApiId: candidate.optApiId,
      definitionDigest: digest,
      httpMethod: 'GET',
      execution: { effect: 'read' },
    },
  };
  const prepared = await prepareRuntimeAgentTools(input, {
    locodeApiBaseUrl: 'https://locode.invalid/apis',
    fetcher: async (url) => {
      const { pathname } = new URL(String(url));
      if (pathname.endsWith('/app/info/app'))
        return Response.json({
          code: 0,
          data: { applicationId: 'app', topUnit: 'tenant', appSetUp: { optAgent: config } },
        });
      if (pathname.endsWith('/dde/meta/mcp-tools'))
        return Response.json({ code: 0, data: { tools: [contract] } });
      assert.ok(pathname.endsWith('/dde/meta/mcp-tools/' + candidate.optApiId));
      return Response.json({ code: 0, data: contract });
    },
  });
  const invoke = (id: string, args: unknown) => {
    const tool = prepared.tools.find((entry) => entry.id === id);
    assert.ok(tool);
    return prepared.execute({ tool, input: args, session: input.session });
  };
  const target = { source: 'api', id: candidate.optApiId };
  await invoke('search_capabilities', { source: 'api', keyword: 'date' });
  await invoke('load_capability', target);
  assert.ok(prepared.tools.some((tool) => tool.id === candidate.optApiId));
  assert.ok(!prepared.tools.some((tool) => tool.formReference));
  await invoke('load_capability', { ...target, prepareParameters: true });
  assert.ok(prepared.tools.some((tool) => tool.formReference?.optApiId === candidate.optApiId));
});

test('new capability reloads authoritative schema and rejects revoked, changed or write definitions', async () => {
  let effect = 'read';
  let currentDigest = digest;
  let revoked = false;
  let executions = 0;
  const options = {
    locodeApiBaseUrl: 'https://locode.invalid/apis',
    fetcher: async (url: RequestInfo | URL, init?: RequestInit) => {
      const path = String(url);
      if (path.includes('/dde/run/')) {
        assert.equal(new Headers(init?.headers).get('X-Locode-Assistant-Definition'), null);
        executions++;
        return Response.json({ code: 0, data: [] });
      }
      if (path.includes('/app/info/'))
        return Response.json({
          code: 0,
          data: { applicationId: 'app', topUnit: 'tenant', appSetUp: { optAgent: config } },
        });
      if (path.includes('mcp-tools?')) return Response.json({ code: 0, data: { tools: [{}] } });
      if (revoked) return Response.json({ code: 403 });
      return Response.json({
        code: 0,
        data: {
          title: 'Current authorized title',
          description: 'Current description',
          inputSchema: { type: 'object', properties: {} },
          annotations: { readOnlyHint: effect === 'read' },
          _meta: {
            optApiId: candidate.optApiId,
            applicationId: 'app',
            definitionDigest: currentDigest,
            httpMethod: 'GET',
            execution: { effect },
          },
        },
      });
    },
  };
  const input = {
    policy,
    session: { applicationId: 'app', topUnit: 'tenant' },
    tools: parseRuntimeCandidates([candidate]),
  } as RuntimeAgentStreamInput;
  const tools = await resolveAuthorizedRuntimeTools(input, options);
  const history = {
    ...input,
    messages: [
      {
        id: 'old',
        role: 'assistant' as const,
        content: 'previous private result',
        createdAt: '',
        capabilityReferences: { apis: [candidate], navigation: [] },
      },
      { id: 'new', role: 'user' as const, content: 'follow up', createdAt: '' },
    ],
  };
  await revalidateRuntimeHistory(history, options);
  assert.equal(tools[0]?.label, 'Current authorized title');
  const execution = {
    scope: { applicationId: 'app', topUnit: 'tenant' },
    policyDigest: policy.digest,
    tool: tools[0]!,
    input: {},
  };
  await executeLocodeGatewayTool(execution, options);
  assert.equal(executions, 1);
  currentDigest = 'b'.repeat(64);
  await assert.rejects(revalidateRuntimeHistory(history, options), { status: 409 });
  await assert.rejects(resolveAuthorizedRuntimeTools(input, options), /definition changed/);
  await assert.rejects(executeLocodeGatewayTool(execution, options), /definition changed/);
  currentDigest = digest;
  effect = 'write';
  assert.deepEqual(await resolveAuthorizedRuntimeTools(input, options), []);
  await assert.rejects(executeLocodeGatewayTool(execution, options), { status: 403 });
  effect = 'read';
  revoked = true;
  await assert.rejects(revalidateRuntimeHistory(history, options), { status: 409 });
  assert.deepEqual(await resolveAuthorizedRuntimeTools(input, options), []);
  await assert.rejects(executeLocodeGatewayTool(execution, options), /denied/);
  assert.equal(executions, 1);
});
