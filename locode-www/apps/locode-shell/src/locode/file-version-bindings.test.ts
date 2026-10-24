import { describe, expect, it, vi } from 'vitest';
import { FILE_VERSION_COMMANDS as IDS } from '@shenbi/editor-plugin-app-settings';
import type { FileContent } from '@shenbi/editor-core';
import { validateDocument } from '@shenbi/schema';
import type { LocodeApiClient } from './client';
import {
  createFileVersionCommandBindings,
  currentFileVersionNative,
  fileVersionToDocument,
  projectFileVersionDefinition,
  isFileVersionScopeActive,
  type ActiveFileVersionDocument,
} from './file-version-bindings';

const script = 'return "a\\\\b" + `${params.name}`;\n// sourceId remains opaque';
const page = {
  pageId: 'native-page',
  pageName: 'Current page',
  applicationId: 'A',
  moduleId: 'module-A',
  topUnit: 'tenant-A',
  sourceId: 'origin-page',
  status: 'draft',
  creator: 'owner-A',
  pageDefinition: JSON.stringify({
    body: { id: 'root', component: 'Container', props: { script }, children: [] },
  }),
  dataStructure: JSON.stringify({ methods: { run: { body: [{ action: 'script', script }] } } }),
};

function harness() {
  let nativeId: string | undefined = 'native-page';
  let active: ActiveFileVersionDocument | undefined = {
    fileId: 'workspace-page',
    fileType: 'page',
    fileName: 'Current.page.json',
    activation: 1,
    document: fileVersionToDocument('page', page),
  };
  const request = vi.fn<(path: string, options?: unknown) => Promise<unknown>>(async (path) => {
    if (path.endsWith('/object-history'))
      return { kind: 'page', sourceId: 'native-page', head: 'a'.repeat(40), commits: [] };
    return { kind: 'page', sourceId: 'native-page', state: 'DRAFT', body: structuredClone(page) };
  });
  const replaceDocument = vi.fn<
    (fileId: string, expected: string, content: FileContent) => Promise<void>
  >(async () => undefined);
  const bindings = createFileVersionCommandBindings({
    client: { request } as unknown as LocodeApiClient,
    applicationId: 'A',
    getActiveDocument: () => active,
    getActiveFile: () => active,
    resolveFileIdentity: async () => ({ nativeId }),
    replaceDocument,
  });
  return {
    bindings,
    request,
    replaceDocument,
    get active() {
      return active!;
    },
    setActive: (value?: ActiveFileVersionDocument) => {
      active = value;
    },
    setNativeId: (value?: string) => {
      nativeId = value;
    },
  };
}

