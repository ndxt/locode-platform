import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import type {
  AgentStreamEvent,
  RuntimeTool,
  ToolExecutionContext,
  ToolExecutionResult,
} from '../packages/core/src/browser.js';
import { createToolSearchTool } from '../packages/core/src/tools/toolSearch.js';
import { LocodeArtifactService } from '../packages/locode-mcp/src/artifactService.js';
import { readCanonicalApiMetadata } from '../packages/locode-mcp/src/apiDocumentation.js';
import { gatewayDocumentToDraftFields } from '../packages/locode-mcp/src/gatewayDraft.js';
import { parseLocodeApiWriterWorkOrder } from '../packages/locode-mcp/src/apiWriterWorkOrder.js';
import {
  readLocodeApiWriterContext,
  apiWriterMetadataFingerprint,
} from '../packages/locode-mcp/src/apiWriterContext.js';
import {
  LOCODE_API_WRITER_AGENT,
  LOCODE_API_WRITER_TOOLS,
  createLocodeApiWriterAgentProvider,
} from '../packages/locode-bridge/src/locodeApiWriterAgent.js';
import {
  createLocodeApiRuntimeToolFactory,
  LOCODE_API_DELEGATE_TOOL_NAME,
  LOCODE_API_CONTEXT_TOOL_NAME,
  LOCODE_API_READ_TARGET_TOOL_NAME,
  LOCODE_API_SUBMIT_TOOL_NAME,
  LOCODE_API_VALIDATE_TOOL_NAME,
  LOCODE_API_DIFF_TOOL_NAME,
  type LocodeApiRuntimeToolFactoryOptions,
} from '../packages/locode-bridge/src/locodeApiRuntimeTools.js';
import {
  createApiWriterPilotWorkOrder,
  createApiWriterPilotBackend,
  createApiWriterPilotWorkspace,
} from './fixtures/locode-api-writer-pilot.js';

const { readSkillFile } = createRequire(import.meta.url)(
  '../../../packages/locode-skills/dist/index.mjs',
) as typeof import('../../../packages/locode-skills/dist/index');

