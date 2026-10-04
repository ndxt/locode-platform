import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { presentApiDocView } from './api-doc-view';
import { ApplicationSwaggerPage } from './ApplicationSwaggerPage';
import type { ApplicationSwaggerLoadResult } from './application-swagger';
const mocks = vi.hoisted(() => ({ loadApplicationSwaggerGroups: vi.fn() }));
vi.mock('./application-swagger', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./application-swagger')>()),
  loadApplicationSwaggerGroups: mocks.loadApplicationSwaggerGroups,
}));
function loaded(fields: Record<string, unknown> = {}): ApplicationSwaggerLoadResult {
  const presented = presentApiDocView({
    optApiId: 'api-1',
    optName: '客户查询',
    optDesc: '按客户编号读取资料',
    applicationId: 'app-1',
    moduleId: 'module-1',
    moduleName: '客户管理',
    taskType: 'G',
    httpMethod: 'GET',
    routeUrl: '/customers/detail',
    gatewayUrl: '/dde/gateway/app-1/customers/detail',
    runUrl: '/dde/run/api-1',
    parameters: [],
    responses: [],
    ...fields,
  });
  return {
    groups: [
      {
        folderPath: '客户管理',
        apis: [{ id: 'api-1', name: '客户查询', folderPath: '客户管理', ...presented }],
      },
    ],
    totalApiCount: 1,
    swaggerApiCount: 1,
    failedApiCount: 0,
    warnings: [],
  };
}
describe('ApplicationSwaggerPage', () => {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });
  it('renders canonical fields and explicit examples while keeping partial failures visible', async () => {
    const data = loaded({
      parameters: [
        {
          paramName: 'customerCode',
          paramIn: 'query',
          type: 'string',
          description: '客户编号',
          required: true,
        },
        {
          paramName: 'count',
          paramIn: 'query',
          type: 'integer',
          description: '行数',
          defaultValue: 1,
          example: 2,
        },
      ],
      requestBody: {
        contentType: 'application/json',
        schema: { type: 'object', properties: { name: { type: 'string', description: '姓名' } } },
        example: { name: '实际合同示例' },
      },
      responses: [
        {
          statusCode: '200',
          description: '读取成功',
          contentType: 'application/json',
          schema: { type: 'object', properties: { customerName: { type: 'string' } } },
          example: { customerName: '返回示例' },
        },
      ],
      fakeData: { mockCustomer: '仅桩数据' },
      warnings: ['后台合同告警', '后台合同告警'],
    });
    data.totalApiCount = 2;
    data.failedApiCount = 1;
    data.warnings = ['接口 api-2 正式元数据读取失败：403 forbidden'];
    mocks.loadApplicationSwaggerGroups.mockResolvedValue(data);
    render(<ApplicationSwaggerPage applicationId="app-1" applicationName="应用一" />);
    expect(await screen.findByText('部分 Swagger 文档加载失败')).toBeInTheDocument();
    expect(screen.getByText('接口 api-2 正式元数据读取失败：403 forbidden')).toBeInTheDocument();
    const summary = document.querySelector('.runtime-swagger-operation-summary') as HTMLElement;
    expect(within(summary).getByText('api-1')).toBeInTheDocument();
    expect(screen.getByText('/dde/gateway/app-1/customers/detail')).toBeInTheDocument();
    expect(screen.getByText('/customers/detail')).toBeInTheDocument();
    expect(screen.getByText('按客户编号读取资料')).toBeInTheDocument();
    expect(screen.getAllByText('后台合同告警')).toHaveLength(1);
    expect(screen.getByText('接口合同提示')).toBeInTheDocument();
    expect(screen.getByText('customerCode').closest('tr')).toHaveTextContent(
      '查询参数string必填客户编号',
    );
    expect(screen.getByText('count').closest('tr')).toHaveTextContent('默认值：1示例：2');
    expect(screen.getAllByText('Example Value')).toHaveLength(2);
    expect(screen.getByText(/"name": "实际合同示例"/)).toBeInTheDocument();
    expect(screen.getByText(/"customerName": "返回示例"/)).toBeInTheDocument();
    expect(screen.getByText('桩数据示例（不代表响应结构）')).toBeInTheDocument();
    expect(screen.getByText(/"mockCustomer": "仅桩数据"/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByText('Schema')[0]!);
    expect(screen.getByText(/"description": "姓名"/)).toBeInTheDocument();
    expect(screen.getByText('正式元数据文档 1 / 2 个接口，1 个接口异常')).toBeInTheDocument();
  });
  it('shows undeclared media schemas without substituting fake data for missing responses', async () => {
    mocks.loadApplicationSwaggerGroups.mockResolvedValue(
      loaded({
        requestBody: { schema: { type: 'object', properties: { declared: { type: 'string' } } } },
        fakeData: { mockOnly: true },
      }),
    );
    render(<ApplicationSwaggerPage applicationId="app-1" />);
    expect(await screen.findByText('未声明媒体类型')).toBeInTheDocument();
    expect(screen.getByText('Schema 生成示例')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Schema'));
    expect(screen.getByText(/"declared"/)).toBeInTheDocument();
    expect(screen.getByText('尚未声明响应合同')).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: '200' })).toBeNull();
    expect(screen.queryByText('application/json')).toBeNull();
    expect(screen.getByText(/"mockOnly": true/)).toBeInTheDocument();
  });
  it('shows response schema without media type, false example and example-only content', async () => {
    mocks.loadApplicationSwaggerGroups.mockResolvedValue(
      loaded({
        responses: [
          { statusCode: '202', schema: { type: 'boolean' }, example: false },
          { statusCode: '400', contentType: 'text/plain', example: '错误正文' },
        ],
      }),
    );
    render(<ApplicationSwaggerPage applicationId="app-1" />);
    expect(await screen.findByText('未声明媒体类型')).toBeInTheDocument();
    expect(screen.getByText('false')).toBeInTheDocument();
    expect(screen.getByText('"错误正文"')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Schema'));
    expect(screen.getByText(/"type": "boolean"/)).toBeInTheDocument();
  });
  it('refreshes formal metadata on demand', async () => {
    mocks.loadApplicationSwaggerGroups
      .mockResolvedValueOnce(loaded({ optDesc: '修订一' }))
      .mockResolvedValueOnce(loaded({ optDesc: '修订二' }));
    render(<ApplicationSwaggerPage applicationId="app-1" />);
    expect(await screen.findByText('修订一')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '刷新元数据' }));
    expect(await screen.findByText('修订二')).toBeInTheDocument();
    expect(screen.queryByText('修订一')).toBeNull();
    expect(mocks.loadApplicationSwaggerGroups).toHaveBeenCalledTimes(2);
  });
  it('shows directory errors without claiming empty or unpublished state', async () => {
    mocks.loadApplicationSwaggerGroups.mockRejectedValue(
      new Error('正式接口文档目录读取失败：directory unavailable'),
    );
    render(<ApplicationSwaggerPage applicationId="app-1" />);
    expect(await screen.findByText('Swagger 文档加载失败')).toBeInTheDocument();
    expect(screen.getByText('正式接口文档目录读取失败：directory unavailable')).toBeInTheDocument();
    expect(screen.queryByText('当前正式文档目录为空；草稿内容不会用于展示')).toBeNull();
  });
  it('distinguishes an empty formal directory from draft content', async () => {
    mocks.loadApplicationSwaggerGroups.mockResolvedValue({
      groups: [],
      totalApiCount: 0,
      swaggerApiCount: 0,
      failedApiCount: 0,
      warnings: [],
    });
    render(<ApplicationSwaggerPage applicationId="app-1" />);
    expect(await screen.findByText('暂无可展示的接口文档')).toBeInTheDocument();
    expect(screen.getByText('当前正式文档目录为空；草稿内容不会用于展示')).toBeInTheDocument();
    expect(screen.queryByText('Swagger 文档加载失败')).toBeNull();
  });
});
