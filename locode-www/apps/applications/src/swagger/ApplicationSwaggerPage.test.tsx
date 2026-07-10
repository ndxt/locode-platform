import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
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
              spec: {
                openapi: '3.0.3',
                info: { title: '空白证入库查询', version: '1.0.0' },
                paths: {
                  '/blank-cert/in/query': {
                    post: {
                      summary: '空白证入库查询',
                      responses: { '200': { description: 'OK' } },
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
    expect(screen.getByText('/blank-cert/in/query')).toBeInTheDocument();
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
