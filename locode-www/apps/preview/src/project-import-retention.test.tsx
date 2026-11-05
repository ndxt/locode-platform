import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  VersionImportRetention,
  versionImportRetentionCategoryLabel,
  versionImportRetentionObject,
} from '../../../packages/editor-plugins/app-settings/src/VersionImportRetention';

afterEach(cleanup);

const retention = {
  counts: { TARGET_CONFIG: 3, EXISTING_RESOURCE: 2, SOURCE_CONTEXT: 2 },
  objects: [
    {
      category: 'TARGET_CONFIG',
      reason: 'APPLICATION_CONFIG',
      sourceKey: { kind: 'application', key: { applicationId: 'source-app' } },
      name: '来源应用配置',
    },
    {
      category: 'TARGET_CONFIG',
      reason: 'WORKSPACE_CONTAINER',
      sourceKey: { kind: 'directory', key: { id: 'source-root' } },
      name: '来源根目录',
    },
    {
      category: 'TARGET_CONFIG',
      reason: 'TARGET_DOCUMENT',
      sourceKey: { kind: 'document', key: { docId: 'source-setup' } },
      name: '来源应用设置',
    },
    {
      category: 'EXISTING_RESOURCE',
      reason: 'EXISTING_SERVICE',
      sourceKey: { kind: 'service', key: { serviceId: 'source-db' } },
      name: '来源业务数据库',
      targetKey: { kind: 'service', key: { serviceId: 'target-db' } },
    },
    {
      category: 'EXISTING_RESOURCE',
      reason: 'EXISTING_EXTERNAL_ROLE',
      sourceKey: { kind: 'role', key: { roleCode: 'manager', optApiId: 'source-api' } },
      name: '来源管理员授权',
      targetKey: { kind: 'role', key: { roleCode: 'target-manager', optApiId: 'target-api' } },
    },
    {
      category: 'SOURCE_CONTEXT',
      reason: 'UNBOUND_RESOURCE_CONTEXT',
      sourceKey: { kind: 'rule', key: { ruleId: 'source-unbound-rule' } },
      name: '来源未绑定规则',
    },
    {
      category: 'SOURCE_CONTEXT',
      reason: 'RESOURCE_BINDING_CONTEXT',
      sourceKey: { kind: 'service', key: { serviceId: 'source-context-service' } },
      name: '来源资源上下文',
    },
  ],
};
const categoryTitle = (category: string, count: number) =>
  `${versionImportRetentionCategoryLabel(category)}：${count} 项`;

