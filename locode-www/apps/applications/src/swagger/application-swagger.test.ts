import { describe, expect, it, vi } from 'vitest';
import { presentApiDocView } from './api-doc-view';
import {
  type ApplicationSwaggerClient,
  buildApplicationSwaggerSpec,
  loadApplicationSwaggerGroups,
} from './application-swagger';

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
    if (path === '/app/workspace/app-1/fileTree') {
      if (tree instanceof Error) throw tree;
      return tree;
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
    expect(result.groups[0]?.apis[0]?.spec.paths['/dde/run/api-1']?.get?.description).toBe(
      '最新接口说明',
    );
    expect(JSON.stringify(result)).not.toContain('/stale');
    expect(f.request.mock.calls.map(([path]) => path)).toEqual([
      '/app/workspace/app-1/fileTree',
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

  it('preserves canonical fields and constraints, uses gateway for a route, and never infers schema from fake data', () => {
    const bodySchema = {
      type: 'object',
      required: ['name'],
      properties: { name: { type: 'string' } },
    };
    const responseSchema = {
      type: 'object',
      properties: { code: { type: 'string' } },
      additionalProperties: false,
    };
    const original = view('api-1', {
      routeUrl: '/customers/{code}',
      gatewayUrl: '/dde/gateway/app-1/customers/{code}',
      parameters: [
        {
          paramName: 'code',
          paramIn: 'path',
          type: 'string',
          minLength: 1,
          pattern: '^C',
          required: false,
        },
        {
          paramName: 'count',
          paramIn: 'query',
          type: 'integer',
          minimum: 1,
          maximum: 50,
          defaultValue: 10,
          example: 20,
          enum: [10, 20],
          description: '行数',
        },
        {
          paramName: 'filter',
          paramIn: 'query',
          type: 'object',
          properties: { enabled: { type: 'boolean' } },
          additionalProperties: false,
          if: { required: ['enabled'] },
          then: { minProperties: 1 },
          else: { maxProperties: 0 },
        },
      ],
      requestBody: {
        required: true,
        description: '请求正文',
        contentType: 'application/json',
        schema: bodySchema,
        example: { name: '示例客户' },
      },
      responses: [
        {
          statusCode: '201',
          description: '已创建',
          contentType: 'application/json',
          schema: responseSchema,
          example: { code: 'C1' },
        },
        { statusCode: '204', description: '无内容' },
        {
          statusCode: 'default',
          description: '失败',
          contentType: 'text/plain',
          schema: { type: 'string' },
        },
      ],
      fakeData: { mockOnly: true },
      warnings: ['后台告警', '后台告警'],
    });
    const before = structuredClone(original);
    const { spec, warnings } = presentApiDocView(original);
    const operation = spec.paths['/dde/gateway/app-1/customers/{code}']!.get!;
    expect(spec.paths).not.toHaveProperty('/dde/run/api-1');
    expect(operation).toMatchObject({
      operationId: 'api-1',
      description: '正式接口说明',
      'x-locode-fake-data': { mockOnly: true },
      parameters: [
        {
          name: 'code',
          in: 'path',
          required: true,
          schema: { type: 'string', minLength: 1, pattern: '^C' },
        },
        {
          name: 'count',
          in: 'query',
          description: '行数',
          schema: { default: 10, example: 20, minimum: 1, maximum: 50, enum: [10, 20] },
        },
        {
          name: 'filter',
          in: 'query',
          schema: {
            additionalProperties: false,
            if: { required: ['enabled'] },
            then: { minProperties: 1 },
            else: { maxProperties: 0 },
          },
        },
      ],
      requestBody: {
        required: true,
        description: '请求正文',
        content: { 'application/json': { schema: bodySchema, example: { name: '示例客户' } } },
      },
      responses: {
        '201': {
          content: { 'application/json': { schema: responseSchema, example: { code: 'C1' } } },
        },
        '204': { description: '无内容' },
      },
    });
    expect(Object.keys(operation.responses as object)).toEqual(['201', '204', 'default']);
    expect(JSON.stringify(operation.responses)).not.toContain('mockOnly');
    expect(warnings).toEqual(['后台告警']);
    expect(original).toEqual(before);
    const body = operation.requestBody as { content: Record<string, { schema: { type: string } }> };
    body.content['application/json']!.schema.type = 'array';
    expect(original).toEqual(before);
  });

  it('preserves undeclared media types and examples without guessing JSON or a response code', () => {
    const { spec, warnings } = presentApiDocView(
      view('api-1', {
        requestBody: { schema: { type: 'string', minLength: 2 }, example: '原样正文' },
        responses: [
          { statusCode: '202', schema: { type: 'boolean' }, example: false },
          { statusCode: '204', contentType: 'text/plain' },
        ],
      }),
    );
    const operation = spec.paths['/dde/run/api-1']!.get!;
    expect(operation.requestBody).toEqual({
      'x-locode-schema': { type: 'string', minLength: 2 },
      'x-locode-example': '原样正文',
    });
    expect(operation.responses).toEqual({
      '202': { description: '', 'x-locode-schema': { type: 'boolean' }, 'x-locode-example': false },
      '204': { description: '', content: { 'text/plain': {} } },
    });
    expect(warnings).toHaveLength(2);
    expect(warnings).toEqual(
      expect.arrayContaining(['请求体尚未声明媒体类型', '响应 202 尚未声明媒体类型']),
    );
    const missing = presentApiDocView(view('api-1', { fakeData: { data: [{ id: 1 }] } }));
    expect(missing.spec.paths['/dde/run/api-1']!.get!.responses).toEqual({});
    expect(missing.warnings).toContain('尚未声明响应合同，未推断状态码或响应结构');
  });

  it('groups by formal module when the optional workspace tree fails', async () => {
    const f = fixture(['api-1'], undefined, new Error('tree unavailable'));
    const result = await loadApplicationSwaggerGroups(f.client, 'app-1');
    expect(result.groups[0]?.folderPath).toBe('正式模块');
    expect(result.warnings).toContain('文件树读取失败，接口按正式元数据中的模块分组');
    expect(result.failedApiCount).toBe(0);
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
      if (path.includes('fileTree')) return fileTree([]);
      throw new Error('directory unavailable');
    });
    await expect(loadApplicationSwaggerGroups(f.client, 'app-1')).rejects.toThrow(
      '正式接口文档目录读取失败：directory unavailable',
    );
    f.request.mockImplementation(async (path) =>
      path.includes('fileTree')
        ? fileTree([])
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
    const { spec } = presentApiDocView(original);

    expect(Object.keys(spec.paths)).toEqual([gatewayUrl]);
    expect(spec.paths[gatewayUrl]!.get).toMatchObject({
      operationId: 'api-1',
      'x-locode-route-url': '/appcase/customers/detail',
      'x-locode-gateway-url': gatewayUrl,
    });
    expect(original).toEqual(before);
  });

  it('exports current formal contracts with folder tags', async () => {
    const f = fixture(['api-1'], () =>
      view('api-1', { responses: [{ statusCode: '204', description: '无内容' }] }),
    );
    const result = await loadApplicationSwaggerGroups(f.client, 'app-1');
    const spec = buildApplicationSwaggerSpec('测试应用', result.groups);
    expect(spec.info.title).toBe('测试应用 Swagger');
    expect(spec.tags).toEqual([{ name: '业务目录' }]);
    expect(spec.paths['/dde/run/api-1']?.get).toMatchObject({
      tags: ['业务目录'],
      responses: { '204': { description: '无内容' } },
    });
  });
});
