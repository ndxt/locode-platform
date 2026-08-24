import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MetadataColumnConfigDialog } from './MetadataColumnConfigDialog';

describe('MetadataColumnConfigDialog', () => {
  it('loads and saves behavior fields without mutating structural metadata', async () => {
    const onSave = vi.fn(async () => undefined);
    const column = {
      name: 'status',
      type: 'VARCHAR',
      propertyName: 'status',
      raw: {
        columnName: 'status',
        columnType: 'VARCHAR',
        columnLength: 32,
        primaryKey: false,
        fieldLabelName: '状态',
        columnComment: '订单状态',
        sensitiveType: 'N',
        checkRuleId: 'statusRule',
        checkRuleParams: { strict: true },
        lazyFetch: true,
        mandatory: false,
        autoCreateRule: 'U',
        autoCreateCondition: 'N',
        referenceType: '1',
        referenceData: 'orderStatus',
      },
    } as const;

    render(
      <MetadataColumnConfigDialog
        open
        column={column}
        onCancel={vi.fn()}
        onSave={onSave}
      />,
    );

    expect(screen.getByDisplayValue('orderStatus')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '保存配置' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave).toHaveBeenCalledWith(column, {
      autoCreateRule: 'U',
      autoCreateCondition: 'N',
      autoCreateParam: null,
      referenceType: '1',
      referenceData: 'orderStatus',
      fieldLabelName: '状态',
      columnComment: '订单状态',
      sensitiveType: 'N',
      checkRuleId: 'statusRule',
      checkRuleParams: { strict: true },
      lazyFetch: true,
      mandatory: false,
    });
  });

  it('clears inactive parameters and blocks invalid check-rule JSON', async () => {
    const onSave = vi.fn(async () => undefined);
    const column = {
      name: 'status',
      type: 'VARCHAR',
      propertyName: 'status',
      raw: {
        autoCreateRule: 'N',
        autoCreateParam: 'legacy',
        referenceType: '0',
        referenceData: 'legacyCatalog',
      },
    } as const;

    render(
      <MetadataColumnConfigDialog
        open
        column={column}
        onCancel={vi.fn()}
        onSave={onSave}
      />,
    );

    fireEvent.change(screen.getByLabelText('校验参数'), { target: { value: '{bad' } });
    fireEvent.click(screen.getByRole('button', { name: '保存配置' }));
    expect(await screen.findByText('校验参数不是合法的 JSON。')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('校验参数'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '保存配置' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0]?.[1]).toMatchObject({
      autoCreateRule: 'N',
      autoCreateParam: null,
      referenceType: '0',
      referenceData: null,
      checkRuleParams: null,
      fieldLabelName: null,
      columnComment: null,
      sensitiveType: null,
      checkRuleId: null,
    });
  });
});
