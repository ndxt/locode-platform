import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TablePropertiesPanel } from './TablePropertiesPanel';
import { toTablePropertyValues } from '../table-properties';

describe('table business properties', () => {
  it('keeps the editing fingerprint and input when another page saves first', async () => {
    const save = vi.fn().mockRejectedValue(new Error('草稿已被其他页面修改，请重新读取'));
    const values = toTablePropertyValues({ tableName: 'ORDERS', tableComment: '原描述' });
    const view = render(
      <TablePropertiesPanel
        values={values}
        draftFingerprint="opened"
        resourceName="测试库"
        canRename
        onSave={save}
      />,
    );
    fireEvent.change(screen.getByLabelText('描述'), { target: { value: '我的未保存修改' } });
    view.rerender(
      <TablePropertiesPanel
        values={{ ...values, tableComment: '另一页面修改' }}
        draftFingerprint="other-page"
        resourceName="测试库"
        canRename
        onSave={save}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '保存属性' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('草稿已被其他页面修改');
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ tableComment: '我的未保存修改' }),
      'opened',
    );
    expect(screen.getByLabelText('描述')).toHaveValue('我的未保存修改');
    expect(screen.getByRole('button', { name: '保存属性' })).toBeEnabled();
  });
  it('uppercases new table codes and saves business settings together without writing on each edit', async () => {
    const save = vi.fn(async () => undefined);
    const values = toTablePropertyValues({
      resourceId: 'db',
      tableName: 'OLD',
      tableLabelName: '旧表',
    });
    render(<TablePropertiesPanel values={values} resourceName="测试库" canRename onSave={save} />);
    fireEvent.change(screen.getByLabelText('表名'), { target: { value: 'orders' } });
    fireEvent.change(screen.getByLabelText('逻辑删除标识'), {
      target: { value: 'IS_VALID=0,REC_STATUS=D' },
    });
    fireEvent.change(screen.getByLabelText('更新版本标识'), {
      target: { value: 'VERSION,UPDATE_TIME' },
    });
    fireEvent.change(screen.getByLabelText('中文名'), { target: { value: '订单MiXeD' } });
    fireEvent.change(screen.getByLabelText('描述'), { target: { value: 'MiXeD备注' } });
    fireEvent.click(screen.getByText('全文检索'));
    fireEvent.click(screen.getByText('操作日志'));
    expect(screen.getByLabelText('表名')).toHaveValue('ORDERS');
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('保存属性'));
    await waitFor(() =>
      expect(save).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          tableName: 'ORDERS',
          resourceId: 'db',
          tableLabelName: '订单MiXeD',
          tableComment: 'MiXeD备注',
          deleteTagField: 'IS_VALID=0,REC_STATUS=D',
          checkVersionField: 'VERSION,UPDATE_TIME',
          fulltextSearch: 'T',
          writeOptLog: 'T',
        }),
        '',
      ),
    );
  });

  it('locks the name and database after publication but retains editable metadata configuration', async () => {
    const save = vi.fn(async () => undefined);
    render(
      <TablePropertiesPanel
        values={toTablePropertyValues({ tableName: 'ORDERS', deleteTagField: 'IS_VALID=0' })}
        resourceName="正式库"
        resourceOptions={[{ serviceId: 'db2', serviceName: '另一个库' }]}
        canRename={false}
        onSave={save}
      />,
    );
    expect(screen.getByLabelText('所属数据库')).toBeDisabled();
    expect(screen.getByLabelText('表名')).toBeDisabled();
    fireEvent.change(screen.getByLabelText('逻辑删除标识'), { target: { value: '' } });
    fireEvent.click(screen.getByText('保存属性'));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({ tableName: 'ORDERS', deleteTagField: '' }),
        '',
      ),
    );
  });

  it('retains unsaved properties across source refreshes and a failed save', async () => {
    const save = vi.fn(async () => undefined).mockRejectedValueOnce(new Error('保存失败'));
    const values = toTablePropertyValues({ tableName: 'ORDERS', tableComment: '旧描述' });
    const { rerender } = render(
      <TablePropertiesPanel
        values={values}
        resourceName="正式库"
        canRename={false}
        onSave={save}
      />,
    );
    fireEvent.change(screen.getByLabelText('描述'), { target: { value: '尚未保存MiXeD' } });
    rerender(
      <TablePropertiesPanel
        values={{ ...values, tableComment: '外部刷新值' }}
        resourceName="正式库"
        canRename={false}
        onSave={save}
      />,
    );
    expect(screen.getByLabelText('描述')).toHaveValue('尚未保存MiXeD');
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '保存属性' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('保存失败');
    expect(screen.getByLabelText('描述')).toHaveValue('尚未保存MiXeD');
    fireEvent.click(screen.getByRole('button', { name: '保存属性' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ tableComment: '尚未保存MiXeD' }),
      '',
    );
    await waitFor(() => expect(screen.getByRole('button', { name: '保存属性' })).toBeDisabled());
  });
});