describe('import retention report', () => {
  it('shows the three server categories compactly and reveals their objects only on expansion', () => {
    const loadDetails = vi.fn();
    render(<VersionImportRetention value={retention} loadDetails={loadDetails} />);
    for (const [category, count] of Object.entries(retention.counts)) {
      expect(screen.getByText(categoryTitle(category, count))).toBeVisible();
    }
    expect(screen.queryByText(/来源应用配置/)).not.toBeInTheDocument();
    expect(screen.queryByText(/KEEP_TARGET/)).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(categoryTitle('TARGET_CONFIG', 3)) }),
    );
    expect(screen.getByText(/来源应用配置/)).toBeVisible();
    expect(screen.getByText(JSON.stringify(retention.objects[0]!.sourceKey))).toBeVisible();
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.queryByText(/来源业务数据库/)).not.toBeInTheDocument();
    expect(screen.queryByText(/来源未绑定规则/)).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(categoryTitle('EXISTING_RESOURCE', 2)) }),
    );
    expect(screen.getByText(/来源业务数据库/)).toBeVisible();
    expect(screen.getByText(JSON.stringify(retention.objects[3]!.targetKey))).toBeVisible();
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(categoryTitle('SOURCE_CONTEXT', 2)) }),
    );
    expect(screen.getByText(/来源未绑定规则/)).toBeVisible();
    expect(screen.getAllByRole('article')).toHaveLength(7);
    expect(document.body).not.toHaveTextContent('retention.reasons.');
    expect(loadDetails).not.toHaveBeenCalled();
  });

  it('loads a counts-only report on first expansion and shares one request across all categories', async () => {
    let resolve!: (value: unknown) => void;
    const loadDetails = vi.fn(
      () =>
        new Promise<unknown>((done) => {
          resolve = done;
        }),
    );
    render(
      <VersionImportRetention value={{ counts: retention.counts }} loadDetails={loadDetails} />,
    );
    expect(loadDetails).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(categoryTitle('TARGET_CONFIG', 3)) }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(categoryTitle('EXISTING_RESOURCE', 2)) }),
    );
    expect(screen.getAllByRole('status')).toHaveLength(2);
    expect(loadDetails).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve(retention);
    });
    expect(screen.getByText(/来源应用配置/)).toBeVisible();
    expect(screen.getByText(/来源业务数据库/)).toBeVisible();
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(categoryTitle('SOURCE_CONTEXT', 2)) }),
    );
    expect(screen.getByText(/来源未绑定规则/)).toBeVisible();
    expect(loadDetails).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows a read failure and explicitly retries without replacing the original counts', async () => {
    const loadDetails = vi
      .fn()
      .mockRejectedValueOnce(new Error('读取会话报告失败'))
      .mockResolvedValueOnce(retention);
    render(
      <VersionImportRetention value={{ counts: retention.counts }} loadDetails={loadDetails} />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(categoryTitle('TARGET_CONFIG', 3)) }),
    );
    expect(await screen.findByText('读取会话报告失败')).toBeVisible();
    expect(screen.getByText(categoryTitle('TARGET_CONFIG', 3))).toBeVisible();
    expect(screen.queryByText(/来源应用配置/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '重新读取明细' }));
    expect(await screen.findByText(/来源应用配置/)).toBeVisible();
    expect(loadDetails).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('读取会话报告失败')).not.toBeInTheDocument();
  });

  it('rejects incomplete details instead of reporting an empty category', async () => {
    const loadDetails = vi.fn().mockResolvedValue({ counts: retention.counts, objects: [] });
    render(
      <VersionImportRetention value={{ counts: retention.counts }} loadDetails={loadDetails} />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(categoryTitle('TARGET_CONFIG', 3)) }),
    );
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByRole('button', { name: '重新读取明细' })).toBeEnabled();
    expect(screen.getByText(categoryTitle('TARGET_CONFIG', 3))).toBeVisible();
    expect(screen.queryByText('此分类没有保留对象')).not.toBeInTheDocument();
  });

  it('discards late details when the report scope changes', async () => {
    let resolveOld!: (value: unknown) => void;
    const oldLoader = vi.fn(
      () =>
        new Promise<unknown>((done) => {
          resolveOld = done;
        }),
    );
    const { rerender } = render(
      <VersionImportRetention value={{ counts: retention.counts }} loadDetails={oldLoader} />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(categoryTitle('TARGET_CONFIG', 3)) }),
    );
    const next = {
      counts: { TARGET_CONFIG: 1, EXISTING_RESOURCE: 0, SOURCE_CONTEXT: 0 },
      objects: [{ ...retention.objects[0], name: '另一操作的目标配置' }],
    };
    const nextLoader = vi.fn().mockResolvedValue(next);
    rerender(<VersionImportRetention value={{ counts: next.counts }} loadDetails={nextLoader} />);
    expect(nextLoader).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(categoryTitle('TARGET_CONFIG', 1)) }),
    );
    expect(await screen.findByText(/另一操作的目标配置/)).toBeVisible();
    await act(async () => {
      resolveOld(retention);
    });
    await waitFor(() => expect(screen.queryByText(/来源应用配置/)).not.toBeInTheDocument());
    expect(screen.getByText(/另一操作的目标配置/)).toBeVisible();
    expect(screen.getByText(categoryTitle('TARGET_CONFIG', 1))).toBeVisible();
    expect(nextLoader).toHaveBeenCalledTimes(1);
  });

  it('uses frozen source names when supplied and does not invent a missing target identity', () => {
    render(
      <VersionImportRetention
        value={{
          counts: { TARGET_CONFIG: 0, EXISTING_RESOURCE: 0, SOURCE_CONTEXT: 1 },
          objects: [{ ...retention.objects[6], name: undefined }],
        }}
        source={{
          objects: [
            {
              objectKey: { kind: 'service', portableKey: 'frozen-db' },
              sourceKey: { serviceId: 'source-context-service' },
              serviceName: '冻结清单中的资源名称',
            },
          ],
        }}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(categoryTitle('SOURCE_CONTEXT', 1)) }),
    );
    const article = screen.getByRole('article');
    expect(within(article).getByText(/冻结清单中的资源名称/)).toBeVisible();
    expect(
      within(article).getByText(JSON.stringify(retention.objects[6]!.sourceKey)),
    ).toBeVisible();
    expect(article.querySelectorAll('code')).toHaveLength(1);
    expect(article).not.toHaveTextContent('targetKey');
  });

  it('does not synthesize a report when retention has not been supplied', () => {
    const { container, rerender } = render(<VersionImportRetention value={undefined} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<VersionImportRetention value={null} />);
    expect(container).toBeEmptyDOMElement();
    expect(versionImportRetentionObject(undefined, { kind: 'role', key: {} })).toBeUndefined();
    expect(
      versionImportRetentionObject({ counts: retention.counts }, retention.objects[0]!.sourceKey),
    ).toBeUndefined();
    expect(versionImportRetentionCategoryLabel(undefined)).toBe('处理分类缺失');
    expect(versionImportRetentionCategoryLabel('KEEP_TARGET')).toBe('处理分类缺失');
  });

  it('matches the entire typed native identity independently of key field order', () => {
    expect(
      versionImportRetentionObject(retention, {
        kind: 'role',
        key: { optApiId: 'source-api', roleCode: 'manager' },
      }),
    ).toBe(retention.objects[4]);
    for (const sourceKey of [
      { kind: 'role', key: { roleCode: 'manager' } },
      { kind: 'role', key: { roleCode: 'manager', optApiId: 'other-api' } },
      { kind: 'flow-role', key: { roleCode: 'manager', optApiId: 'source-api' } },
    ]) {
      expect(versionImportRetentionObject(retention, sourceKey)).toBeUndefined();
    }
  });
});
