import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../../../locode-mcp/src/artifactService.js';
import { MemoryStageRepository } from '../../../locode-mcp/src/stageRepository.js';
import { artifactDiffDigest } from '../../../locode-mcp/src/artifactDiff.js';
import { BusinessProgressWorkbenchController } from '../../src/businessProgressWorkbenchController.js';
import type { PluginBackendService, PluginPersistenceService } from '@shenbi/editor-plugin-api';

/** Mock native transport only. Real artifact, plan, verifier and stage implementations run. */
export async function progressFixture(extraTargets = 0, extraRequirements = 0) {
  const owner = { applicationId: 'app1', topUnit: 'tenant1', userCode: 'developer1' };
  let currentOwner: typeof owner | undefined = owner;
  const paths = {
    requirements: '/Phase/requirements.md',
    dependency: '/Phase/dependency.md',
    output: '/Phase/output.md',
  };
  const drafts = new Map<string, Record<string, unknown>>();
  const nodes: Record<string, unknown>[] = [
    { id: 'folder1', type: 'directory', name: 'Phase', parentId: null, createdAt: 1, updatedAt: 1 },
  ];
  const add = (id: string, name: string, type: string, source: string) => {
    nodes.push({
      id: `node-${id}`,
      remoteId: id,
      type: 'file',
      fileType: 'md',
      docType: type,
      name,
      parentId: 'folder1',
      createdAt: 1,
      updatedAt: 1,
      nodeRevision: '5',
      contentRevision: '5',
    });
    drafts.set(id, {
      docId: id,
      applicationId: owner.applicationId,
      moduleId: 'module1',
      docType: type === 'md' ? 'requirement' : type,
      docName: name,
      docContent: source,
    });
  };
  add('plan1', 'Development plan', 'plan', '# Development plan\nKeep the human notes.\n');
  add('plan2', 'Other plan', 'plan', '# Other plan\n');
  add(
    'req1',
    'requirements',
    'md',
    '```task-requirements\n' +
      JSON.stringify({
        requirements: [
          {
            id: 'REQ-1',
            criterion: 'The output is approved.',
            checks: [{ target: paths.output, pointer: '', contains: 'approved' }],
          },
          ...Array.from({ length: extraRequirements }, (_, n) => ({
            id: `REQ-UNASSIGNED-${n}`,
            criterion: 'An explicitly unassigned business obligation.',
            checks: [],
          })),
        ],
      }) +
      '\n```\n',
  );
  add('dep1', 'dependency', 'md', 'approved ready');
  add('out1', 'output', 'md', 'approved ready');
  for (let n = 0; n < extraTargets; n++) add(`extra${n}`, `extra${n}`, 'md', 'pending');
  let revision = '5';
  const calls: Array<{ path: string; method: string; body?: unknown }> = [];
  const stages = new MemoryStageRepository();
  let unknown = false;
  let receiptOverride: unknown;
  let lastReceipt: Record<string, unknown> | undefined;
  const fetchImpl = async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ path, method, body });
    const ok = (data: unknown) => Response.json({ code: 0, data });
    if (path.endsWith('/app/info/app1'))
      return ok({ applicationId: 'app1', topUnit: 'tenant1', generation: '3' });
    if (path.endsWith('/app/module/list/app1'))
      return ok([
        { moduleId: 'module1', applicationId: 'app1', moduleName: 'Phase', moduleType: 'B' },
      ]);
    if (path.endsWith('/app/module/module1'))
      return ok({ moduleId: 'module1', applicationId: 'app1' });
    if (path.endsWith('/app/document/list/app1')) return ok([...drafts.values()]);
    if (path.endsWith('/draft/query')) return ok({ objList: [], totalRows: 0 });
    if (path.endsWith('/snapshot'))
      return ok({
        mode: 'v2',
        generation: '3',
        revision,
        fileTree: { version: 1, applicationId: 'app1', updatedAt: '', nodes, tombstones: [] },
      });
    if (path.endsWith('/contents:batch'))
      return ok({
        applicationId: 'app1',
        items: body.map((item: { remoteId: string }) => {
          const node = nodes.find((row) => row.remoteId === item.remoteId)!;
          return {
            status: 'ok',
            remoteId: item.remoteId,
            fileType: 'md',
            nodeRevision: node.nodeRevision,
            contentRevision: node.contentRevision,
            draft: drafts.get(item.remoteId),
          };
        }),
      });
    if (path.endsWith('/commit')) {
      assert.equal(method, 'POST');
      assert.equal(body.operations.length, 1);
      assert.equal(body.operations[0].remoteId, 'plan1');
      assert.equal(body.operations[0].expectedContentRevision, '5');
      revision = '6';
      drafts.set('plan1', structuredClone(body.operations[0].draft));
      const node = nodes.find((row) => row.remoteId === 'plan1')!;
      Object.assign(node, body.operations[0].node, {
        nodeRevision: revision,
        contentRevision: revision,
      });
      lastReceipt = {
        status: 'committed',
        applicationId: 'app1',
        operationId: body.operationId,
        transactionId: body.transactionId,
        generation: '3',
        revision,
        nodes: [structuredClone(node)],
        deletedNodeIds: [],
      };
      if (unknown) throw new Error('Fixture lost original commit acknowledgement.');
      return ok(lastReceipt);
    }
    if (path.includes('/operations/'))
      return ok(
        receiptOverride ?? {
          status: lastReceipt ? 'committed' : 'unknown',
          applicationId: 'app1',
          operationId: path.split('/').at(-1),
          generation: '3',
          currentRevision: revision,
          ...(lastReceipt ? { result: lastReceipt } : {}),
        },
      );
    throw new Error(`Unexpected native fixture request ${method} ${path}`);
  };
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://fixture.test',
    apiPrefix: '',
    fetchImpl,
    stageRepository: stages,
  });
  const bootstrap = await service.stageBusinessProgress({
    planDocId: 'plan1',
    expectedGeneration: '3',
    expectedNodeRevision: '5',
    expectedContentRevision: '5',
    expectedDigest: await artifactDiffDigest(drafts.get('plan1')!.docContent),
    requirementsSource: paths.requirements,
    scope: {
      id: 'phase1',
      objective: 'Verify the saved output.',
      targets: [
        { path: paths.requirements, checks: [{ pointer: '', contains: 'REQ-1' }] },
        { path: paths.dependency, checks: [{ pointer: '', contains: 'ready' }] },
        {
          path: paths.output,
          checks: [{ pointer: '', equalsFrom: { target: paths.dependency, pointer: '' } }],
          dependencies: [paths.dependency],
        },
        ...Array.from({ length: extraTargets }, (_, n) => ({
          path: `/Phase/extra${n}.md`,
          checks: [{ pointer: '', contains: 'pending' }],
        })),
      ],
    },
  });
  assert.equal(bootstrap.ok, true);
  const initial = (await stages.get(bootstrap.stageId!))!;
  drafts.get('plan1')!.docContent = (
    initial.payload as Array<{ input: { source: string } }>
  )[0]!.input.source;
  if (extraRequirements) {
    // Populate the mock saved ledger through genuine public source capture, never injected proof.
    const input = {
      planDocId: 'plan1',
      expectedGeneration: '3',
      expectedNodeRevision: '5',
      expectedContentRevision: '5',
      expectedDigest: await artifactDiffDigest(drafts.get('plan1')!.docContent),
      targetPaths: [paths.output],
    };
    const review = await service.reviewBusinessProgress(input);
    const verified = await service.verifyBusinessProgress({
      ...input,
      reviewedTargets: review.reviewedTargets,
    });
    assert.equal(verified.ok, true);
    drafts.get('plan1')!.docContent = (
      (await stages.get(verified.stageId!))!.payload as Array<{ input: { source: string } }>
    )[0]!.input.source;
  }
  calls.length = 0;
  const journal = new Map<string, unknown>();
  let failJournal = false;
  const persistence: PluginPersistenceService = {
    async getJSON<T>(ns: string, key: string) {
      return structuredClone(journal.get(`${ns}:${key}`)) as T | undefined;
    },
    async setJSON(ns, key, value) {
      if (failJournal) throw new Error('Fixture durable storage unavailable.');
      journal.set(`${ns}:${key}`, structuredClone(value));
    },
    async remove(ns, key) {
      journal.delete(`${ns}:${key}`);
    },
  };
  const backend: PluginBackendService = {
    ...owner,
    async request<T>(path, options) {
      assert.equal(options?.method, 'GET');
      return (await (await fetchImpl(`https://fixture.test${path}`, { method: 'GET' })).json())
        .data as T;
    },
  };
  const prepared: unknown[] = [],
    reconciled: string[][] = [];
  let dirty = false,
    prepareBarrier: Promise<void> | undefined;
  const createController = () =>
    new BusinessProgressWorkbenchController({
      owner,
      getOwner: () => currentOwner,
      service,
      stages,
      backend,
      persistence,
      workspace: {
        async prepareArtifactStage(input) {
          prepared.push(input);
          await prepareBarrier;
        },
        async reconcileCommittedArtifacts(ids) {
          reconciled.push(ids);
        },
      },
      assertPlanBufferClean() {
        if (dirty) throw new Error('Inactive plan buffer is dirty.');
      },
    });
  const controller = createController();
  return {
    owner,
    paths,
    service,
    stages,
    controller,
    createController,
    drafts,
    nodes,
    calls,
    journal,
    prepared,
    reconciled,
    persistence,
    backend,
    fetchImpl,
    setDirty(v: boolean) {
      dirty = v;
    },
    setUnknown(v: boolean) {
      unknown = v;
    },
    setReceipt(v: unknown) {
      receiptOverride = v;
    },
    setOwner(v: typeof owner | undefined) {
      currentOwner = v;
    },
    setJournalFailure(v: boolean) {
      failJournal = v;
    },
    holdPreparation(v: Promise<void>) {
      prepareBarrier = v;
    },
  };
}
