import { describe, expect, it } from 'vitest';
import type { FSTreeNode } from '@shenbi/editor-core';
import {
  collectApiReferences,
  collectPageReferences,
  collectFlowReferences,
  collectFileReferences,
  supportsFileReferences,
} from './file-references';

function fileNode(id: string, docType: string, name = id): FSTreeNode {
  return { id, name, type: 'file', docType, path: `/${name}` };
}

function directoryNode(id: string, children: FSTreeNode[]): FSTreeNode {
  return { id, name: id, type: 'directory', path: `/${id}`, children };
}

function contentMap(contents: Record<string, unknown>) {
  return async (fileId: string) => {
    if (!(fileId in contents)) throw new Error(`missing file: ${fileId}`);
    return contents[fileId];
  };
}

describe('supportsFileReferences', () => {
  it('only enables the menu for page/mobile/api/flow files', () => {
    expect(supportsFileReferences('page')).toBe(true);
    expect(supportsFileReferences('mobile')).toBe(true);
    expect(supportsFileReferences('api')).toBe(true);
    expect(supportsFileReferences('flow')).toBe(true);
    expect(supportsFileReferences('requirement')).toBe(false);
    expect(supportsFileReferences('tableDesign')).toBe(false);
    expect(supportsFileReferences(undefined)).toBe(false);
  });
});

