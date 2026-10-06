import { describe, expect, it, vi } from 'vitest';
import { getApiDocCallPath, parseApiDocView } from './api-doc-view';
import { type ApplicationSwaggerClient, loadApplicationSwaggerGroups } from './application-swagger';

function view(id = 'api-1', fields: Record<string, unknown> = {}) {
  return {
    optApiId: id,
    optName: `接口 ${id}`,
    optDesc: '正式接口说明',
    applicationId: 'app-1',
    applicationName: '测试应用',
    moduleId: 'module-1',
    moduleName: '正式模块',
    taskType: 'G',
    httpMethod: 'GET',
    routeUrl: null,
    gatewayUrl: null,
    runUrl: `/dde/run/${id}`,
    parameters: [],
    requestBody: null,
    responses: [],
    fakeData: null,
    warnings: [],
    ...fields,
  };
}
function directory(ids: string[]) {
  return {
    application: { applicationId: 'app-1' },
    modules: [{ moduleId: 'module-1', moduleName: '目录模块', apis: ids.map((id) => view(id)) }],
    apiCount: ids.length,
  };
}
function fileTree(ids: string[]) {
  return {
    version: 1,
    applicationId: 'app-1',
    nodes: [
      { id: 'folder', type: 'directory', name: '业务目录', parentId: null },
      ...ids.map((id) => ({
        id: `local-${id}`,
        remoteId: id,
        type: 'file',
        fileType: 'api',
        name: id,
        parentId: 'folder',
      })),
    ],
  };
}
function fixture(
  ids: string[],
  getDetail: (id: string) => unknown | Promise<unknown> = (id) => view(id),
  tree: unknown = fileTree(ids),
) {
  const request = vi.fn(async (path: string): Promise<unknown> => {
    if (path === '/app/workspace/app-1/snapshot') {
      if (tree instanceof Error) throw tree;
      return { applicationId: 'app-1', fileTree: tree };
    }
    if (path === '/dde/meta/applications/app-1/doc') return directory(ids);
    if (path.startsWith('/dde/meta/')) return getDetail(path.slice('/dde/meta/'.length));
    throw new Error(`Unexpected request: ${path}`);
  });
  return { request, client: { request: request as ApplicationSwaggerClient['request'] } };
}

