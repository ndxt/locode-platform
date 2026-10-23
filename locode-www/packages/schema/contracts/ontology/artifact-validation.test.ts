import { describe, expect, it, vi } from 'vitest';
import {
  normalizeRequirementSection,
  requirementSectionBody,
  validateOntologyArtifacts,
  type OntologyArtifactFile,
} from './artifact-validation';

const source = (definition: unknown) => [{ fileId: 'model', name: 'Model', group: '', definition }];
const apiFile: OntologyArtifactFile = {
  fileId: 'editor-api',
  remoteId: 'runtime-api',
  fileType: 'api',
  name: 'API',
  syncStatus: 'clean',
  contentCached: true,
};
describe('on-demand workspace artifact verification', () => {
  it.each([
    ['objectKey', 'string', 0],
    ['integer', 'number', 0],
    ['boolean', 'integer', 1],
  ] as const)(
    'checks declared parameter compatibility in the shared path: %s against %s',
    async (actionType, apiType, warnings) => {
      const report = await validateOntologyArtifacts(
        source({
          actions: [
            {
              parameters: [{ id: 'p', type: actionType }],
              implementation: { kind: 'dde-api', optApiId: 'runtime-api' },
            },
          ],
        }),
        {
          files: [apiFile],
          readFile: async () => ({
            nodes: [],
            extProps: { params: [{ paramName: 'p', type: apiType }] },
          }),
        },
      );
      expect(report.diagnostics).toHaveLength(warnings);
      expect(report.diagnostics.every((d) => d.code === 'ONT-IMPL-401')).toBe(true);
    },
  );
  it('does not look up anything for an unbound requirements design or unknown preserved implementation metadata', async () => {
    const readFile = vi.fn();
    const definition = {
      actions: [
        { id: 'unbound' },
        {
          id: 'clue',
          implementation: { kind: 'gateway-node', gatewayFileId: 'editor-api', nodeId: 'n' },
        },
      ],
    };
    const before = JSON.stringify(definition);
    expect(
      await validateOntologyArtifacts(source(definition), { files: [apiFile], readFile }),
    ).toEqual({ diagnostics: [], checkedFileIds: [] });
    expect(readFile).not.toHaveBeenCalled();
    expect(JSON.stringify(definition)).toBe(before);
  });
  it('uses confirmed runtime identity and reads through the supplied cache without guessing node IDs', async () => {
    const readFile = vi.fn(async () => ({ nodes: [{ id: 'n' }], params: { debug: 'only' } }));
    const report = await validateOntologyArtifacts(
      source({
        actions: [{ implementation: { kind: 'dde-api', optApiId: 'runtime-api', nodeId: 'n' } }],
      }),
      { files: [apiFile], readFile },
    );
    expect(report.diagnostics).toEqual([]);
    expect(report.checkedFileIds).toEqual(['editor-api']);
    expect(readFile).toHaveBeenCalledExactlyOnceWith('editor-api');
    const unknown = await validateOntologyArtifacts(
      source({ actions: [{ implementation: { kind: 'dde-api', optApiId: 'editor-api' } }] }),
      { files: [apiFile], readFile },
    );
    expect(unknown.diagnostics[0]?.message).toContain('不表示工件不存在');
    expect(readFile).toHaveBeenCalledTimes(1);
  });
  it('reports a missing node in the readable saved API and keeps original metadata', async () => {
    const definition = {
      actions: [
        {
          implementation: {
            kind: 'dde-api',
            optApiId: 'runtime-api',
            nodeId: 'old',
            note: 'retain',
          },
        },
      ],
    };
    const report = await validateOntologyArtifacts(source(definition), {
      files: [apiFile],
      readFile: async () => ({ nodes: [{ id: 'new' }] }),
    });
    expect(report.diagnostics[0]).toMatchObject({
      code: 'ONT-IMPL-408',
      fileId: 'model',
      localPath: '$.actions[0].implementation.nodeId',
    });
    expect(definition.actions[0]?.implementation).toEqual({
      kind: 'dde-api',
      optApiId: 'runtime-api',
      nodeId: 'old',
      note: 'retain',
    });
  });
  it('does not dereference source-shaped clues in extensions, constraints or unknown provenance categories', async () => {
    const clue = { source: { kind: 'dde-api', optApiId: 'runtime-api' } };
    const definition = {
      objects: [
        {
          'x-custom': clue,
          key: { 'x-custom': clue },
          properties: [{ 'x-evidence': clue, computed: clue, constraints: [{ value: clue }] }],
        },
      ],
      links: [{ 'x-custom': clue }],
      lifecycles: [{ 'x-custom': clue }],
      provenance: {
        'x-custom': { element: { requirementRef: { docId: 'runtime-api', sectionId: 'ignored' } } },
      },
    };
    const before = structuredClone(definition);
    const readFile = vi.fn(async () => ({ nodes: [] }));
    expect(
      await validateOntologyArtifacts(source(definition), { files: [apiFile], readFile }),
    ).toEqual({ diagnostics: [], checkedFileIds: [] });
    expect(readFile).not.toHaveBeenCalled();
    expect(definition).toEqual(before);
  });
  it('visits every canonical source position while ignoring noncanonical object.source', async () => {
    const binding = { kind: 'dde-api', optApiId: 'runtime-api' };
    const readFile = vi.fn(async () => ({ nodes: [] }));
    const report = await validateOntologyArtifacts(
      source({
        objects: [{ source: binding, key: { source: binding }, properties: [{ source: binding }] }],
        links: [{ source: binding }],
        lifecycles: [{ source: binding }],
      }),
      { files: [apiFile], readFile },
    );
    expect(report.diagnostics).toEqual([]);
    expect(readFile).toHaveBeenCalledTimes(4);
    expect(report.checkedFileIds).toEqual(['editor-api']);
  });
  it('keeps page source versions pending even when the saved page is readable', async () => {
    const definition = {
      objects: [{ properties: [{ source: { kind: 'page', pageId: 'page', version: '2' } }] }],
    };
    const before = structuredClone(definition);
    const report = await validateOntologyArtifacts(source(definition), {
      files: [
        {
          fileId: 'page-editor',
          remoteId: 'page',
          fileType: 'page',
          name: 'Page',
          remoteContentRevision: '2',
          syncStatus: 'clean',
        },
      ],
      readFile: async () => ({ id: 'page', version: 2, children: [] }),
    });
    expect(report.diagnostics).toMatchObject([
      {
        code: 'ONT-REF-201',
        localPath: '$.objects[0].properties[0].source.version',
        source: { verification: 'unverified' },
      },
    ]);
    expect(report.diagnostics[0]?.message).toContain('未提供可比对');
    expect(definition).toEqual(before);
  });
  it('matches resource and node identities exactly instead of trimming them into valid associations', async () => {
    const readFile = vi.fn(async () => ({ nodes: [{ id: 'n' }] }));
    const report = await validateOntologyArtifacts(
      source({
        actions: [
          { implementation: { kind: 'dde-api', optApiId: ' runtime-api ' } },
          { implementation: { kind: 'dde-api', optApiId: 'runtime-api', nodeId: ' n ' } },
        ],
      }),
      { files: [apiFile], readFile },
    );
    expect(report.diagnostics.map((item) => item.code)).toEqual(['ONT-REF-201', 'ONT-IMPL-408']);
    expect(readFile).toHaveBeenCalledTimes(1);
  });
  it('keeps unavailable API parameter contracts and malformed workflow design evidence pending', async () => {
    const report = await validateOntologyArtifacts(
      source({
        actions: [
          { implementation: { kind: 'dde-api', optApiId: 'runtime-api' } },
          { implementation: { kind: 'workflow', flowCode: 'flow' } },
        ],
      }),
      {
        files: [
          apiFile,
          { fileId: 'flow-editor', remoteId: 'flow', fileType: 'flow', name: 'Flow' },
        ],
        readFile: async (id) => (id === 'editor-api' ? { nodes: [] } : { unrelated: true }),
      },
    );
    expect(report.diagnostics.map((item) => item.code)).toEqual(['ONT-REF-201', 'ONT-REF-201']);
    expect(report.diagnostics[0]?.message).toContain('参数关联待核实');
    expect(report.diagnostics[1]?.message).toContain('不能识别为流程设计文档');
  });
  it('distinguishes missing or unsupported requirement hashes from observed text drift', async () => {
    for (const hash of [undefined, 'unknown-hash-format']) {
      const report = await validateOntologyArtifacts(
        source({
          provenance: {
            objects: {
              record: {
                requirementRef: { docId: 'req', sectionId: 'A', ...(hash ? { hash } : {}) },
              },
            },
          },
        }),
        {
          files: [{ fileId: 'req-editor', remoteId: 'req', fileType: 'md', name: 'Requirement' }],
          readFile: async () => '# A\ntext',
        },
      );
      expect(report.diagnostics).toMatchObject([
        { code: 'ONT-REF-201', source: { verification: 'unverified' } },
      ]);
      expect(report.diagnostics.some((d) => d.code === 'ONT-BIND-120')).toBe(false);
    }
  });
  it('checks the real API contract, skipping headers, defaulted parameters and node-only tracking', async () => {
    const document = {
      nodes: [{ id: 'n' }],
      params: { debug: 1 },
      extProps: {
        params: [
          { paramName: 'required', required: true, type: 'integer' },
          { paramName: 'auth', paramIn: 'header', required: true },
          { paramName: 'defaulted', required: true, defaultValue: false },
        ],
        requestBody: {
          schema: {
            type: 'object',
            properties: { payload: { type: 'object' } },
            required: ['payload'],
          },
        },
      },
    };
    const definition = {
      actions: [
        {
          parameters: [{ id: 'required', type: 'string' }],
          implementation: { kind: 'dde-api', optApiId: 'runtime-api' },
        },
      ],
    };
    const report = await validateOntologyArtifacts(source(definition), {
      files: [apiFile],
      readFile: async () => document,
    });
    expect(report.diagnostics).toHaveLength(2);
    expect(report.diagnostics.every((item) => item.code === 'ONT-IMPL-401')).toBe(true);
    expect(report.diagnostics.map((item) => item.message).join(' ')).toContain('payload');
    definition.actions[0]!.implementation = {
      ...definition.actions[0]!.implementation,
      nodeId: 'n',
    } as never;
    expect(
      (
        await validateOntologyArtifacts(source(definition), {
          files: [apiFile],
          readFile: async () => document,
        })
      ).diagnostics,
    ).toEqual([]);
  });
  it('does not treat conflicts, unreadable bodies or ambiguous identity as proof of deletion', async () => {
    const definition = { projections: [{ kind: 'api', optApiId: 'runtime-api' }] };
    for (const files of [
      [{ ...apiFile, syncStatus: 'conflict' }],
      [apiFile, { ...apiFile, fileId: 'other' }],
      [apiFile],
    ]) {
      const readFile = vi.fn(async () => {
        throw new Error('403');
      });
      const report = await validateOntologyArtifacts(source(definition), { files, readFile });
      expect(report.diagnostics[0]).toMatchObject({
        code: 'ONT-REF-201',
        severity: 'warning',
        source: { verification: 'unverified' },
      });
      expect(report.diagnostics[0]?.message).not.toContain('已删除');
    }
  });
  it('distinguishes saved workflow design from the specified published version and checks subflow identity', async () => {
    const report = await validateOntologyArtifacts(
      source({
        actions: [{ implementation: { kind: 'workflow', flowCode: 'flow', version: '2' } }],
      }),
      {
        files: [{ fileId: 'flow-editor', remoteId: 'flow', fileType: 'flow', name: 'Flow' }],
        readFile: async () => ({
          nodes: [{ properties: { subFlowCode: 'unseen' } }],
          attrs: { flowVersion: 2 },
        }),
      },
    );
    expect(report.diagnostics.map((item) => item.code)).toEqual(['ONT-IMPL-406', 'ONT-REF-201']);
    expect(report.diagnostics[0]?.message).toContain('不能证明正式版本存在或不存在');
  });
  it('uses one shared Markdown section and MD5 normalization contract for requirement drift', async () => {
    const definition = {
      provenance: {
        actions: {
          'order.submit': {
            requirementRef: {
              docId: 'requirement',
              sectionId: 'submit',
              hash: '5eb63bbbe01eeed093cb22bb8f5acdc3',
            },
          },
        },
      },
    };
    const options = {
      files: [{ fileId: 'req-editor', remoteId: 'requirement', fileType: 'md', name: '需求' }],
      readFile: async () => '# Submit <!-- @req:submit -->\nhello   world\n## Child\nnot hashed',
    };
    expect((await validateOntologyArtifacts(source(definition), options)).diagnostics).toEqual([]);
    options.readFile = async () => '# Submit <!-- @req:submit -->\nchanged';
    expect(
      (await validateOntologyArtifacts(source(definition), options)).diagnostics[0]?.code,
    ).toBe('ONT-BIND-120');
    options.readFile = async () => '# Renamed\nhello world';
    expect(
      (await validateOntologyArtifacts(source(definition), options)).diagnostics[0]?.code,
    ).toBe('ONT-BIND-121');
  });
  it('requires unique section identity and does not include heading or child sections in the digest', () => {
    expect(requirementSectionBody('# A\ntext\n## B\nchild', 'A')?.trim()).toBe('text');
    expect(requirementSectionBody('# A\ntext\n# A\nother', 'A')).toBeUndefined();
    expect(
      requirementSectionBody('# A <!-- @req:x -->\none\n# B <!-- @req:x -->\ntwo', 'x'),
    ).toBeUndefined();
    expect(normalizeRequirementSection(' e\u0301\n <!-- @req:x -->\t word ')).toBe('é word');
  });
});