describe('single file native version host', () => {
  it('reads history and preview while the active file body is still hydrating', async () => {
    const getActiveDocument = vi.fn(() => {
      throw new Error('body is still loading');
    });
    const getActiveFile = () => ({
      fileId: 'workspace-page',
      fileType: 'page' as const,
      fileName: 'Current',
      activation: 1,
    });
    const request = vi.fn(async () => ({ kind: 'page', sourceId: 'native-page', commits: [] }));
    const bindings = createFileVersionCommandBindings({
      client: { request } as unknown as LocodeApiClient,
      applicationId: 'A',
      getActiveFile,
      getActiveDocument,
      resolveFileIdentity: async () => ({ nativeId: 'native-page' }),
      replaceDocument: vi.fn(async () => undefined),
    });
    expect(await bindings[IDS.history]!({ fileId: 'workspace-page' })).toMatchObject({
      commits: [],
      fileId: 'workspace-page',
    });
    expect(
      await bindings[IDS.preview]!({ fileId: 'workspace-page', content: JSON.stringify(page) }),
    ).toHaveProperty('document.body');
    expect(getActiveDocument).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledOnce();
  });

  it('keeps a live host scope through StrictMode workspace token replacement and retires switched clients', () => {
    const vfs = {};
    const scope = { projectId: 'A', vfs, client: {} };
    const afterStrictCleanupAndSetup = { projectId: 'A', vfs };
    expect(isFileVersionScopeActive(scope, scope, afterStrictCleanupAndSetup)).toBe(true);
    expect(isFileVersionScopeActive(scope, scope, { projectId: '', vfs })).toBe(false);
    expect(isFileVersionScopeActive(scope, scope, { projectId: 'B', vfs })).toBe(false);
    expect(
      isFileVersionScopeActive(scope, { ...scope, client: {} }, afterStrictCleanupAndSetup),
    ).toBe(false);
    expect(isFileVersionScopeActive(scope, { ...scope }, afterStrictCleanupAndSetup)).toBe(false);
  });
  it('downloads live unsaved changes while retaining native identity and opaque original strings', async () => {
    const h = harness();
    const original = structuredClone(page);
    h.setActive({
      ...h.active,
      document: { ...(h.active.document as object), description: 'unsaved' },
    });
    const result = (await h.bindings[IDS.current]!({ fileId: 'workspace-page' })) as {
      content: string;
      document: Record<string, unknown>;
    };
    const native = JSON.parse(result.content);
    expect(native).toMatchObject({
      pageId: 'native-page',
      moduleId: 'module-A',
      sourceId: 'origin-page',
      creator: 'owner-A',
    });
    expect(native.pageDefinition.description).toBe('unsaved');
    expect(native.pageDefinition.body.props.script).toBe(script);
    expect(native.dataStructure).toBe(page.dataStructure);
    expect(result.content).toContain('\n\t"pageId":"native-page",\n');
    expect(result.content).not.toContain('\r');
    expect(native.pageDefinition.body.props.script).toBe(script);
    expect(page).toEqual(original);
    expect(h.replaceDocument).not.toHaveBeenCalled();
  });

  it('preserves unchanged native JSON columns and projects a null SOURCE_ID only in download memory', () => {
    const native = { ...page, sourceId: null };
    const result = currentFileVersionNative(
      'page',
      native,
      fileVersionToDocument('page', native),
      'native-page',
    );
    expect(result).toEqual({ ...native, sourceId: 'native-page' });
    expect(native.sourceId).toBeNull();
  });

  it.each([false, true])(
    'downloads normalized page JSON columns on separate lines and preserves nested source strings (edited=%s)',
    async (edited) => {
      const source = 'export default function Page() {\r\n  return <main />;\r\n}\r\n';
      const modules = { './detail.tsx': 'export const label = "a\\\\b";\r\n' };
      const normalized = {
        ...page,
        pageDefinition: {
          body: { id: 'root', component: 'Container', props: { script }, children: [] },
          config: { type: 'react-page', version: 1, source, modules, optional: null },
        },
        appPageDefinition: {
          body: { id: 'mobile-root', component: 'Container', props: { optional: null } },
        },
        dataStructure: {
          methods: { run: { body: [{ action: 'script', script }] } },
          state: { selection: { default: null } },
        },
      };
      const original = structuredClone(normalized);
      const h = harness();
      const document = fileVersionToDocument('page', normalized);
      h.setActive({
        ...h.active,
        document: edited ? { ...document, description: 'unsaved object edit' } : document,
      });
      h.request.mockResolvedValueOnce({
        kind: 'page',
        sourceId: 'native-page',
        state: 'DRAFT',
        body: normalized,
      });

      const result = (await h.bindings[IDS.current]!({ fileId: 'workspace-page' })) as {
        content: string;
      };
      const downloaded = JSON.parse(result.content);
      for (const field of ['pageDefinition', 'appPageDefinition', 'dataStructure']) {
        expect(result.content).toContain(`\n\t"${field}":{\n`);
        expect(typeof downloaded[field]).toBe('object');
      }
      expect(downloaded.pageDefinition).toEqual({
        ...normalized.pageDefinition,
        ...(edited ? { description: 'unsaved object edit' } : {}),
      });
      expect(downloaded.appPageDefinition).toEqual(normalized.appPageDefinition);
      expect(downloaded.dataStructure).toEqual(normalized.dataStructure);
      expect(downloaded.pageDefinition.config.source).toBe(source);
      expect(downloaded.pageDefinition.config.modules).toEqual(modules);
      expect(downloaded.pageDefinition.body.props.script).toBe(script);
      expect(result.content).not.toContain('\r');
      expect(normalized).toEqual(original);
      expect(h.replaceDocument).not.toHaveBeenCalled();
      expect(h.request).toHaveBeenCalledOnce();
    },
  );

  it('uses current memory after reads complete and rejects any intervening tab activation', async () => {
    const h = harness();
    let resolve: ((value: unknown) => void) | undefined;
    h.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }) as never,
    );
    const pending = h.bindings[IDS.current]!({ fileId: 'workspace-page' });
    await vi.waitFor(() => expect(resolve).toBeTypeOf('function'));
    h.setActive({
      ...h.active,
      document: { ...(h.active.document as object), description: 'newest' },
    });
    resolve!({ kind: 'page', sourceId: 'native-page', body: page });
    expect(((await pending) as { document: Record<string, unknown> }).document.description).toBe(
      'newest',
    );
    h.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }) as never,
    );
    const switched = h.bindings[IDS.current]!({ fileId: 'workspace-page' });
    await vi.waitFor(() => expect(h.request).toHaveBeenCalledTimes(2));
    h.setActive({ ...h.active, activation: 3 });
    resolve!({ kind: 'page', sourceId: 'native-page', body: page });
    await expect(switched).rejects.toThrow('当前文件已切换');
  });

  it('queries history using the actual native ID and forwards only fixed commit facts', async () => {
    const h = harness();
    expect(await h.bindings[IDS.history]!({ fileId: 'workspace-page' })).toMatchObject({
      fileId: 'workspace-page',
      commits: [],
    });
    expect(h.request).toHaveBeenLastCalledWith('/app/git/A/object-history', {
      query: { kind: 'page', sourceId: 'native-page', limit: 30 },
    });
  });

  it('requires explicit confirmation and current native/body CAS before a local replacement', async () => {
    const h = harness();
    await expect(
      h.bindings[IDS.replace]!({
        fileId: 'workspace-page',
        content: JSON.stringify(page),
        confirmed: false,
      }),
    ).rejects.toThrow('明确确认');
    expect(h.request).not.toHaveBeenCalled();
    const current = (await h.bindings[IDS.current]!({ fileId: 'workspace-page' })) as {
      content: string;
    };
    h.setActive({
      ...h.active,
      document: { ...(h.active.document as object), description: 'changed after confirmation' },
    });
    await expect(
      h.bindings[IDS.replace]!({
        fileId: 'workspace-page',
        expectedContent: current.content,
        content: JSON.stringify(page),
        confirmed: true,
      }),
    ).rejects.toThrow('当前正文已变化');
    expect(h.replaceDocument).not.toHaveBeenCalled();
  });

  it('rechecks a live write freeze that starts while the native read is in flight', async () => {
    const h = harness();
    const current = (await h.bindings[IDS.current]!({ fileId: 'workspace-page' })) as {
      content: string;
    };
    let resolve: ((value: unknown) => void) | undefined;
    h.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const pending = h.bindings[IDS.replace]!({
      fileId: 'workspace-page',
      expectedContent: current.content,
      content: JSON.stringify(page),
      confirmed: true,
    });
    await vi.waitFor(() => expect(resolve).toBeTypeOf('function'));
    h.setActive({ ...h.active, readOnlyReason: 'replacement frozen' });
    resolve!({ kind: 'page', sourceId: 'native-page', state: 'DRAFT', body: page });
    await expect(pending).rejects.toThrow('replacement frozen');
    expect(h.replaceDocument).not.toHaveBeenCalled();
  });

  it('imports foreign page content into current identity and keeps original script strings', async () => {
    const h = harness();
    const current = (await h.bindings[IDS.current]!({ fileId: 'workspace-page' })) as {
      content: string;
    };
    const foreign = {
      ...page,
      pageId: 'foreign-page',
      pageName: 'Foreign',
      applicationId: 'B',
      topUnit: 'tenant-B',
      moduleId: 'module-B',
      sourceId: 'foreign-source',
      pageDefinition: JSON.stringify({
        id: 'foreign',
        applicationId: 'B',
        sourceId: 'foreign-source',
        body: { id: 'foreign-root', component: 'Container', props: { script }, children: [] },
      }),
    };
    await expect(
      h.bindings[IDS.replace]!({
        fileId: 'workspace-page',
        expectedContent: current.content,
        content: JSON.stringify(foreign),
        confirmed: true,
      }),
    ).resolves.toEqual({ applied: true, fileId: 'workspace-page' });
    expect(h.replaceDocument).toHaveBeenCalledOnce();
    expect(h.replaceDocument.mock.calls[0]![2]).toMatchObject({
      id: 'native-page',
      name: 'Current page',
      body: { id: 'foreign-root', props: { script } },
    });
    expect(h.replaceDocument.mock.calls[0]![2]).not.toHaveProperty('sourceId');
    expect(h.replaceDocument.mock.calls[0]![2]).not.toHaveProperty('applicationId');
    expect(
      h.request.mock.calls.every((call) => !call[1] || !('method' in (call[1] as object))),
    ).toBe(true);
  });

  it('keeps reads available under write protection and refuses to apply', async () => {
    const h = harness();
    h.setActive({ ...h.active, readOnlyReason: 'generation changed' });
    const current = (await h.bindings[IDS.current]!({ fileId: 'workspace-page' })) as {
      content: string;
    };
    await expect(
      h.bindings[IDS.replace]!({
        fileId: 'workspace-page',
        expectedContent: current.content,
        content: JSON.stringify(page),
        confirmed: true,
      }),
    ).rejects.toThrow('generation changed');
    expect(h.replaceDocument).not.toHaveBeenCalled();
  });

  it('rejects cross project identity and wrong object types before any replacement', async () => {
    const h = harness();
    h.request.mockResolvedValueOnce({
      kind: 'page',
      sourceId: 'native-page',
      body: { ...page, applicationId: 'other' },
    });
    await expect(h.bindings[IDS.current]!({ fileId: 'workspace-page' })).rejects.toThrow(
      '不属于当前项目',
    );
    await expect(
      h.bindings[IDS.preview]!({
        fileId: 'workspace-page',
        content: JSON.stringify({ type: 'api-gateway', nodes: [], edges: [] }),
      }),
    ).rejects.toThrow('原生单文件');
    expect(h.replaceDocument).not.toHaveBeenCalled();
  });

  it('downloads a new unsaved file and reports empty Git history without any HTTP or draft creation', async () => {
    const h = harness();
    h.setNativeId(undefined);
    const current = (await h.bindings[IDS.current]!({ fileId: 'workspace-page' })) as {
      content: string;
    };
    expect(JSON.parse(current.content)).toMatchObject({
      pageId: 'workspace-page',
      sourceId: 'workspace-page',
      applicationId: 'A',
    });
    expect(await h.bindings[IDS.history]!({ fileId: 'workspace-page' })).toMatchObject({
      head: null,
      commits: [],
    });
    expect(h.request).not.toHaveBeenCalled();
  });

  it('uses an authorized published native BODY when no draft exists and overlays current memory only', async () => {
    const h = harness();
    h.request.mockResolvedValueOnce({
      kind: 'page',
      sourceId: 'native-page',
      state: 'PUBLISHED',
      body: { ...page, publishTime: 1234 },
    });
    h.setActive({
      ...h.active,
      document: { ...(h.active.document as object), description: 'unsaved published file edit' },
    });
    const current = (await h.bindings[IDS.current]!({ fileId: 'workspace-page' })) as {
      content: string;
    };
    expect(JSON.parse(current.content)).toMatchObject({
      pageId: 'native-page',
      publishTime: 1234,
      pageDefinition: { description: 'unsaved published file edit' },
    });
    expect(h.request).toHaveBeenCalledOnce();
    expect(h.replaceDocument).not.toHaveBeenCalled();
  });

  it('keeps API and flow JSON script strings opaque through native decoding and unchanged export', () => {
    const api = {
      optApiId: 'api-A',
      optName: 'API',
      applicationId: 'A',
      moduleId: 'module-A',
      dataOptDescJson: {
        type: 'api-gateway',
        id: 'api-A',
        name: 'API',
        nodes: [
          {
            id: 'script',
            kind: 'script',
            label: 'script',
            position: { x: 0, y: 0 },
            config: { script },
          },
        ],
        edges: [],
      },
      extProps: { template: script },
      schemaProps: {},
    };
    const apiDocument = fileVersionToDocument('api', api);
    expect(currentFileVersionNative('api', api, apiDocument, 'api-A')).toEqual({
      ...api,
      sourceId: 'api-A',
    });
    const flow = {
      flowCode: 'flow-A',
      flowName: 'Flow',
      applicationId: 'A',
      moduleId: 'module-A',
      flowJsonDesc: {
        nodeList: [
          { nodeId: 'node-A', nodeType: 'A', nodeName: 'Begin', optParam: { template: script } },
        ],
        transList: [],
      },
    };
    const flowDocument = fileVersionToDocument('flow', flow);
    expect(currentFileVersionNative('flow', flow, flowDocument, 'flow-A')).toEqual({
      ...flow,
      sourceId: 'flow-A',
    });
  });

  it('retains unknown flow kinds for the shared report and rejects only lossy native conversion', () => {
    const unrepresentable = { flowJsonDesc: { nodeList: [{}], transList: [] } };
    const original = structuredClone(unrepresentable);
    expect(() => fileVersionToDocument('flow', unrepresentable)).toThrow(
      'FLOW_NATIVE_GRAPH_UNSUPPORTED',
    );
    expect(unrepresentable).toEqual(original);

    const source = {
      flowJsonDesc: { nodeList: [{ nodeId: 'n', nodeType: 'UNKNOWN' }], transList: [] },
    };
    const decoded = fileVersionToDocument('flow', source);
    expect(decoded).toMatchObject({ nodes: [{ id: 'n', type: 'UNKNOWN' }] });
    expect(validateDocument({ kind: 'flow', content: decoded })).toContainEqual(
      expect.objectContaining({ target: expect.objectContaining({ path: '/nodes/0/type' }) }),
    );
    expect(source.flowJsonDesc.nodeList).toEqual([{ nodeId: 'n', nodeType: 'UNKNOWN' }]);

    const api = { dataOptDescJson: { nodes: [{}], edges: [] } };
    expect(() => fileVersionToDocument('api', api)).toThrow('GATEWAY_NATIVE_NODE_UNSUPPORTED');
    expect(api).toEqual({ dataOptDescJson: { nodes: [{}], edges: [] } });
  });

  it('decodes unfinished graphs without imposing runnable or reference-closure rules', () => {
    expect(
      fileVersionToDocument('flow', { flowJsonDesc: { nodeList: [], transList: [] } }),
    ).toMatchObject({ nodes: [], edges: [] });
    expect(
      fileVersionToDocument('api', {
        dataOptDescJson: {
          type: 'api-gateway',
          nodes: [],
          edges: [{ id: 'e', source: 'missing-source', target: 'missing-target' }],
        },
      }),
    ).toMatchObject({
      nodes: [],
      edges: [{ id: 'e', source: 'missing-source', target: 'missing-target' }],
    });
  });

  it('keeps target flow identity, draft version, audit and current context on foreign flow import', async () => {
    const raw = {
      flowCode: 'flow-target',
      flowClass: 'R',
      flowName: 'Current flow',
      applicationId: 'A',
      moduleId: 'module-A',
      sourceId: 'origin-A',
      flowVersion: 0,
      flowState: 'A',
      flowPublishTime: 1234,
      flowJsonDesc: {
        nodeList: [
          {
            nodeId: 'n',
            nodeType: 'A',
            nodeName: 'Begin',
            flowCode: 'flow-target',
            flowVersion: 0,
          },
        ],
        transList: [],
        attrs: { moduleId: 'module-A' },
        stages: [{ stageCode: 'stage-A', stageName: 'Current stage' }],
        roles: [{ roleCode: 'role-A' }],
        variables: [],
        organizes: [],
      },
    };
    const document = fileVersionToDocument('flow', raw);
    const request = vi.fn(async () => ({
      kind: 'flow',
      sourceId: 'flow-target',
      state: 'DRAFT',
      body: raw,
    }));
    const replaceDocument = vi.fn<
      (fileId: string, expected: string, content: FileContent) => Promise<void>
    >(async () => undefined);
    const bindings = createFileVersionCommandBindings({
      client: { request } as unknown as LocodeApiClient,
      applicationId: 'A',
      getActiveDocument: () => ({
        fileId: 'flow-workspace',
        fileType: 'flow',
        fileName: 'Current flow',
        activation: 1,
        document,
      }),
      getActiveFile: () => ({
        fileId: 'flow-workspace',
        fileType: 'flow',
        fileName: 'Current flow',
        activation: 1,
      }),
      resolveFileIdentity: async () => ({ nativeId: 'flow-target' }),
      replaceDocument,
    });
    const current = (await bindings[IDS.current]!({ fileId: 'flow-workspace' })) as {
      content: string;
    };
    const foreign = {
      ...raw,
      flowClass: 'A',
      flowCode: 'foreign-flow',
      applicationId: 'B',
      moduleId: 'module-B',
      sourceId: 'foreign-origin',
      flowVersion: 8,
      flowState: 'E',
      flowPublishTime: 9999,
      flowJsonDesc: {
        ...raw.flowJsonDesc,
        attrs: {
          moduleId: 'module-B',
          flowClass: 'A',
          flowCode: 'foreign-flow',
          flowVersion: 8,
          sourceId: 'foreign-origin',
          lastUpdateTime: 9999,
          flowPublishTime: 9999,
        },
        nodeList: [
          {
            nodeId: 'foreign-n',
            nodeType: 'A',
            nodeName: 'Begin',
            flowCode: 'foreign-flow',
            flowVersion: 8,
          },
        ],
        stages: [{ stageCode: 'foreign-stage', stageName: 'Untrusted' }],
        roles: [{ roleCode: 'foreign-role' }],
      },
    };
    await bindings[IDS.replace]!({
      fileId: 'flow-workspace',
      expectedContent: current.content,
      content: JSON.stringify(foreign),
      confirmed: true,
    });
    const applied = replaceDocument.mock.calls[0]![2] as Record<string, unknown>;
    expect(applied).toMatchObject({
      id: 'flow-target',
      attrs: { moduleId: 'module-A', flowClass: 'A' },
      stages: raw.flowJsonDesc.stages,
      roles: raw.flowJsonDesc.roles,
    });
    expect(applied.attrs).toHaveProperty('flowCode', 'flow-target');
    expect(applied.attrs).not.toHaveProperty('flowVersion');
    expect(applied.attrs).not.toHaveProperty('sourceId');
    expect(applied.attrs).not.toHaveProperty('lastUpdateTime');
    expect(applied.attrs).not.toHaveProperty('flowPublishTime');
    const encoded = currentFileVersionNative('flow', raw, applied, 'flow-target');
    expect(encoded).toMatchObject({
      flowCode: 'flow-target',
      flowClass: 'R',
      sourceId: 'origin-A',
      moduleId: 'module-A',
      applicationId: 'A',
      flowVersion: 0,
      flowState: 'A',
      flowPublishTime: 1234,
    });
    const definition = encoded.flowJsonDesc as { nodeList: Record<string, unknown>[] };
    expect(definition.nodeList[0]).not.toHaveProperty('flowCode');
    expect(definition.nodeList[0]).not.toHaveProperty('flowVersion');
    expect(encoded.nodeList).toMatchObject([
      { nodeId: 'foreign-n', flowCode: 'flow-target', flowVersion: 0 },
    ]);
  });

  it('projects only declared flow contexts for native/current and historical downloads', async () => {
    const raw = {
      flowCode: 'flow-target',
      sourceId: 'flow-origin',
      flowVersion: 0,
      applicationId: 'A',
      stages: [{ stageCode: 'module-stage' }],
      flowJsonDesc: {
        nodeList: [
          { nodeId: 'start', nodeType: 'A', optParam: { script, variables: ['opaque field'] } },
        ],
        transList: [],
        variables: [{ varName: 'module-variable' }],
        stages: [{ stageCode: 'module-stage' }],
        roles: [{ roleCode: 'module-role' }],
        organizes: [{ roleCode: 'module-organize' }],
        customDefinition: { roles: ['opaque definition'] },
      },
      customNative: { stages: ['opaque native'] },
    };
    const projected = projectFileVersionDefinition('flow', raw);
    expect(projected).not.toHaveProperty('stages');
    for (const key of ['variables', 'stages', 'roles', 'organizes'])
      expect(projected.flowJsonDesc).not.toHaveProperty(key);
    expect(projected).toMatchObject({
      customNative: raw.customNative,
      flowJsonDesc: {
        customDefinition: raw.flowJsonDesc.customDefinition,
        nodeList: raw.flowJsonDesc.nodeList,
      },
    });
    expect(raw.flowJsonDesc.variables).toHaveLength(1);
    const bindings = createFileVersionCommandBindings({
      client: {
        request: vi.fn(async () => ({ kind: 'flow', sourceId: 'flow-target', body: raw })),
      } as unknown as LocodeApiClient,
      applicationId: 'A',
      getActiveDocument: () => ({
        fileId: 'flow-workspace',
        fileType: 'flow',
        fileName: 'Flow',
        activation: 1,
        document: fileVersionToDocument('flow', raw),
      }),
      getActiveFile: () => ({
        fileId: 'flow-workspace',
        fileType: 'flow',
        fileName: 'Flow',
        activation: 1,
      }),
      resolveFileIdentity: async () => ({ nativeId: 'flow-target' }),
      replaceDocument: vi.fn(async () => undefined),
    });
    const current = (await bindings[IDS.current]!({ fileId: 'flow-workspace' })) as {
      content: string;
    };
    const historical = (await bindings[IDS.preview]!({
      fileId: 'flow-workspace',
      content: JSON.stringify(raw),
    })) as { content: string };
    expect(JSON.parse(current.content)).toEqual(JSON.parse(historical.content));
    expect(historical.content).toContain('\n\t"flowCode":"flow-target",\n');
    expect(JSON.parse(historical.content).flowJsonDesc.nodeList[0].optParam.script).toBe(script);
    const column = projectFileVersionDefinition('flow', {
      ...raw,
      flowJsonDesc: JSON.stringify(raw.flowJsonDesc),
    });
    expect(typeof column.flowJsonDesc).toBe('string');
    expect(JSON.parse(column.flowJsonDesc as string)).not.toHaveProperty('variables');
    expect(projectFileVersionDefinition('page', page)).toEqual(page);
  });

  it('keeps target API source identity, module and native publication metadata while importing content', async () => {
    const raw = {
      optApiId: 'api-A',
      optName: 'Current API',
      applicationId: 'A',
      moduleId: 'module-A',
      sourceId: 'origin-A',
      status: 'draft',
      publishTime: 1234,
      dataOptDescJson: {
        id: 'api-A',
        name: 'Current API',
        type: 'api-gateway',
        nodes: [],
        edges: [],
      },
      extProps: {},
      schemaProps: {},
    };
    const document = fileVersionToDocument('api', raw);
    const replaceDocument = vi.fn<
      (fileId: string, expected: string, content: FileContent) => Promise<void>
    >(async () => undefined);
    const bindings = createFileVersionCommandBindings({
      client: {
        request: vi.fn(async () => ({ kind: 'api', sourceId: 'api-A', state: 'DRAFT', body: raw })),
      } as unknown as LocodeApiClient,
      applicationId: 'A',
      getActiveDocument: () => ({
        fileId: 'api-workspace',
        fileType: 'api',
        fileName: 'Current API',
        activation: 1,
        document,
      }),
      getActiveFile: () => ({
        fileId: 'api-workspace',
        fileType: 'api',
        fileName: 'Current API',
        activation: 1,
      }),
      resolveFileIdentity: async () => ({ nativeId: 'api-A' }),
      replaceDocument,
    });
    const current = (await bindings[IDS.current]!({ fileId: 'api-workspace' })) as {
      content: string;
    };
    const imported = {
      id: 'foreign-API',
      name: 'Foreign',
      type: 'api-gateway',
      applicationId: 'B',
      sourceId: 'foreign-origin',
      meta: {
        moduleId: 'module-B',
        routeUrl: '/imported',
        taskType: 'G',
        sourceId: 'foreign-origin',
        applicationId: 'B',
      },
      nodes: [
        {
          id: 'script',
          kind: 'script',
          label: 'Imported',
          position: { x: 0, y: 0 },
          config: { script },
        },
      ],
      edges: [],
    };
    await bindings[IDS.replace]!({
      fileId: 'api-workspace',
      expectedContent: current.content,
      content: JSON.stringify({
        ...raw,
        optApiId: imported.id,
        optName: imported.name,
        routeUrl: '/imported',
        dataOptDescJson: imported,
        schemaProps: { gatewayEditorDocument: imported },
      }),
      confirmed: true,
    });
    const applied = replaceDocument.mock.calls[0]![2] as Record<string, unknown>;
    expect(applied).toMatchObject({
      id: 'api-A',
      name: 'Current API',
      meta: { moduleId: 'module-A', routeUrl: '/imported' },
    });
    expect(applied.meta).not.toHaveProperty('sourceId');
    expect(applied.meta).not.toHaveProperty('applicationId');
    expect(currentFileVersionNative('api', raw, applied, 'api-A')).toMatchObject({
      optApiId: 'api-A',
      sourceId: 'origin-A',
      applicationId: 'A',
      moduleId: 'module-A',
      publishTime: 1234,
      status: 'draft',
    });
  });
});