describe('current API metadata documentation', () => {
  it('reads formal IDs and current metadata, not draft-only files or static snapshots', async () => {
    const f = fixture(
      ['api-1'],
      () =>
        view('api-1', {
          optName: '最新接口名称',
          optDesc: '最新接口说明',
          extProps: { swagger: { spec: { paths: { '/stale': {} } } } },
        }),
      fileTree(['api-1', 'draft-only']),
    );
    const result = await loadApplicationSwaggerGroups(f.client, 'app-1');
    expect(result).toMatchObject({ totalApiCount: 1, swaggerApiCount: 1, failedApiCount: 0 });
    expect(result.groups[0]?.folderPath).toBe('业务目录');
    expect(result.groups[0]?.apis[0]?.name).toBe('最新接口名称');
    expect(result.groups[0]?.apis[0]?.document.optDesc).toBe('最新接口说明');
    expect(JSON.stringify(result)).not.toContain('/stale');
    expect(f.request.mock.calls.map(([path]) => path)).toEqual([
      '/app/workspace/app-1/snapshot',
      '/dde/meta/applications/app-1/doc',
      '/dde/meta/api-1',
    ]);
  });

  it('reloads current metadata instead of reusing a prior directory or document', async () => {
    let name = '修订一';
    const f = fixture(['api-1'], () => view('api-1', { optName: name }));
    expect((await loadApplicationSwaggerGroups(f.client, 'app-1')).groups[0]?.apis[0]?.name).toBe(
      '修订一',
    );
    name = '修订二';
    expect((await loadApplicationSwaggerGroups(f.client, 'app-1')).groups[0]?.apis[0]?.name).toBe(
      '修订二',
    );
    expect(f.request.mock.calls.filter(([path]) => path === '/dde/meta/api-1')).toHaveLength(2);
  });

  it('groups by formal module when the optional workspace tree fails', async () => {
    const f = fixture(['api-1'], undefined, new Error('tree unavailable'));
    const result = await loadApplicationSwaggerGroups(f.client, 'app-1');
    expect(result.groups[0]?.folderPath).toBe('正式模块');
    expect(result.warnings).toContain('文件树读取失败，接口按正式元数据中的模块分组');
    expect(result.failedApiCount).toBe(0);
  });

  it.each([
    { applicationId: 'foreign', fileTree: fileTree(['api-1']) },
    { applicationId: 'app-1', fileTree: { ...fileTree(['api-1']), applicationId: 'foreign' } },
    { applicationId: 'app-1' },
  ])('does not group formal APIs using an invalid or foreign snapshot: %j', async (snapshot) => {
    const f = fixture(['api-1']);
    const request: ApplicationSwaggerClient['request'] = async <T>(path: string) =>
      (path === '/app/workspace/app-1/snapshot' ? snapshot : await f.request(path)) as T;
    const result = await loadApplicationSwaggerGroups({ request }, 'app-1');
    expect(result.groups[0]?.folderPath).toBe('正式模块');
    expect(result.swaggerApiCount).toBe(1);
    expect(result.failedApiCount).toBe(0);
    expect(result.warnings).toEqual(['文件树读取失败，接口按正式元数据中的模块分组']);
  });

  it('keeps successful documents and reports failed reads without claiming unpublished state', async () => {
    const f = fixture(['api-1', 'api-2'], (id) => {
      if (id === 'api-2') throw new Error('403 forbidden');
      return view(id);
    });
    const result = await loadApplicationSwaggerGroups(f.client, 'app-1');
    expect(result).toMatchObject({ swaggerApiCount: 1, failedApiCount: 1 });
    expect(result.warnings).toContain('接口“接口 api-2”（api-2）正式元数据读取失败：403 forbidden');
    expect(result.warnings.join()).not.toContain('未发布');
  });

  it.each([null, view('other'), view('api-1', { applicationId: 'other-app' })])(
    'rejects invalid or foreign detail identity: %j',
    async (detail) => {
      const f = fixture(['api-1'], () => detail);
      const result = await loadApplicationSwaggerGroups(f.client, 'app-1');
      expect(result).toMatchObject({ swaggerApiCount: 0, failedApiCount: 1 });
      expect(result.warnings[0]).toContain('返回格式或接口归属无效');
    },
  );

  it('omits non-HTTP tasks without failing or shrinking the directory denominator', async () => {
    const f = fixture(['api-1', 'T', 'M', 'S'], (id) =>
      id === 'api-1' ? view(id) : view(id, { taskType: id, httpMethod: null }),
    );
    const result = await loadApplicationSwaggerGroups(f.client, 'app-1');
    expect(result).toMatchObject({ totalApiCount: 4, swaggerApiCount: 1, failedApiCount: 0 });
    expect(result.warnings).toHaveLength(3);
    expect(result.warnings.every((warning) => warning.includes('非 HTTP 类型'))).toBe(true);
  });

  it('rejects unavailable or foreign directories instead of reporting zero documents', async () => {
    const f = fixture([]);
    f.request.mockImplementation(async (path) => {
      if (path.endsWith('/snapshot')) return { applicationId: 'app-1', fileTree: fileTree([]) };
      throw new Error('directory unavailable');
    });
    await expect(loadApplicationSwaggerGroups(f.client, 'app-1')).rejects.toThrow(
      '正式接口文档目录读取失败：directory unavailable',
    );
    f.request.mockImplementation(async (path) =>
      path.endsWith('/snapshot')
        ? { applicationId: 'app-1', fileTree: fileTree([]) }
        : { ...directory([]), application: { applicationId: 'foreign' } },
    );
    await expect(loadApplicationSwaggerGroups(f.client, 'app-1')).rejects.toThrow(
      '正式接口文档目录返回格式无效',
    );
  });

  it('returns an empty directory without fetching draft-only workspace files', async () => {
    const f = fixture([], undefined, fileTree(['draft-only']));
    expect(await loadApplicationSwaggerGroups(f.client, 'app-1')).toEqual({
      groups: [],
      totalApiCount: 0,
      swaggerApiCount: 0,
      failedApiCount: 0,
      warnings: [],
    });
    expect(f.request).toHaveBeenCalledTimes(2);
  });

  it('uses the complete application-scoped backend gateway URL without composing another prefix', () => {
    const gatewayUrl = '/dde/gateway/AppCase/appcase/customers/detail';
    const original = view('api-1', {
      applicationId: 'AppCase',
      routeUrl: '/appcase/customers/detail',
      gatewayUrl,
    });
    const before = structuredClone(original);
    const document = parseApiDocView(original);
    expect(getApiDocCallPath(document)).toBe(gatewayUrl);
    expect(document.routeUrl).toBe('/appcase/customers/detail');
    expect(original).toEqual(before);
  });
});
