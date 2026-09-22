import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { AgentReceiptData } from './AgentReceiptData';
afterEach(cleanup);
it('shows each native batch result, including failed and unknown items, without a retry action', () => {
  render(
    <AgentReceiptData
      value={{
        results: [
          { id: 'P1', code: 0, message: 'saved' },
          { id: 'P2', code: 701, message: 'state changed' },
          { id: 'P3', state: 'unknown', message: 'check business status' },
        ],
      }}
    />,
  );
  const list = screen.getByRole('list', { name: '逐项返回结果' });
  const items = within(list).getAllByRole('listitem');
  expect(items).toHaveLength(3);
  expect(within(items[0]!).getByText('P1')).toBeInTheDocument();
  expect(within(items[1]!).getByText('701')).toBeInTheDocument();
  expect(within(items[2]!).getByText('unknown')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
it('makes truncation explicit and renders result text without interpreting HTML', () => {
  render(
    <AgentReceiptData
      value={Array.from({ length: 31 }, (_, id) => ({ id, note: '<script>never()</script>' }))}
    />,
  );
  expect(screen.getByText('仅展示前 30 项，请在业务页面查看其余结果。')).toBeInTheDocument();
  expect(screen.getAllByText('<script>never()</script>')).toHaveLength(30);
  expect(document.querySelector('script')).toBeNull();
});