describe('Locode API typed profile', () => {
  it.each(['delegate', 'submit'] as const)(
    'cancels a pending native-context %s read without late delegation or a local write',
    async (operation) => {
      const pilot = setup();
      const abort = new AbortController();
      pilot.workspace.services.abortSignal = abort.signal;
      const native = await readLocodeApiWriterContext(
        pilot.backend.client,
        pilot.order.applicationId,
        pilot.order,
      );
      let entered!: () => void;
      const reading = new Promise<void>((resolve) => {
        entered = resolve;
      });
      let release!: (value: typeof native) => void;
      const pending = new Promise<typeof native>((resolve) => {
        release = resolve;
      });
      const wait = () => {
        entered();
        return pending;
      };
      const spawn = vi.fn(async function* () {
        yield start();
        await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME);
        pilot.readContext.mockImplementationOnce(wait);
        await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api: submitted(pilot.order) });
        yield terminal();
        return 'should not complete';
      });
      if (operation === 'delegate') pilot.readContext.mockImplementationOnce(wait);
      const result = pilot.delegate(spawn);
      const rejected = expect(result).rejects.toMatchObject({ name: 'AbortError' });
      await reading;
      abort.abort();
      release(native);
      await rejected;
      expect(pilot.readContext.mock.lastCall?.[1]).toBe(abort.signal);
      expect(spawn).toHaveBeenCalledTimes(operation === 'delegate' ? 0 : 1);
      expect(pilot.workspace.writes).toHaveLength(0);
      pilot.workspace.services.abortSignal = new AbortController().signal;
      expect((await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME)).errorCode).toBe(
        'LOCODE_API_WORK_ORDER_MISMATCH',
      );
    },
  );

  it('delivers a create-only authoring skeleton from the bound contract without inventing business nodes or output', async () => {
    const pilot = setup();
    const result = await pilot.delegate(pilot.successChild);
    expect(result.isError).not.toBe(true);
    const context = JSON.parse(pilot.deliveries[0]!);
    expect(context.authoringSkeleton).toMatchObject({
      authoringOnly: true,
      nativeSaved: false,
      businessLogic: 'pending',
      api: {
        id: pilot.order.target.fileId,
        name: pilot.order.target.name,
        type: 'api-gateway',
        meta: {
          moduleId: pilot.order.moduleId,
          taskType: 'P',
          routeUrl: pilot.order.request.path,
          requestBodyType: 'obj',
        },
        extProps: {
          params: pilot.order.contract.parameters,
          requestBody: pilot.order.contract.requestBody,
          responses: pilot.order.contract.responses,
          'x-agent': { execution: { effect: 'read' } },
        },
        edges: [],
      },
    });
    expect(context.authoringSkeleton.api.nodes.map((node: { kind: string }) => node.kind)).toEqual([
      'start',
      'end',
    ]);
    expect(context.authoringSkeleton.api.nodes[1].config).toEqual({});
    expect(context.authoringSkeletonDigest).toMatch(/^[a-f0-9]{64}$/);
    const edit = setup('edit');
    await edit.delegate(edit.successChild);
    expect(JSON.parse(edit.deliveries[0]!)).not.toHaveProperty('authoringSkeleton');
  });

  it('discovers the API pilot only for an explicit delegation phrase instead of ordinary API work', async () => {
    const tools = createLocodeApiRuntimeToolFactory().createTools();
    const active = new Set<string>();
    const search = createToolSearchTool({
      tools: () => tools,
      isActive: (tool) => active.has(tool.name),
      activate: (names) => names.forEach((name) => active.add(name)),
    });
    await execute(search, { query: '\u63a5\u53e3' }, {} as ToolExecutionContext);
    expect(active.size).toBe(0);
    await execute(
      search,
      { query: '\u4f7f\u7528\u63a5\u53e3\u5b50\u4ee3\u7406' },
      {} as ToolExecutionContext,
    );
    expect([...active]).toEqual([LOCODE_API_DELEGATE_TOOL_NAME]);
  });

  it('delivers a canonical graph whose nonempty query descriptors remain readable in native API metadata', async () => {
    const pilot = setup('create', true, undefined, true);
    pilot.order.contract.parameters.push({
      paramName: 'currency',
      paramIn: 'query',
      type: 'string',
      description: 'Confirmed quote currency.',
      required: false,
      enum: ['CNY'],
    });
    const api = submitted(pilot.order);
    const document = {
      ...api,
      meta: { ...api.meta, requestBodyType: 'obj' },
      nodes: [
        api.nodes[0],
        {
          id: 'calculate',
          kind: 'script',
          label: 'Calculation contract fixture',
          position: { x: 240, y: 0 },
          config: { scriptType: 'js', scriptText: 'function runOpt(bizModel) { return {}; }' },
        },
        {
          ...api.nodes[1],
          config: { resultType: 'data', returnData: { __type__: 'variable', value: 'calculate' } },
        },
      ],
      edges: [
        {
          id: 'to_calculate',
          source: 'start',
          sourceHandle: 'request',
          target: 'calculate',
          targetHandle: 'input',
        },
        {
          id: 'to_end',
          source: 'calculate',
          sourceHandle: 'output',
          target: 'end',
          targetHandle: 'result',
        },
      ],
    };
    const result = await pilot.delegate(async function* () {
      yield start();
      await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME);
      expect((await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api: document })).isError).not.toBe(
        true,
      );
      expect((await pilot.call(LOCODE_API_VALIDATE_TOOL_NAME)).data).toMatchObject({ ok: true });
      await pilot.call(LOCODE_API_DIFF_TOOL_NAME);
      yield terminal();
      return 'done';
    });
    expect(result.isError).not.toBe(true);
    expect(pilot.canonicalChecks[0]!.ok).toBe(true);
    expect(JSON.parse(pilot.workspace.current().content)).toEqual(document);
    const fields = gatewayDocumentToDraftFields({ ...document, type: 'api-gateway' });
    const nativeMetadata = readCanonicalApiMetadata({
      ...fields,
      optApiId: pilot.order.target.fileId,
      extProps: JSON.stringify(fields.extProps),
    });
    expect(nativeMetadata.params).toEqual(pilot.order.contract.parameters);
    expect(nativeMetadata.params).toHaveLength(1);
    expect(nativeMetadata.requestBody).toEqual(pilot.order.contract.requestBody);
    expect(nativeMetadata.responses).toEqual(pilot.order.contract.responses);
    expect(document.extProps).not.toHaveProperty('parameters');
  });

  it('accepts persisted kind/config and rejects React Flow/backend aliases before a local write', async () => {
    for (const alias of ['data', 'nodeType', 'componentType'] as const) {
      const pilot = setup();
      const api = submitted(pilot.order);
      const invalid = {
        ...api,
        nodes: api.nodes.map(({ kind, config, ...rest }) => ({
          ...rest,
          ...(alias === 'data' ? { data: { kind, config } } : { [alias]: kind, config }),
        })),
      };
      await pilot.delegate(async function* () {
        yield start();
        await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME);
        expect((await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api: invalid })).isError).toBe(
          true,
        );
        expect(pilot.workspace.writes).toHaveLength(0);
        expect((await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api })).isError).not.toBe(true);
        await pilot.call(LOCODE_API_VALIDATE_TOOL_NAME);
        await pilot.call(LOCODE_API_DIFF_TOOL_NAME);
        yield terminal();
        return 'done';
      });
      expect(pilot.workspace.writes).toHaveLength(1);
      expect(JSON.parse(pilot.workspace.current().content).nodes).toEqual(api.nodes);
    }
  });

  it('registers a managed role with the exact child allowlist and existing bounded coordinator policy', async () => {
    const provider = createLocodeApiWriterAgentProvider({
      listAgents: async () => [
        {
          name: LOCODE_API_WRITER_AGENT,
          description: 'Fixture with unsafe tools',
          prompt: 'unsafe',
          tools: ['Agent', 'Write'],
        },
        { name: 'existing', description: 'Existing fixture agent', prompt: 'ok' },
      ],
    });
    const agents = await provider.listAgents({ cwd: '/workspace', workspace: {} as never });
    expect(agents.map((agent) => agent.name)).toEqual([LOCODE_API_WRITER_AGENT, 'existing']);
    expect(agents[0]).toMatchObject({
      source: 'managed',
      tools: [...LOCODE_API_WRITER_TOOLS],
      maxTurns: 16,
      maxRunMs: 600000,
    });
    expect(agents[0]!.tools).not.toEqual(expect.arrayContaining(['Agent', 'Write', 'Edit']));
  });

  it('rejects incomplete identities, mismatched create/edit versions, alias paths, duplicate dependencies and unselected entry contracts', () => {
    const order = createApiWriterPilotWorkOrder();
    expect(parseLocodeApiWriterWorkOrder(order)).toEqual(order);
    expect(order).not.toHaveProperty('requirementIds');
    for (const invalid of [
      { ...order, requirementIds: ['REQ-1'] },
      { ...order, generation: 7 },
      { ...order, moduleId: '' },
      { ...order, target: { ...order.target, path: '/workspace/../sibling.api.json' } },
      { ...order, target: { ...order.target, path: '/workspace/another.api.json' } },
      { ...order, target: { ...order.target, mode: 'edit' } },
      { ...order, nodeKinds: ['script', 'end'] },
      {
        ...order,
        artifactDependencies: [
          {
            fileId: order.target.fileId,
            fileType: 'api',
            nodeRevision: '1',
            contentRevision: '1',
            pointers: ['/extProps'],
            purpose: 'self',
          },
        ],
      },
    ])
      expect(() => parseLocodeApiWriterWorkOrder(invalid)).toThrow();
  });

  it('uses fresh native scope reads and rejects wrong app, generation, missing modules and create aliases/orphan drafts without writing', async () => {
    const order = createApiWriterPilotWorkOrder();
    const backend = createApiWriterPilotBackend(order);
    const service = new LocodeArtifactService({
      applicationId: order.applicationId,
      client: backend.client,
    });
    expect(await service.readApiWriterContext(order)).toMatchObject({
      applicationId: order.applicationId,
      generation: '7',
      module: { moduleId: order.moduleId },
    });
    await expect(
      service.readApiWriterContext({ ...order, applicationId: 'other' }),
    ).rejects.toThrow('scope');
    backend.application.generation = '8';
    await expect(service.readApiWriterContext(order)).rejects.toThrow('generation');
    backend.application.generation = '7';
    backend.modules.length = 0;
    await expect(service.readApiWriterContext(order)).rejects.toThrow('module');
    backend.modules.push({
      applicationId: order.applicationId,
      moduleId: order.moduleId,
      moduleType: 'O',
    });
    backend.nodes.push({
      id: 'sibling',
      remoteId: 'different',
      type: 'file',
      fileType: 'api',
      name: order.target.name,
      parentId: null,
    });
    await expect(service.readApiWriterContext(order)).rejects.toThrow('aliases');
    backend.nodes.length = 0;
    backend.drafts.set(order.target.fileId, { optApiId: order.target.fileId });
    await expect(service.readApiWriterContext(order)).rejects.toThrow('already exists');
    expect(backend.requests.every((request) => request.method === 'GET')).toBe(true);
  });

  it('checks exact artifact versions and selected JSON pointers instead of loading all dependency prose', async () => {
    const order = createApiWriterPilotWorkOrder();
    order.artifactDependencies.push({
      fileId: 'reviewed-model',
      fileType: 'ontology',
      nodeRevision: '5',
      contentRevision: '6',
      pointers: ['/objects/Quote'],
      purpose: 'reviewed optional meaning',
    });
    const backend = createApiWriterPilotBackend(order);
    backend.nodes.push({
      id: 'model',
      remoteId: 'reviewed-model',
      type: 'file',
      fileType: 'ontology',
      name: 'model',
      parentId: null,
      nodeRevision: '5',
      contentRevision: '6',
    });
    backend.drafts.set('reviewed-model', {
      applicationId: order.applicationId,
      docId: 'reviewed-model',
      docContent: JSON.stringify({
        objects: { Quote: { unit: 'CNY' }, Unrelated: { secret: 'omit' } },
      }),
    });
    const read = () => readLocodeApiWriterContext(backend.client, order.applicationId, order);
    expect((await read()).artifacts[0]!.values).toEqual({ '/objects/Quote': { unit: 'CNY' } });
    backend.nodes[0]!.contentRevision = '7';
    await expect(read()).rejects.toThrow('version');
    expect(
      backend.requests
        .filter((request) => request.method === 'POST')
        .every((request) => request.path.endsWith('/contents:batch')),
    ).toBe(true);
  });

  it('does not compute a metadata fingerprint from display order or trust a draft/physical claim', async () => {
    const base = {
      resourceId: 'db',
      metadataTableId: 'metadata-id',
      rawTable: { tableName: 'T_QUOTE' },
      columns: [
        { propertyName: 'amount', columnName: 'AMOUNT', unit: 'CNY' },
        { propertyName: 'id', columnName: 'ID' },
      ],
    };
    expect(await apiWriterMetadataFingerprint(base)).toEqual(
      await apiWriterMetadataFingerprint({ ...base, columns: [...base.columns].reverse() }),
    );
    expect(await apiWriterMetadataFingerprint(base)).not.toEqual(
      await apiWriterMetadataFingerprint({
        ...base,
        columns: [{ ...base.columns[0], unit: 'USD' }, base.columns[1]!],
      }),
    );
  });

  it('captures actual metadata identity/units and detects a changed or revoked selected database on every fresh read', async () => {
    const order = createApiWriterPilotWorkOrder();
    order.databaseDependencies.push({
      resourceId: 'db',
      metadataTableId: 'table',
      properties: ['amount'],
      purpose: 'reviewed metadata amount unit',
    });
    const backend = createApiWriterPilotBackend(order);
    const resource = { serviceId: 'db', serviceName: 'Quote DB', serviceType: 'D' };
    const table = { tableId: 'table', serviceId: 'db', tableName: 'T_QUOTE' };
    const columns = [
      {
        tableId: 'table',
        columnName: 'AMOUNT',
        propertyName: 'amount',
        propertyType: 'number',
        unit: 'CNY',
      },
      { tableId: 'table', columnName: 'ID', propertyName: 'quoteId', propertyType: 'string' },
    ];
    backend.readValues.set(`/app/info/resources/services/${order.applicationId}`, [resource]);
    backend.readValues.set('/res/service', []);
    backend.readValues.set('/res/service/db/write-state', {
      serviceId: 'db',
      expectedGenerations: { [order.applicationId]: order.generation },
    });
    backend.readValues.set('/res/meta/tables/db', [table]);
    backend.readValues.set('/res/table/list/db', []);
    backend.readValues.set('/res/meta/relations/table', []);
    backend.readValues.set('/res/meta/table/table', { ...table, relations: null, parents: null });
    backend.readValues.set('/res/meta/columns/table', columns);
    const read = () => readLocodeApiWriterContext(backend.client, order.applicationId, order);
    const first = await read();
    expect(first.databases[0]).toMatchObject({
      resourceId: 'db',
      metadataTableId: 'table',
      columns: [columns[0]],
    });
    order.databaseDependencies[0]!.metadataFingerprint = first.databases[0]!.metadataFingerprint;
    columns[0]!.unit = 'USD';
    await expect(read()).rejects.toThrow('metadata changed');
    delete order.databaseDependencies[0]!.metadataFingerprint;
    expect((await read()).databases[0]!.metadataFingerprint).not.toBe(
      first.databases[0]!.metadataFingerprint,
    );
    backend.readValues.set(`/app/info/resources/services/${order.applicationId}`, []);
    await expect(read()).rejects.toThrow();
    expect(backend.requests.every((request) => request.method === 'GET')).toBe(true);
  });

  it('fails closed without native context/validators or required current skill contracts', async () => {
    const pilot = setup();
    const unavailable = createLocodeApiRuntimeToolFactory().createTools();
    expect(
      (await execute(unavailable[0]!, { work_order: pilot.order }, pilot.parent())).errorCode,
    ).toBe('LOCODE_API_PROFILE_UNAVAILABLE');
    const broken = createLocodeApiRuntimeToolFactory({
      readContext: pilot.readContext,
      readSkillResource: async () => '',
    }).createTools(pilot.validate, pilot.diff);
    const spawn = vi.fn(pilot.successChild);
    expect(
      (await execute(broken[0]!, { work_order: pilot.order }, pilot.parent(spawn))).isError,
    ).toBe(true);
    expect(spawn).not.toHaveBeenCalled();
  });

  it('delivers current real selected node resources once, fixes child scope and verifies final local delivery with parent-only integration', async () => {
    const pilot = setup();
    const spawn = vi.fn(pilot.successChild);
    const result = await pilot.delegate(spawn);
    expect(result.isError).not.toBe(true);
    expect(result.data).toMatchObject({
      status: 'completed',
      nativeSaved: false,
      runtimeAcceptance: 'unverified',
      nativeTargetAbsent: true,
      submission: 1,
      validationPassed: true,
      diffCompleted: true,
    });
    expect(spawn.mock.calls[0]![0]).toMatchObject({
      agentType: LOCODE_API_WRITER_AGENT,
      writeScopes: [pilot.order.target.path],
      runInBackground: false,
    });
    expect(pilot.deliveries[0]).toContain('gateway-endpoints/start.md');
    expect(pilot.deliveries[0]).not.toContain('gateway-database/update.md');
    expect(pilot.workspace.writes).toHaveLength(1);
    expect(pilot.readContext.mock.calls.length).toBe(5);
    expect(
      pilot.readContext.mock.calls.every(
        ([, signal]) => signal === pilot.workspace.services.abortSignal,
      ),
    ).toBe(true);
    expect(pilot.backend.requests.every((request) => request.method === 'GET')).toBe(true);
    expect((await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME)).errorCode).toBe(
      'LOCODE_API_WORK_ORDER_MISMATCH',
    );
  });

  it('works with the currently distributed Skills bundle and injects complete selected contracts while keeping overview prose on demand', async () => {
    const pilot = setup('create', false, async (uri) => ({
      contents: [
        { uri, text: readSkillFile('locode-api', uri.replace('skill://locode-api/', '')) },
      ],
    }));
    const result = await pilot.delegate(pilot.successChild);
    expect(result.isError).not.toBe(true);
    const context = JSON.parse(pilot.deliveries[0]!);
    const prepared = context.references as Array<{ uri: string; digest: string; text?: string }>;
    expect(prepared.filter((item) => item.text === undefined).map((item) => item.uri)).toEqual([
      'skill://locode-api/references/api-authoring-workflow.md',
      'skill://locode-api/references/api-gateway-schema.md',
      'skill://locode-api/references/api-contract-metadata.md',
    ]);
    for (const item of prepared.filter((item) => item.text !== undefined))
      expect(item.text).toBe(
        readSkillFile('locode-api', item.uri.replace('skill://locode-api/', '')),
      );
    expect(context.workOrder.objective).toContain('gross as sum(quantity*unitPrice)');
    expect(prepared.every((item) => /^[a-f0-9]{64}$/.test(item.digest))).toBe(true);
  });

  it('rejects child input scope spoofing and a forged structured API contract before local writes', async () => {
    const pilot = setup();
    const observed: ToolExecutionResult[] = [];
    await pilot.delegate(async function* () {
      yield start();
      observed.push(await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME, { applicationId: 'other' }));
      await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME);
      for (const api of [
        { ...submitted(pilot.order), id: 'other' },
        { ...submitted(pilot.order), meta: { moduleId: 'other' } },
        JSON.stringify(submitted(pilot.order)),
      ])
        observed.push(await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api }));
      observed.push(
        await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, {
          api: submitted(pilot.order),
          path: '/workspace/other.api.json',
        }),
      );
      yield terminal();
      return 'blocked';
    });
    expect(observed.every((result) => result.isError)).toBe(true);
    expect(pilot.workspace.writes).toHaveLength(0);
  });

  it('rejects obsolete parameters-only and dual-field candidates before writing without normalizing them', async () => {
    for (const includeCanonical of [false, true]) {
      const pilot = setup();
      pilot.order.contract.parameters.push({
        paramName: 'currency',
        paramIn: 'query',
        type: 'string',
        required: false,
        enum: ['CNY'],
      });
      const api = submitted(pilot.order);
      const { params, ...otherExt } = api.extProps;
      const invalid = {
        ...api,
        extProps: {
          ...otherExt,
          parameters: params,
          ...(includeCanonical ? { params } : {}),
        },
      };
      const before = structuredClone(invalid);
      const result = await pilot.delegate(async function* () {
        yield start();
        await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME);
        const rejected = await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api: invalid });
        expect(rejected.errorCode).toBe('LOCODE_API_SUBMIT_REJECTED');
        expect(rejected.content).toContain('extProps.parameters');
        expect(pilot.workspace.writes).toHaveLength(0);
        expect(invalid).toEqual(before);
        expect((await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api })).isError).not.toBe(true);
        await pilot.call(LOCODE_API_VALIDATE_TOOL_NAME);
        await pilot.call(LOCODE_API_DIFF_TOOL_NAME);
        yield terminal();
        return 'corrected explicitly';
      });
      expect(result.isError).not.toBe(true);
      expect(pilot.workspace.writes).toHaveLength(1);
      expect(JSON.parse(pilot.workspace.current().content).extProps).toEqual(api.extProps);
    }
  });

  it('rejects contract loss during a repair and accepts only a final version preserving the complete immutable contract', async () => {
    const pilot = setup();
    pilot.order.contract.parameters.push({
      paramName: 'currency',
      paramIn: 'query',
      type: 'string',
      required: false,
      enum: ['CNY'],
    });
    const api = submitted(pilot.order);
    const result = await pilot.delegate(async function* () {
      yield start();
      await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME);
      await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api });
      await pilot.call(LOCODE_API_VALIDATE_TOOL_NAME);
      await pilot.call(LOCODE_API_DIFF_TOOL_NAME);
      const initial = pilot.workspace.current().content;
      const invalidExtensions = [
        { ...api.extProps, params: [] },
        { ...api.extProps, requestBody: {} },
        { ...api.extProps, responses: [] },
        { ...api.extProps, 'x-agent': { execution: { effect: 'write' } } },
      ];
      for (const extProps of invalidExtensions) {
        const rejected = await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, {
          api: { ...api, meta: { ...api.meta, optDesc: 'Focused repair.' }, extProps },
        });
        expect(rejected.errorCode).toBe('LOCODE_API_SUBMIT_REJECTED');
        expect(rejected.content).toContain('input/output/effect contract');
        expect(pilot.workspace.writes).toHaveLength(1);
        expect(pilot.workspace.current().content).toBe(initial);
      }
      const repaired = { ...api, meta: { ...api.meta, optDesc: 'Focused repair.' } };
      expect((await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api: repaired })).data).toMatchObject(
        {
          submission: 2,
          validationPassed: false,
          diffCompleted: false,
        },
      );
      await pilot.call(LOCODE_API_VALIDATE_TOOL_NAME);
      await pilot.call(LOCODE_API_DIFF_TOOL_NAME);
      yield terminal();
      return 'final version checked';
    });
    expect(result.isError).not.toBe(true);
    expect(result.data).toMatchObject({
      submission: 2,
      validationPassed: true,
      diffCompleted: true,
    });
    expect(pilot.workspace.writes).toHaveLength(2);
    expect(JSON.parse(pilot.workspace.current().content).extProps).toEqual(api.extProps);
  });

  it('blocks manual edits and upstream generation changes before any submission or native dispatch', async () => {
    for (const upstream of [false, true]) {
      const pilot = setup();
      let submit: ToolExecutionResult | undefined;
      await pilot.delegate(async function* () {
        yield start();
        await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME);
        if (upstream) pilot.backend.application.generation = '8';
        else pilot.workspace.manualEdit('manual edit');
        submit = await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api: submitted(pilot.order) });
        yield terminal();
        return 'blocked';
      });
      expect(submit?.isError).toBe(true);
      expect(pilot.workspace.writes).toHaveLength(0);
    }
  });

  it('requires the original edit read baseline and preserves CAS conflicts instead of absorbing later manual changes', async () => {
    const pilot = setup('edit');
    const outcomes: ToolExecutionResult[] = [];
    await pilot.delegate(async function* () {
      yield start();
      await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME);
      outcomes.push(await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api: submitted(pilot.order) }));
      pilot.workspace.manualEdit('changed after delegation');
      outcomes.push(await pilot.call(LOCODE_API_READ_TARGET_TOOL_NAME));
      yield terminal();
      return 'blocked';
    });
    expect(outcomes.map((result) => result.errorCode)).toEqual([
      'LOCODE_API_CONTEXT_NOT_READ',
      'AGENT_WRITE_CONFLICT',
    ]);
    expect(pilot.workspace.writes).toHaveLength(0);
  });

  it('allows two focused repairs, invalidates earlier checks and refuses false success/unknown edit diffs', async () => {
    const pilot = setup();
    const outcomes: ToolExecutionResult[] = [];
    const result = await pilot.delegate(async function* () {
      yield start();
      await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME);
      for (let attempt = 0; attempt < 4; attempt += 1) {
        outcomes.push(
          await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api: submitted(pilot.order) }),
        );
        if (attempt === 0) {
          await pilot.call(LOCODE_API_VALIDATE_TOOL_NAME);
          await pilot.call(LOCODE_API_DIFF_TOOL_NAME);
        }
      }
      yield terminal();
      return 'claims completion';
    });
    expect(outcomes[3]!.errorCode).toBe('LOCODE_API_REPAIR_LIMIT');
    expect(result.errorCode).toBe('LOCODE_API_WORKFLOW_INCOMPLETE');
    expect(pilot.workspace.writes).toHaveLength(3);
    const edit = setup('edit', false);
    expect((await edit.delegate(edit.successChild)).errorCode).toBe(
      'LOCODE_API_WORKFLOW_INCOMPLETE',
    );
  });

  it('rejects a failed final validator even when the child reports completion', async () => {
    const pilot = setup();
    pilot.validation.ok = false;
    const result = await pilot.delegate(pilot.successChild);
    expect(result.errorCode).toBe('LOCODE_API_WORKFLOW_INCOMPLETE');
    expect(result.data).toMatchObject({ validationPassed: false });
  });

  it('submits an incomplete graph with advisory shared diagnostics', async () => {
    const pilot = setup('create', true, undefined, true);
    const result = await pilot.delegate(async function* () {
      yield start();
      await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME);
      const accepted = await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, {
        api: { ...submitted(pilot.order), edges: [] },
      });
      expect(accepted.isError).not.toBe(true);
      expect(accepted.data).toMatchObject({
        diagnostics: expect.arrayContaining([
          expect.objectContaining({ code: 'gateway.nodeUnreachable', level: 'warning' }),
        ]),
      });
      expect(pilot.workspace.writes).toHaveLength(1);
      await pilot.call(LOCODE_API_VALIDATE_TOOL_NAME);
      await pilot.call(LOCODE_API_DIFF_TOOL_NAME);
      yield terminal();
      return 'submitted with the reported configuration issues';
    });
    expect(result.isError, JSON.stringify(result)).not.toBe(true);
    expect(pilot.workspace.writes).toHaveLength(1);
  });

  it('normalizes an oversized display summary before the candidate write without changing logic or input', async () => {
    const pilot = setup();
    const api = submitted(pilot.order);
    const candidate = { ...api, meta: { ...api.meta, optDesc: 'x'.repeat(255) + '😀tail' } };
    const original = structuredClone(candidate);
    const result = await pilot.delegate(async function* () {
      yield start();
      await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME);
      expect((await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api: candidate })).isError).not.toBe(
        true,
      );
      const saved = JSON.parse(pilot.workspace.current().content);
      expect(saved.meta.optDesc).toBe('x'.repeat(255));
      expect(saved.nodes).toEqual(candidate.nodes);
      expect(saved.edges).toEqual(candidate.edges);
      expect(saved.extProps).toEqual(candidate.extProps);
      expect(candidate).toEqual(original);
      await pilot.call(LOCODE_API_VALIDATE_TOOL_NAME);
      await pilot.call(LOCODE_API_DIFF_TOOL_NAME);
      yield terminal();
      return 'saved the normalized display summary';
    });
    expect(result.isError).not.toBe(true);
    expect(pilot.workspace.writes).toHaveLength(1);
  });

  it('preserves a checked draft after a rejected repair and blocks false completion until a new candidate is accepted and checked', async () => {
    const pilot = setup();
    const api = submitted(pilot.order);
    const result = await pilot.delegate(async function* () {
      yield start();
      await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME);
      await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api });
      await pilot.call(LOCODE_API_VALIDATE_TOOL_NAME);
      await pilot.call(LOCODE_API_DIFF_TOOL_NAME);
      const checked = pilot.workspace.current();
      const rejected = await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, {
        api: { ...api, id: 'another-file' },
      });
      expect(rejected.errorCode).toBe('LOCODE_API_SUBMIT_REJECTED');
      expect(pilot.workspace.current()).toEqual(checked);
      expect(pilot.workspace.writes).toHaveLength(1);
      await pilot.call(LOCODE_API_VALIDATE_TOOL_NAME);
      await pilot.call(LOCODE_API_DIFF_TOOL_NAME);
      yield terminal();
      return 'claims the rejected repair succeeded';
    });
    expect(result.errorCode).toBe('LOCODE_API_WORKFLOW_INCOMPLETE');
    expect(result.data).toMatchObject({
      candidateBlocked: true,
      submission: 1,
      nativeSaved: false,
    });
  });

  it('returns every shared diagnostic without blocking or returning expression values', async () => {
    const pilot = setup();
    const api = submitted(pilot.order);
    const expression = '{{ customer.password }}';
    const invalid = {
      ...api,
      nodes: [
        api.nodes[0],
        { ...api.nodes[1], config: { resultType: 'data', returnData: expression } },
      ],
      edges: Array.from({ length: 12 }, (_, index) => ({
        id: `to_missing_${index}`,
        source: 'start',
        sourceHandle: 'request',
        target: `missing_${index}`,
        targetHandle: 'result',
      })),
    };
    await pilot.delegate(async function* () {
      yield start();
      await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME);
      const accepted = await pilot.call(LOCODE_API_SUBMIT_TOOL_NAME, { api: invalid });
      const report = accepted.data as {
        diagnostics: Array<{ code: string; target: { path: string } }>;
      };
      expect(accepted.isError).not.toBe(true);
      expect(
        report.diagnostics.filter((issue) => issue.code === 'gateway.edgeNodeMissing'),
      ).toHaveLength(12);
      expect(report.diagnostics.length).toBeGreaterThan(8);
      expect(JSON.stringify(accepted)).not.toContain(expression);
      expect(pilot.workspace.writes).toHaveLength(1);
      yield terminal();
      return 'submitted with diagnostics';
    });
  });

  it('binds concurrent same-target work orders to their actual child and rejects one stale CAS instead of crossing contracts', async () => {
    const pilot = setup();
    const otherOrder = {
      ...pilot.order,
      request: { ...pilot.order.request, path: '/another-preview' },
      objective: 'Alternate reviewed route using the same local target.',
    };
    let starts = 0;
    let release!: () => void;
    const ready = new Promise<void>((resolve) => {
      release = resolve;
    });
    const outcomes = new Map<string, ToolExecutionResult>();
    const child = (
      childId: string,
      order: typeof pilot.order,
    ): ToolExecutionContext['runSubagent'] =>
      async function* () {
        yield start(childId);
        starts += 1;
        if (starts === 2) release();
        await ready;
        await pilot.call(LOCODE_API_CONTEXT_TOOL_NAME, {}, childId);
        const submittedResult = await pilot.call(
          LOCODE_API_SUBMIT_TOOL_NAME,
          { api: submitted(order) },
          childId,
        );
        outcomes.set(childId, submittedResult);
        if (!submittedResult.isError) {
          await pilot.call(LOCODE_API_VALIDATE_TOOL_NAME, {}, childId);
          await pilot.call(LOCODE_API_DIFF_TOOL_NAME, {}, childId);
        }
        yield terminal(childId);
        return 'finished';
      };
    const results = await Promise.all([
      execute(
        pilot.tools[0]!,
        { work_order: pilot.order },
        pilot.parent(child('one', pilot.order)),
      ),
      execute(pilot.tools[0]!, { work_order: otherOrder }, pilot.parent(child('two', otherOrder))),
    ]);
    expect([...outcomes.values()].filter((result) => !result.isError)).toHaveLength(1);
    expect([...outcomes.values()].find((result) => result.isError)?.errorCode).toBe(
      'AGENT_WRITE_CONFLICT',
    );
    expect(results.filter((result) => !result.isError)).toHaveLength(1);
    expect(pilot.workspace.writes).toHaveLength(1);
  });
});