describe('flow version payload authority', () => {
  const doc = () => ({
    id: 'native-flow',
    name: 'Name',
    type: 'workflow-flow',
    attrs: {},
    nodes: [
      { id: 's', type: 'start', x: 0, y: 0, properties: {} },
      { id: 'e', type: 'end', x: 200, y: 200, properties: {} },
    ],
    edges: [{ id: 't', startNodeId: 's', endNodeId: 'e', properties: {} }],
  });
  const native = {
    flowCode: 'native-flow',
    flowName: 'Name',
    flowVersion: 0,
    moduleId: 'actual-owner',
    flowJsonDesc: {
      nodeList: [
        { nodeId: 's', nodeType: 'A', iconPos: { x: 0, y: 0 } },
        { nodeId: 'e', nodeType: 'F', iconPos: { x: 200, y: 200 } },
      ],
      transList: [{ transId: 't', startNodeId: 's', endNodeId: 'e' }],
    },
    nodeList: [],
    transList: [],
  };
  it('uses the already read native owner for a document omitting its optional owner', () => {
    const payload = currentFileVersionNative('flow', native, doc(), 'native-flow');
    expect(payload.moduleId).toBe('actual-owner');
    expect(payload.flowName).toBe('Name');
  });
  it('rejects conflicting authored owner/name before producing a write payload', () => {
    expect(() =>
      currentFileVersionNative(
        'flow',
        native,
        { ...doc(), attrs: { moduleId: 'other-owner' } },
        'native-flow',
      ),
    ).toThrow('/attrs/moduleId');
    expect(() =>
      currentFileVersionNative(
        'flow',
        native,
        { ...doc(), attrs: { flowName: 'Other' } },
        'native-flow',
      ),
    ).toThrow('/attrs/flowName');
  });
});

