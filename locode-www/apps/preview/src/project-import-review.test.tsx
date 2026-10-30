import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ImportDesignSummary,
  ImportSchemaDiagnostics,
  ImportCatalogSummary,
} from '../../../packages/editor-plugins/app-settings/src/VersionImportReview';

beforeEach(() => {
  const computed = window.getComputedStyle;
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => computed(element));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    })),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const scopeWarning = (tableName: string) => ({
  severity: 'WARN',
  code: 'import.session.unsupported_structure',
  message: '部分结构未完成核验',
  targetServiceId: 'db-target',
  tableName,
  unverified: ['check constraints, triggers and runtime behavior'],
});

describe('import schema review', () => {
  it('reports catalogue actions without pretending to know individual merged item counts', () => {
    render(
      <ImportCatalogSummary
        actions={[
          ...['CREATE', 'UPDATE', 'UPDATE', 'REUSE', 'SKIP'].map((decision) => ({
            sourceKey: { kind: 'catalog', sourceKey: { catalogCode: decision } },
            decision,
          })),
          { sourceKey: { kind: 'page' }, decision: 'CREATE' },
        ]}
      />,
    );
    expect(screen.getByText('字典：新增 1 个，更新 2 个，沿用 1 个，跳过 1 个。')).toBeVisible();
    expect(screen.getByText(/保留目标字典配置和目标独有条目/)).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
  it('summarizes target adaptations and reveals source differences without hiding actual errors', () => {
    render(
      <ImportSchemaDiagnostics
        value={[
          {
            code: 'import.session.draft_adapted',
            severity: 'WARN',
            tableName: 'ORDERS',
            targetServiceId: 'db-target',
            sourceDifferences: [
              {
                columnName: 'CREATED_AT',
                field: 'default',
                expected: 'expression:sysdate',
                actual: '',
              },
            ],
          },
          {
            code: 'import.session.draft_adapted',
            severity: 'WARN',
            tableName: 'ITEMS',
            targetServiceId: 'db-target',
            sourceDifferences: [
              { columnName: 'ID', field: 'primaryKey', expected: false, actual: true },
            ],
          },
          {
            severity: 'ERROR',
            tableName: 'MISSING_TABLE',
            message: '目标物理表不存在',
          },
        ]}
      />,
    );
    expect(screen.getByText('保留目标表设计的来源适配：2 张表')).toBeVisible();
    expect(screen.getByText('目标物理表不存在')).toBeVisible();
    expect(screen.queryByText('ORDERS · db-target')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /查看来源与目标设计的差异/ }));
    expect(screen.getByText('ORDERS · db-target')).toBeVisible();
    expect(
      screen.getByText('CREATED_AT.default：来源 "expression:sysdate"；目标 ""'),
    ).toBeVisible();
    expect(screen.getByText('ID.primaryKey：来源 false；目标 true')).toBeVisible();
    expect(document.querySelectorAll('.ant-alert-error')).toHaveLength(1);
  });

  it('summarizes shared verification scope once per category while retaining each table and evidence', () => {
    render(<ImportSchemaDiagnostics value={['ORDERS', 'ITEMS', 'CUSTOMERS'].map(scopeWarning)} />);
    expect(screen.getByText('检查约束与触发器：3 张表未核验')).toBeVisible();
    expect(screen.getByText('业务运行行为：3 张表未核验')).toBeVisible();
    expect(document.querySelectorAll('.ant-alert-info')).toHaveLength(2);
    expect(document.querySelectorAll('.ant-alert-warning')).toHaveLength(0);
    expect(screen.queryByText(/类型与字段比较能力/)).not.toBeInTheDocument();
    const explanation = screen.getByText('检查约束与触发器：3 张表未核验').closest('.ant-alert')!;
    expect(within(explanation as HTMLElement).getByText('ORDERS · db-target')).not.toBeVisible();
    fireEvent.click(within(explanation as HTMLElement).getByText('查看受影响的表与核验依据'));
    for (const name of ['ORDERS', 'ITEMS', 'CUSTOMERS']) {
      expect(within(explanation as HTMLElement).getByText(`${name} · db-target`)).toBeVisible();
    }
    fireEvent.click(within(explanation as HTMLElement).getAllByText('核验状态与未核实项')[0]!);
    expect(
      within(explanation as HTMLElement).getAllByText(
        /check constraints, triggers and runtime behavior/,
      )[0],
    ).toBeVisible();
  });

  it('keeps actual field capability warnings separate and exposes structural errors without expansion', () => {
    render(
      <ImportSchemaDiagnostics
        value={[
          scopeWarning('ORDERS'),
          {
            severity: 'WARN',
            tableName: 'ORDERS',
            targetServiceId: 'db-target',
            code: 'import.session.unsupported_structure',
            unverified: [
              { columnName: 'AMOUNT', field: 'unsupported-field-type', fieldType: 'money' },
            ],
          },
          {
            severity: 'ERROR',
            tableName: 'ITEMS',
            targetServiceId: 'db-target',
            message: '物理结构与设计不一致',
            layer: 'physical',
            differences: [{ columnName: 'PRICE', field: 'scale', expected: 2, actual: 3 }],
            unverified: ['check constraints, triggers and runtime behavior'],
          },
        ]}
      />,
    );
    expect(document.querySelectorAll('.ant-alert-info')).toHaveLength(2);
    expect(document.querySelectorAll('.ant-alert-warning')).toHaveLength(1);
    expect(document.querySelectorAll('.ant-alert-error')).toHaveLength(1);
    expect(screen.getByText('物理结构与设计不一致')).toBeVisible();
    expect(screen.getByText('物理结构 · PRICE.scale：预期 2；实际 3')).toBeVisible();
    const capability = screen.getByText('类型与字段比较能力：1 张表未核验').closest('.ant-alert')!;
    expect(
      within(capability as HTMLElement).getByText('AMOUNT · unsupported-field-type · money'),
    ).toBeVisible();
  });

  it('shows automatic action totals before details without changing planned identifiers or actions', () => {
    render(
      <ImportDesignSummary
        databaseName={() => '目标业务数据库'}
        plan={{
          designs: [
            {
              tableName: 'VERY_LONG_TABLE_NAME_FOR_ORDER_APPROVAL_HISTORY',
              targetServiceId: 'db-id',
              targetDraftId: '0123456789abcdef0123456789abcdef',
              expectedDraftFingerprint: null,
            },
            {
              tableName: 'ITEMS',
              targetServiceId: 'db-id',
              targetDraftId: 'existing-draft',
              expectedDraftFingerprint: 'existing',
            },
          ],
          designDocuments: [
            { docName: '业务数据库模型.db.json', docId: 'native-doc-id', action: 'UPDATE' },
          ],
        }}
      />,
    );
    expect(screen.getByText('表草稿 2 项（新增 1、覆盖 1），设计文件 1 项')).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /查看自动处理明细/ }));
    expect(screen.getByRole('row', { name: /VERY_LONG_TABLE_NAME/ })).toHaveTextContent(
      '新建表草稿',
    );
    expect(screen.getByRole('row', { name: /ITEMS/ })).toHaveTextContent('按来源覆盖已有草稿');
    expect(screen.getByRole('row', { name: /业务数据库模型/ })).toHaveTextContent('替换文件内容');
    expect(screen.getByText('0123456789abcdef0123456789abcdef')).not.toBeVisible();
    fireEvent.click(
      within(screen.getByRole('row', { name: /VERY_LONG_TABLE_NAME/ })).getByText('查看标识'),
    );
    expect(screen.getByText('0123456789abcdef0123456789abcdef')).toBeVisible();
  });
});