function setup(
  mode: 'create' | 'edit' = 'create',
  readableDiff = true,
  skillReader?: (uri: string) => Promise<unknown>,
  actualStaticValidator = false,
) {
  const order = createApiWriterPilotWorkOrder(mode);
  const backend = createApiWriterPilotBackend(order);
  const workspace = createApiWriterPilotWorkspace(
    mode === 'edit' ? JSON.stringify(submitted(order)) : undefined,
  );
  const readContext = vi.fn<NonNullable<LocodeApiRuntimeToolFactoryOptions['readContext']>>(
    (input) => readLocodeApiWriterContext(backend.client, order.applicationId, input),
  );
  const validation = { ok: true, issues: [] };
  const service = new LocodeArtifactService({
    applicationId: order.applicationId,
    client: backend.client,
  });
  const canonicalChecks: ReturnType<LocodeArtifactService['validateArtifacts']>[] = [];
  const validate: RuntimeTool = {
    name: 'canonical-validate',
    description: 'Validate the current fixture through the canonical artifact service.',
    inputSchema: { type: 'object' },
    async *execute(input) {
      expect(input).toEqual({ paths: [order.target.path] });
      yield* [];
      if (actualStaticValidator) {
        const result = service.validateArtifacts([
          {
            fileId: order.target.fileId,
            name: order.target.name,
            moduleId: order.moduleId,
            fileType: 'api',
            content: JSON.parse(workspace.current().content),
          },
        ]);
        canonicalChecks.push(result);
        return { content: 'actual canonical validation', data: result };
      }
      return { content: 'validated', data: validation };
    },
  };
  const diff: RuntimeTool = {
    name: 'canonical-diff',
    description: 'Return the current fixture diff against its native baseline.',
    inputSchema: { type: 'object' },
    async *execute(input) {
      expect(input).toEqual({ paths: [order.target.path] });
      yield* [];
      return {
        content: 'diffed',
        data: [
          {
            fileId: order.target.fileId,
            fileType: 'api',
            changed: readableDiff ? true : null,
            operation: readableDiff ? 'update' : 'unknown',
            baseReadback: readableDiff ? 'available' : 'unavailable',
          },
        ],
      };
    },
  };
  const tools = createLocodeApiRuntimeToolFactory({
    readContext,
    readSkillResource:
      skillReader ??
      (async (uri) => {
        const path = uri.replace('skill://locode-api/', '');
        return readFile(new URL(`../../../skills/locode-api/${path}`, import.meta.url), 'utf8');
      }),
  }).createTools(validate, diff);
  const deliveries: string[] = [];
  const call = async (name: string, input: unknown = {}, agentId = 'api-child') => {
    const result = await execute(tools.find((tool) => tool.name === name)!, input, {
      toolUseId: 'child-tool',
      agentId,
      services: workspace.services,
    } as ToolExecutionContext);
    if (name === LOCODE_API_CONTEXT_TOOL_NAME && !result.isError) deliveries.push(result.content);
    return result;
  };
  const successChild: ToolExecutionContext['runSubagent'] = async function* () {
    yield start();
    await call(LOCODE_API_CONTEXT_TOOL_NAME);
    expect((await call(LOCODE_API_CONTEXT_TOOL_NAME)).data).toMatchObject({ cached: true });
    if (mode === 'edit') await call(LOCODE_API_READ_TARGET_TOOL_NAME);
    await call(LOCODE_API_SUBMIT_TOOL_NAME, { api: submitted(order) });
    await call(LOCODE_API_VALIDATE_TOOL_NAME);
    await call(LOCODE_API_DIFF_TOOL_NAME);
    yield terminal();
    return 'completed';
  };
  const parent = (runSubagent = successChild) =>
    ({
      toolUseId: 'parent-delegate',
      agentId: 'parent',
      services: workspace.services,
      runSubagent,
    }) as ToolExecutionContext;
  const delegate = (spawn: ToolExecutionContext['runSubagent']) =>
    execute(tools[0]!, { work_order: order }, parent(spawn));
  return {
    order,
    backend,
    workspace,
    readContext,
    validation,
    canonicalChecks,
    validate,
    diff,
    tools,
    deliveries,
    call,
    parent,
    delegate,
    successChild,
  };
}