describe('collectFileReferences', () => {
  it('finds gateway calls, model embeds, and navigation from page documents', async () => {
    const tree = [
      directoryNode('folder', [
        fileNode('page-list', 'page', '列表页'),
        fileNode('page-detail', 'page', '详情页'),
        fileNode('api-save', 'api', '保存接口'),
      ]),
    ];
    const contents = {
      'page-list': {
        name: '列表页',
        body: [
          {
            id: 'model-1',
            component: 'Model',
            props: { fileId: 'page-detail' },
          },
          {
            id: 'btn-save',
            component: 'Button',
            events: {
              onClick: [{ type: 'callGateway', gatewayFileId: 'api-save' }],
            },
          },
          {
            id: 'btn-open',
            component: 'Button',
            events: {
              onClick: [{ type: 'confirm', onOk: [{ type: 'navigate', to: 'page-detail' }] }],
            },
          },
        ],
      },
      'page-detail': { name: '详情页', body: [] },
      'api-save': { id: 'api-save', name: '保存接口', type: 'api-gateway', nodes: [] },
    };

    const report = await collectFileReferences({
      tree,
      readFile: contentMap(contents),
      targetFileId: 'page-detail',
    });

    expect(report.groups).toHaveLength(1);
    expect(report.groups[0]?.fileId).toBe('page-list');
    expect(report.groups[0]?.refs.map((ref) => ref.kind).sort()).toEqual([
      'model-embed',
      'navigate',
    ]);
  });

  it('resolves an API target from callGateway and fetch datasource routes', async () => {
    const tree = [
      fileNode('page-a', 'page', '页面A'),
      fileNode('api-query', 'api', '查询接口'),
      fileNode('api-other', 'api', '其他接口'),
    ];
    const contents = {
      'page-a': {
        name: '页面A',
        dataSources: {
          list: { api: { method: 'GET', url: '/locode/app/api-query/query' } },
        },
        methods: {
          submit: { body: [{ type: 'callGateway', gatewayFileId: 'api-query' }] },
          open: { body: [{ type: 'navigate', to: 'api-query' }] },
        },
      },
      'api-query': {
        id: 'opt-1001',
        name: '查询接口',
        type: 'api-gateway',
        routeUrl: '/locode/app/api-query/query',
        nodes: [],
      },
      'api-other': { id: 'opt-1002', name: '其他接口', type: 'api-gateway', nodes: [] },
    };

    const report = await collectFileReferences({
      tree,
      readFile: contentMap(contents),
      targetFileId: 'api-query',
    });

    const refs = report.groups[0]?.refs ?? [];
    expect(report.groups).toHaveLength(1);
    expect(report.groups[0]?.fileId).toBe('page-a');
    expect(refs.map((ref) => ref.kind).sort()).toEqual(['fetch-url', 'gateway-call', 'navigate']);
  });

  it('resolves call-module sub API references through the api document id', async () => {
    const tree = [fileNode('api-parent', 'api', '父接口'), fileNode('api-child', 'api', '子接口')];
    const contents = {
      'api-parent': {
        id: 'opt-parent',
        name: '父接口',
        type: 'api-gateway',
        nodes: [
          {
            id: 'node-1',
            kind: 'call-module',
            label: '调用模块',
            position: { x: 0, y: 0 },
            config: { optApiId: 'opt-child' },
          },
        ],
      },
      'api-child': { id: 'opt-child', name: '子接口', type: 'api-gateway', nodes: [] },
    };

    const report = await collectFileReferences({
      tree,
      readFile: contentMap(contents),
      targetFileId: 'api-child',
    });

    expect(report.groups).toHaveLength(1);
    expect(report.groups[0]?.fileId).toBe('api-parent');
    expect(report.groups[0]?.refs[0]?.kind).toBe('api-sub-call');
    expect(report.groups[0]?.refs[0]?.schemaPath).toBe('nodes[0].config.optApiId');
  });

  it('finds flow page bindings and sub flows from flow documents', async () => {
    const tree = [
      fileNode('flow-main', 'flow', '主流程'),
      fileNode('flow-sub', 'flow', '子流程'),
      fileNode('page-handle', 'page', '办理页'),
    ];
    const contents = {
      'flow-main': {
        id: 'flow-main-doc',
        name: '主流程',
        type: 'workflow-flow',
        attrs: { moduleId: 'FLOW_MAIN' },
        nodes: [
          {
            id: 'node-business',
            type: 'commonly',
            properties: {
              optCode: 'page-handle',
              optParam: JSON.stringify({ mode: 'handle', viewPageId: 'page-handle' }),
            },
          },
          {
            id: 'node-child',
            type: 'child',
            properties: { subFlowCode: 'FLOW_SUB' },
          },
        ],
      },
      'flow-sub': {
        id: 'flow-sub-doc',
        name: '子流程',
        type: 'workflow-flow',
        attrs: { moduleId: 'FLOW_SUB' },
        nodes: [],
      },
      'page-handle': { name: '办理页', body: [] },
    };

    const report = await collectFileReferences({
      tree,
      readFile: contentMap(contents),
      targetFileId: 'page-handle',
    });

    expect(report.groups).toHaveLength(1);
    expect(report.groups[0]?.fileId).toBe('flow-main');
    expect(report.groups[0]?.refs).toHaveLength(2);

    const subFlowReport = await collectFileReferences({
      tree,
      readFile: contentMap(contents),
      targetFileId: 'flow-sub',
    });
    expect(subFlowReport.groups[0]?.refs[0]?.kind).toBe('sub-flow');
  });

  it('finds flow-start references from gateway documents', async () => {
    const tree = [
      fileNode('api-start', 'api', '发起接口'),
      fileNode('flow-approve', 'flow', '审批流'),
    ];
    const contents = {
      'api-start': {
        id: 'opt-start',
        name: '发起接口',
        type: 'api-gateway',
        nodes: [
          {
            id: 'node-flow',
            kind: 'create-flow',
            label: '创建流程',
            position: { x: 0, y: 0 },
            config: { flowCode: 'FLOW_APPROVE' },
          },
        ],
      },
      'flow-approve': {
        id: 'flow-approve-doc',
        name: '审批流',
        type: 'workflow-flow',
        attrs: { moduleId: 'FLOW_APPROVE' },
        nodes: [],
      },
    };

    const report = await collectFileReferences({
      tree,
      readFile: contentMap(contents),
      targetFileId: 'flow-approve',
    });

    expect(report.groups).toHaveLength(1);
    expect(report.groups[0]?.fileId).toBe('api-start');
    expect(report.groups[0]?.refs[0]?.kind).toBe('flow-start');
  });

  it('reports dynamic references as unresolved instead of pretending confidence', async () => {
    const tree = [
      fileNode('page-dynamic', 'page', '动态页'),
      fileNode('page-target', 'page', '目标页'),
    ];
    const contents = {
      'page-dynamic': {
        name: '动态页',
        body: [
          {
            id: 'model-dyn',
            component: 'Model',
            props: { fileId: { type: 'JSExpression', value: 'state.targetId' } },
          },
          {
            id: 'btn',
            component: 'Button',
            events: {
              onClick: [
                { type: 'callGateway', gatewayFileId: '{{state.apiId}}' },
                { type: 'navigate', to: 'https://example.com' },
              ],
            },
          },
        ],
      },
      'page-target': { name: '目标页', body: [] },
    };

    const report = await collectFileReferences({
      tree,
      readFile: contentMap(contents),
      targetFileId: 'page-target',
    });

    expect(report.groups).toHaveLength(0);
    const kinds = report.unresolved.map((entry) => entry.kind).sort();
    expect(kinds).toEqual(['gateway-call', 'model-embed', 'navigate']);
    const navigate = report.unresolved.find((entry) => entry.kind === 'navigate');
    expect(navigate?.rawValue).toBe('https://example.com');
  });

  it('skips unreadable files and resolves callModuleMethod through Model nodes', async () => {
    const tree = [fileNode('page-host', 'page', '宿主页'), fileNode('page-child', 'page', '子页')];
    const contents = {
      'page-host': {
        name: '宿主页',
        body: [{ id: 'model-9', component: 'Model', props: { fileId: 'page-child' } }],
        methods: {
          refresh: {
            body: [{ type: 'callModuleMethod', moduleNodeId: 'model-9', name: 'reload' }],
          },
        },
      },
      'page-child': { name: '子页', body: [] },
    };

    const report = await collectFileReferences({
      tree,
      readFile: async (fileId) => {
        if (fileId === 'page-host') return contents['page-host'];
        throw new Error('read failed');
      },
      targetFileId: 'page-child',
    });

    expect(report.scannedFileCount).toBe(2);
    expect(report.groups).toHaveLength(1);
    expect(report.groups[0]?.refs.map((ref) => ref.kind).sort()).toEqual([
      'model-embed',
      'module-method',
    ]);
  });
});

