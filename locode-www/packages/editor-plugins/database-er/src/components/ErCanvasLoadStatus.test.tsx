import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { ErCanvasLoadStatus } from './ErCanvasLoadStatus';

beforeEach(async () => {
  await changeLanguage('zh-CN');
});
describe('Design document empty feedback', () => {
  it('describes empty document membership without claiming the database has no physical tables', () => {
    const retry = vi.fn();
    render(
      <ErCanvasLoadStatus
        name="业务设计"
        loading={false}
        hasContent={false}
        empty
        onRetry={retry}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('当前设计文档尚未关联表');
    expect(screen.getByRole('status')).toHaveTextContent('此提示不表示物理数据库没有表');
    expect(screen.getByRole('status')).toHaveTextContent('业务设计');
    expect(screen.queryByText('此数据库暂无表')).not.toBeInTheDocument();
    expect(retry).not.toHaveBeenCalled();
  });
  it('retains an actual read error instead of substituting empty-document feedback', () => {
    render(
      <ErCanvasLoadStatus
        name="业务设计"
        loading={false}
        error="读取失败"
        hasContent={false}
        empty
        onRetry={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('读取失败');
    expect(screen.queryByText('当前设计文档尚未关联表')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '忽略并继续' })).not.toBeInTheDocument();
  });
  it('lets a populated canvas dismiss only the page-level warning', () => {
    const retry = vi.fn();
    const dismiss = vi.fn();
    render(
      <ErCanvasLoadStatus
        name="业务设计"
        loading={false}
        error="OPT_STUFF_INFO_copy1：ORA-00942"
        hasContent
        empty={false}
        onRetry={retry}
        onDismiss={dismiss}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('部分数据库结构未核验');
    expect(screen.getByRole('alert')).toHaveTextContent('未核验标记及相关结构操作限制仍然保留');
    fireEvent.click(screen.getByRole('button', { name: '忽略并继续' }));
    expect(dismiss).toHaveBeenCalledOnce();
    expect(retry).not.toHaveBeenCalled();
  });
  it('uses the same document distinction in English', async () => {
    await changeLanguage('en-US');
    render(
      <ErCanvasLoadStatus
        name="Design"
        loading={false}
        hasContent={false}
        empty
        onRetry={vi.fn()}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'This design document has no table references yet',
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'This does not mean the physical database has no tables',
    );
  });
});