async function execute(tool: RuntimeTool, input: unknown, context: ToolExecutionContext) {
  const iterator = tool.execute(input, context);
  while (true) {
    const step = await iterator.next();
    if (step.done) return step.value;
  }
}
function start(agentId = 'api-child'): AgentStreamEvent {
  return {
    type: 'subagent_start',
    agentId,
    agentType: LOCODE_API_WRITER_AGENT,
    description: 'API pilot',
    async: false,
    runId: 'api-run',
    rootRunId: 'parent-run',
    traceId: 'trace',
  };
}
function terminal(agentId = 'api-child'): AgentStreamEvent {
  return {
    type: 'subagent_result',
    agentId,
    result: 'done',
    state: 'completed',
    runId: 'api-run',
    rootRunId: 'parent-run',
    traceId: 'trace',
  };
}

// Admission/CAS fixture only. This object is not passed to the pilot model or used as semantic evidence.
function submitted(order: ReturnType<typeof createApiWriterPilotWorkOrder>) {
  return {
    id: order.target.fileId,
    name: order.target.name,
    type: 'api-gateway',
    meta: { moduleId: order.moduleId, taskType: 'P', routeUrl: order.request.path },
    nodes: [
      {
        id: 'start',
        kind: 'start',
        label: 'Start',
        position: { x: 0, y: 0 },
        config: { httpMethod: order.request.method, path: order.request.path },
      },
      {
        id: 'end',
        kind: 'end',
        label: 'End',
        position: { x: 480, y: 0 },
        config: { resultType: 'data', returnData: { __type__: 'variable', value: 'start' } },
      },
    ],
    edges: [
      {
        id: 'to_end',
        source: 'start',
        sourceHandle: 'request',
        target: 'end',
        targetHandle: 'result',
      },
    ],
    extProps: {
      params: order.contract.parameters,
      requestBody: order.contract.requestBody,
      responses: order.contract.responses,
      'x-agent': { execution: { effect: order.contract.effect } },
    },
  };
}