describe('collectApiReferences', () => {
  const tree = [
    fileNode('page', 'page'),
    fileNode('mobile', 'mobile'),
    fileNode('api', 'api'),
    fileNode('other', 'api'),
    fileNode('flow', 'flow'),
  ];
  const contents = {
    page: {
      methods: {
        save: {
          body: [
            { type: 'callGateway', gatewayFileId: 'api' },
            { type: 'downloadGateway', gatewayFileId: { value: 'api' } },
            { type: 'navigate', to: 'mobile' },
            { type: 'callGateway', gatewayFileId: '{{state.api}}' },
            { type: 'callGateway', gatewayFileId: 'missing' },
          ],
        },
      },
      dataSources: [{ api: { url: '/save?x=1' } }],
    },
    mobile: { methods: [{ type: 'callGateway', gatewayFileId: 'other' }] },
    api: {
      id: 'backend-api',
      path: '/save',
      nodes: [{ kind: 'call-module', config: { optApiId: 'backend-other' } }],
    },
    other: { id: 'backend-other', nodes: [] },
    flow: {
      nodes: [
        { properties: { optType: 'C', optCode: 'backend-api' } },
        { properties: { optType: 'C', optCode: 'other' } },
        { properties: { optType: 'S', optCode: 'page' } },
      ],
    },
  };

  it('groups direct page calls by API, excludes incoming/transitive/page references, and scopes unresolved entries', async () => {
    const report = await collectApiReferences({
      tree,
      readFile: contentMap(contents),
      targetFileId: 'page',
    });
    expect(report.groups.map((group) => group.fileId)).toEqual(['api']);
    expect(report.groups[0]?.refs).toHaveLength(3);
    expect(report.groups[0]?.refs.map((ref) => ref.kind)).toEqual([
      'gateway-call',
      'gateway-call',
      'fetch-url',
    ]);
    expect(report.unresolved).toHaveLength(2);
    expect(report.unresolved.every((entry) => entry.sourceFileId === 'page')).toBe(true);
  });

  it.each([
    ['mobile', ['other']],
    ['api', ['other']],
    ['flow', ['api', 'other']],
    ['other', []],
  ])('resolves direct calls from %s', async (targetFileId, expected) => {
    const report = await collectApiReferences({
      tree,
      readFile: contentMap(contents),
      targetFileId,
    });
    expect(report.groups.map((group) => group.fileId)).toEqual(expected);
  });

  it('reports source read failures instead of an empty success', async () => {
    await expect(
      collectApiReferences({ tree, readFile: contentMap({}), targetFileId: 'page' }),
    ).rejects.toThrow('missing file: page');
  });
});

