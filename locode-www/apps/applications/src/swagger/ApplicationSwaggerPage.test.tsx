import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApplicationSwaggerPage } from './ApplicationSwaggerPage';

const mocks = vi.hoisted(() => ({
  loadApplicationSwaggerGroups: vi.fn(),
}));

vi.mock('./application-swagger', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./application-swagger')>()),
  loadApplicationSwaggerGroups: mocks.loadApplicationSwaggerGroups,
}));

describe('ApplicationSwaggerPage', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows partial load warnings while keeping available swagger operations', async () => {
    mocks.loadApplicationSwaggerGroups.mockResolvedValue({
      groups: [
        {
          folderPath: '空白证管理',
          apis: [
            {
              id: 'api-1',
              name: '空白证入库查询',
              folderPath: '空白证管理',
              warnings: [
                '未配置 response 结构，Swagger 响应使用通用 object schema。',
                '脚本节点无法可靠静态分析',
              ],
              spec: {
                openapi: '3.0.3',
                info: { title: '空白证入库查询', version: '1.0.0' },
                paths: {
                  '/dde/run/api-1': {
                    post: {
                      operationId: 'api-1',
                      summary: '空白证入库查询',
                      'x-locode-route-url': '/blank-cert/in/query',
                      parameters: [
                        {
                          name: 'startDate',
                          in: 'query',
                          required: false,
                          schema: { type: 'string', description: '开始日期' },
                        },
                        {
                          name: 'pageNo',
                          in: 'query',
                          required: true,
                          schema: {
                            type: 'number',
                            description: '页码',
                            default: 1,
                            example: 2,
                          },
                        },
                      ],
                      requestBody: {
                        content: {
                          'application/json': {
                            schema: {
                              type: 'object',
                              properties: {
                                certNo: { type: 'string', description: '证号' },
                              },
                            },
                          },
                        },
                      },
                      responses: {
                        '200': {
                          description: 'OK',
                          content: {
                            'application/json': {
                              schema: {
                                type: 'object',
                                properties: {
                                  objList: {
                                    type: 'array',
                                    items: {
                                      type: 'object',
                                      properties: { stockId: { type: 'string' } },
                                    },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          ],
        },
      ],
      totalApiCount: 2,
      swaggerApiCount: 1,
      failedApiCount: 1,
      warnings: ['接口“接口二”（api-2）详情读取失败：detail unavailable'],
    });

    render(<ApplicationSwaggerPage applicationId="app-1" applicationName="应用一" />);

    expect(await screen.findByText('部分 Swagger 文档加载失败')).toBeInTheDocument();
    expect(
      screen.getByText('接口“接口二”（api-2）详情读取失败：detail unavailable'),
    ).toBeInTheDocument();
    const operationSummary = document.querySelector('.runtime-swagger-operation-summary');
    expect(operationSummary).not.toBeNull();
    expect(within(operationSummary as HTMLElement).getByText('api-1')).toBeInTheDocument();
    expect(operationSummary).toHaveTextContent('POST空白证入库查询api-1');
    expect(within(operationSummary as HTMLElement).queryByText('/blank-cert/in/query')).toBeNull();
    expect(screen.getByText('/dde/run/api-1')).toBeInTheDocument();
    expect(screen.getByText('/blank-cert/in/query')).toBeInTheDocument();
    expect(screen.getByText('脚本节点无法可靠静态分析')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '参数名' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '说明' })).toBeInTheDocument();
    const startDateRow = screen.getByText('startDate').closest('tr');
    expect(startDateRow).not.toBeNull();
    expect(startDateRow).toHaveTextContent('查询参数');
    expect(startDateRow).toHaveTextContent('string');
    expect(startDateRow).toHaveTextContent('可选');
    expect(startDateRow).toHaveTextContent('开始日期');
    expect(startDateRow).not.toHaveTextContent('"type"');
    const pageNoRow = screen.getByText('pageNo').closest('tr');
    expect(pageNoRow).not.toBeNull();
    expect(pageNoRow).toHaveTextContent('必填');
    expect(pageNoRow).toHaveTextContent('默认值：1');
    expect(pageNoRow).toHaveTextContent('示例：2');
    expect(
      screen.getByText(
        '响应字段结构未能推导，当前文档使用通用 object 占位；接口运行不受影响，但无法展示返回字段。',
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Example Value')).toHaveLength(2);
    expect(screen.getByText(/"certNo": "string"/)).toBeInTheDocument();
    expect(screen.getByText(/"stockId": "string"/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByText('Schema')[0]!);
    expect(screen.getByText(/"description": "证号"/)).toBeInTheDocument();
    expect(screen.getByText('已生成 1 / 2 个接口文档，1 个接口异常')).toBeInTheDocument();
  });

  it('shows a load error instead of an empty result when API enumeration fails', async () => {
    mocks.loadApplicationSwaggerGroups.mockRejectedValue(
      new Error('API 草稿列表读取失败：draft list unavailable'),
    );

    render(<ApplicationSwaggerPage applicationId="app-1" />);

    expect(await screen.findByText('Swagger 文档加载失败')).toBeInTheDocument();
    expect(screen.getByText('API 草稿列表读取失败：draft list unavailable')).toBeInTheDocument();
    expect(screen.queryByText('暂无 Swagger 文档')).not.toBeInTheDocument();
  });

  it('shows the empty result only after a successful zero-document load', async () => {
    mocks.loadApplicationSwaggerGroups.mockResolvedValue({
      groups: [],
      totalApiCount: 3,
      swaggerApiCount: 0,
      failedApiCount: 0,
      warnings: [],
    });

    render(<ApplicationSwaggerPage applicationId="app-1" />);

    expect(await screen.findByText('暂无 Swagger 文档')).toBeInTheDocument();
    expect(screen.queryByText('Swagger 文档加载失败')).not.toBeInTheDocument();
  });
});