describe('document file versions', () => {
  const identity = {
    docId: 'doc-A',
    docName: 'Current document',
    applicationId: 'A',
    moduleId: 'module-A',
    topUnit: 'tenant-A',
    creator: 'owner-A',
  };
  function documentHarness(
    fileType: ActiveFileVersionDocument['fileType'],
    native: Record<string, unknown>,
  ) {
    let active: ActiveFileVersionDocument = {
      fileId: 'workspace-doc',
      fileType,
      fileName: 'Current document',
      activation: 1,
      document: fileVersionToDocument('document', native, fileType),
    };
    let nativeId: string | undefined = 'doc-A';
    const request = vi.fn(async () => ({
      kind: 'document',
      sourceId: 'doc-A',
      body: {
        ...native,
        docContent:
          native.docType === 'plan' || native.docType === 'requirement'
            ? native.docContent
            : native.docContent === null
              ? null
              : JSON.stringify(native.docContent),
      },
    }));
    const replaceDocument = vi.fn<
      (fileId: string, expected: string, content: FileContent) => Promise<void>
    >(async () => undefined);
    const bindings = createFileVersionCommandBindings({
      client: { request } as unknown as LocodeApiClient,
      applicationId: 'A',
      getActiveDocument: () => active,
      getActiveFile: () => active,
      resolveFileIdentity: async () => ({ nativeId, docType: native.docType as string }),
      replaceDocument,
    });
    return {
      bindings,
      request,
      replaceDocument,
      setDocument: (document: FileContent) => {
        active = { ...active, document };
      },
      setNativeId: (value?: string) => {
        nativeId = value;
      },
    };
  }

  it('exports latest Markdown verbatim and imports JSON-looking Markdown as text while preserving plan type', async () => {
    const native = { ...identity, docType: 'plan', docContent: '# Saved plan\r\n' };
    const h = documentHarness('md', native);
    const markdown = '{"docContent":"this is Markdown, not an envelope"}\n';
    h.setDocument(markdown);
    const current = (await h.bindings[IDS.current]!({ fileId: 'workspace-doc' })) as {
      content: string;
      docType: string;
    };
    expect(current).toMatchObject({ content: markdown, docType: 'plan' });
    expect(h.request).toHaveBeenCalledWith('/app/git/A/object-current', {
      query: { kind: 'document', sourceId: 'doc-A' },
    });
    const preview = await h.bindings[IDS.preview]!({
      fileId: 'workspace-doc',
      content: markdown,
      format: 'markdown',
      forReplacement: true,
    });
    expect(preview).toEqual({ document: markdown, content: markdown });
    await h.bindings[IDS.replace]!({
      fileId: 'workspace-doc',
      expectedContent: current.content,
      content: '',
      format: 'markdown',
      confirmed: true,
    });
    expect(h.replaceDocument).toHaveBeenCalledWith('workspace-doc', JSON.stringify(markdown), '');
    expect(native.docType).toBe('plan');
  });

  it('decodes Markdown from native Git bodies without rewriting text and rejects a changed working body', async () => {
    const native = { ...identity, docType: 'requirement', docContent: '# Requirement\n\n' };
    const h = documentHarness('md', native);
    const preview = await h.bindings[IDS.preview]!({
      fileId: 'workspace-doc',
      content: JSON.stringify(native),
      format: 'native',
    });
    expect(preview).toEqual({ document: native.docContent, content: native.docContent });
    const current = (await h.bindings[IDS.current]!({ fileId: 'workspace-doc' })) as {
      content: string;
    };
    h.setDocument('changed');
    await expect(
      h.bindings[IDS.replace]!({
        fileId: 'workspace-doc',
        expectedContent: current.content,
        content: native.docContent,
        format: 'markdown',
        confirmed: true,
      }),
    ).rejects.toThrow('当前正文已变化');
    expect(h.replaceDocument).not.toHaveBeenCalled();
  });

  it('exports new unsaved plan text and empty history without creating a remote draft', async () => {
    const h = documentHarness('md', { ...identity, docType: 'plan', docContent: 'Unsaved plan' });
    h.setNativeId(undefined);
    expect(await h.bindings[IDS.current]!({ fileId: 'workspace-doc' })).toMatchObject({
      content: 'Unsaved plan',
      docType: 'plan',
    });
    expect(await h.bindings[IDS.history]!({ fileId: 'workspace-doc' })).toMatchObject({
      commits: [],
    });
    expect(h.request).not.toHaveBeenCalled();
  });

  it('uses native envelopes for generic JSON objects and arrays and removes toolbar JSON input', async () => {
    const native = { ...identity, docType: 'json', docContent: [{ script }] };
    const h = documentHarness('document', native);
    const current = (await h.bindings[IDS.current]!({ fileId: 'workspace-doc' })) as {
      content: string;
    };
    expect(JSON.parse(current.content)).toMatchObject({
      ...identity,
      docType: 'json',
      docContent: [{ script }],
    });
    await expect(
      h.bindings[IDS.preview]!({ fileId: 'workspace-doc', content: JSON.stringify({ nodes: [] }) }),
    ).rejects.toThrow('原生单文件');
    await h.bindings[IDS.replace]!({
      fileId: 'workspace-doc',
      expectedContent: current.content,
      content: JSON.stringify({
        ...native,
        docId: 'foreign',
        applicationId: 'B',
        docContent: { script },
      }),
      confirmed: true,
    });
    expect(h.replaceDocument.mock.calls[0]![2]).toEqual({ script });
  });

  it('converts only the current database text column into an embedded archive JSON value', async () => {
    const body = { nested: { text: '{"keep":"literal"}', script }, values: [null, true, 3] };
    const native = { ...identity, docType: 'json', docContent: body };
    const h = documentHarness('document', native);
    const current = (await h.bindings[IDS.current]!({ fileId: 'workspace-doc' })) as {
      content: string;
    };
    expect(JSON.parse(current.content).docContent).toEqual(body);
    expect(current.content).toContain('\n\t"docContent":{\n');
    expect(current.content).not.toContain('"docContent":"{');
    expect(native.docContent).toEqual(body);
    expect(h.replaceDocument).not.toHaveBeenCalled();
    const preview = (await h.bindings[IDS.preview]!({
      fileId: 'workspace-doc',
      content: current.content,
      format: 'native',
    })) as { document: unknown; content: string };
    expect(preview.document).toEqual(body);
    expect(JSON.parse(preview.content).docContent.nested.text).toBe('{"keep":"literal"}');
    await h.bindings[IDS.replace]!({
      fileId: 'workspace-doc',
      expectedContent: current.content,
      content: preview.content,
      format: 'native',
      confirmed: true,
    });
    expect(h.replaceDocument.mock.calls[0]![2]).toEqual(body);
  });

  it.each([null, false, 37, '{"literal":"JSON-looking string"}'])(
    'previews archived JSON scalar %j directly without reparsing it as database text',
    async (value) => {
      const h = documentHarness('document', { ...identity, docType: 'json', docContent: {} });
      const preview = (await h.bindings[IDS.preview]!({
        fileId: 'workspace-doc',
        content: JSON.stringify({ ...identity, docType: 'json', docContent: value }),
        format: 'native',
      })) as { document: unknown; content: string };
      expect(preview.document).toEqual(value);
      expect(JSON.parse(preview.content).docContent).toEqual(value);
      expect(h.request).not.toHaveBeenCalled();
      expect(h.replaceDocument).not.toHaveBeenCalled();
    },
  );

  it('rejects an embedded object at the database text boundary instead of accepting a second contract', async () => {
    const native = { ...identity, docType: 'json', docContent: {} };
    const h = documentHarness('document', native);
    h.request.mockResolvedValueOnce({ kind: 'document', sourceId: 'doc-A', body: native });
    await expect(h.bindings[IDS.current]!({ fileId: 'workspace-doc' })).rejects.toThrow(
      '当前文档正文必须使用数据库 JSON 文本合同',
    );
  });

  it('normalizes database designs while retaining target graph/document identity', async () => {
    const body = {
      type: 'database-er-module-table-design',
      format: 'unified',
      version: 2,
      resources: [],
      tables: [],
      graph: {
        id: 'db-A',
        name: 'Current model',
        tableIds: [],
        tables: [],
        relations: [],
        groups: [],
      },
    };
    const native = { ...identity, docType: 'tableDesign', docContent: body };
    const h = documentHarness('db', native);
    const current = (await h.bindings[IDS.current]!({ fileId: 'workspace-doc' })) as {
      content: string;
    };
    await h.bindings[IDS.replace]!({
      fileId: 'workspace-doc',
      expectedContent: current.content,
      content: JSON.stringify({
        ...native,
        docId: 'foreign',
        docContent: {
          ...body,
          docId: 'foreign',
          graph: { ...body.graph, id: 'db-B', name: 'Foreign' },
        },
      }),
      confirmed: true,
    });
    expect(h.replaceDocument.mock.calls[0]![2]).toMatchObject({
      id: 'db-A',
      name: 'Current model',
      docId: 'doc-A',
      nodes: [],
      edges: [],
    });
    const applied = h.replaceDocument.mock.calls[0]![2];
    const exported = currentFileVersionNative('document', native, applied, 'doc-A');
    expect(exported.docContent).toMatchObject({ graph: { id: 'db-A', name: 'Current model' } });
  });

  it('preserves ontology scope, semantic identity, group and current revision and discards foreign review receipts', async () => {
    const body = {
      $schema: 'locode.business-ontology/v1',
      ontologyId: 'model-A',
      displayName: 'Current model',
      scope: { applicationId: 'A', moduleId: 'module-A', topUnit: 'tenant-A' },
      version: { number: 4, state: 'draft', baseVersion: 3 },
      'x-ontology-group': 'group-A',
      objects: [],
      links: [],
      actions: [],
      'x-design-review': { reviewId: 'current' },
    };
    const native = { ...identity, docType: 'ontology', docContent: body };
    const h = documentHarness('ontology', native);
    const current = (await h.bindings[IDS.current]!({ fileId: 'workspace-doc' })) as {
      content: string;
    };
    const foreign = {
      ...native,
      docId: 'foreign',
      docName: 'Foreign',
      applicationId: 'B',
      moduleId: 'module-B',
      docContent: {
        ...body,
        ontologyId: 'model-B',
        displayName: 'Foreign',
        scope: { applicationId: 'B', moduleId: 'module-B' },
        version: { number: 99, state: 'published' },
        'x-ontology-group': 'group-B',
        objects: [{ id: 'imported', displayName: 'Imported' }],
        'x-design-review': { reviewId: 'foreign' },
      },
    };
    const preview = (await h.bindings[IDS.preview]!({
      fileId: 'workspace-doc',
      content: JSON.stringify(foreign),
      forReplacement: true,
    })) as { content: string; document: Record<string, unknown> };
    expect(preview.document).toMatchObject({
      ontologyId: 'model-A',
      displayName: 'Current model',
      scope: body.scope,
      version: body.version,
      'x-ontology-group': 'group-A',
      objects: foreign.docContent.objects,
    });
    expect(JSON.parse(preview.content)).toMatchObject({
      ...identity,
      docContent: { ontologyId: 'model-A' },
    });
    await h.bindings[IDS.replace]!({
      fileId: 'workspace-doc',
      expectedContent: current.content,
      content: preview.content,
      confirmed: true,
    });
    const applied = h.replaceDocument.mock.calls[0]![2] as Record<string, unknown>;
    expect(applied).not.toHaveProperty('x-design-review');
    expect(applied).toMatchObject({ scope: body.scope, version: body.version });
  });

  it('rejects unrelated or malformed document payloads instead of manufacturing blank models', () => {
    expect(() =>
      fileVersionToDocument(
        'document',
        { ...identity, docType: 'ontology', docContent: {} },
        'ontology',
      ),
    ).toThrow('本体 JSON');
    expect(() =>
      fileVersionToDocument(
        'document',
        { ...identity, docType: 'requirement', docContent: '# Text' },
        'db',
      ),
    ).toThrow('文档类型');
    expect(() =>
      fileVersionToDocument(
        'document',
        { ...identity, docType: 'tableDesign', docContent: { nodes: [] } },
        'db',
      ),
    ).toThrow('数据库模型');
  });
});

it('retains opaque API schemaProps siblings when live graph changes', () => {
  const raw = {
    optApiId: 'api-A',
    applicationId: 'A',
    optName: 'API',
    dataOptDescJson: { type: 'api-gateway', id: 'api-A', name: 'API', nodes: [], edges: [] },
    schemaProps: { dde: { script }, extensionOwnedByAnotherFeature: { optional: null } },
    extProps: {},
  };
  const doc = fileVersionToDocument('api', raw);
  const result = currentFileVersionNative(
    'api',
    raw,
    {
      ...doc,
      nodes: [
        { id: 'n', kind: 'script', label: 'Script', position: { x: 0, y: 0 }, config: { script } },
      ],
    },
    'api-A',
  );
  expect(result.schemaProps).toMatchObject({
    dde: raw.schemaProps.dde,
    extensionOwnedByAnotherFeature: raw.schemaProps.extensionOwnedByAnotherFeature,
    gatewayEditorDocument: { nodes: [{ id: 'n' }] },
  });
});