it('collects workflow timeout APIs and job submissions, ignoring inactive settings and query filters', async () => {
  const tree = [fileNode('flow', 'flow'), fileNode('api', 'api'), fileNode('job', 'api')];
  const readFile = contentMap({
    flow: {
      attrs: { expireOpt: 'A', expireCallApi: 'backend-job' },
      stages: [
        { expireOpt: 'A', expireCallApi: 'job' },
        { expireOpt: 'O', expireCallApi: 'job' },
      ],
      nodes: [{ properties: { expireOpt: 'A', expireCallApi: 'job' } }],
    },
    api: {
      nodes: [
        { kind: 'job-submit', config: { optApiId: 'backend-job' } },
        { kind: 'job-run-query', config: { optApiId: 'backend-job' } },
      ],
    },
    job: { id: 'backend-job' },
  });
  const flow = await collectApiReferences({ tree, readFile, targetFileId: 'flow' });
  expect(flow.groups[0]?.refs.map((ref) => ref.schemaPath)).toEqual([
    'attrs.expireCallApi',
    'stages[0].expireCallApi',
    'nodes[0].properties.expireCallApi',
  ]);
  const api = await collectApiReferences({ tree, readFile, targetFileId: 'api' });
  expect(api.groups[0]?.refs).toHaveLength(1);
});

describe('page and flow dependencies', () => {
  const tree = [
    fileNode('page', 'page'),
    fileNode('child', 'mobile'),
    fileNode('view', 'page'),
    fileNode('api', 'api'),
    fileNode('flow', 'flow'),
    fileNode('sub', 'flow'),
  ];
  const readFile = contentMap({
    page: {
      body: [{ id: 'model', component: 'Model', props: { fileId: 'child' } }],
      methods: [
        { type: 'navigate', to: 'view' },
        { type: 'callModuleMethod', moduleNodeId: 'model' },
        { type: 'navigate', to: '{{state.page}}' },
        { type: 'callGateway', gatewayFileId: 'api' },
      ],
    },
    child: { methods: [{ type: 'navigate', to: 'page' }] },
    view: {},
    api: { nodes: [{ kind: 'create-flow', config: { flowCode: 'MAIN' } }] },
    flow: {
      attrs: { moduleId: 'MAIN' },
      nodes: [
        { properties: { optCode: 'page', optParam: JSON.stringify({ viewPageId: 'view' }) } },
        { properties: { subFlowCode: 'SUB' } },
        { properties: { subFlowCode: 'missing' } },
      ],
    },
    sub: { attrs: { moduleId: 'SUB' } },
  });
  it('groups page dependencies including mobile pages without traversing them', async () => {
    const report = await collectPageReferences({ tree, readFile, targetFileId: 'page' });
    expect(report.groups.map((group) => group.fileId)).toEqual(['child', 'view']);
    expect(report.groups[0]?.refs).toHaveLength(2);
    expect(report.unresolved).toHaveLength(1);
  });
  it('finds workflow handling and viewing pages and excludes subflows', async () => {
    const report = await collectPageReferences({ tree, readFile, targetFileId: 'flow' });
    expect(report.groups.map((group) => group.fileId)).toEqual(['page', 'view']);
    expect(report.unresolved).toHaveLength(0);
  });
  it('resolves API flow codes and child flow codes with unresolved references scoped to the source', async () => {
    expect(
      (await collectFlowReferences({ tree, readFile, targetFileId: 'api' })).groups.map(
        (group) => group.fileId,
      ),
    ).toEqual(['flow']);
    const report = await collectFlowReferences({ tree, readFile, targetFileId: 'flow' });
    expect(report.groups.map((group) => group.fileId)).toEqual(['sub']);
    expect(report.unresolved).toHaveLength(1);
    expect(report.unresolved[0]?.rawValue).toBe('missing');
  });
  it('does not infer transitive flow dependencies through a page API call', async () => {
    expect((await collectFlowReferences({ tree, readFile, targetFileId: 'page' })).groups).toEqual(
      [],
    );
    expect((await collectPageReferences({ tree, readFile, targetFileId: 'api' })).groups).toEqual(
      [],
    );
  });
});
