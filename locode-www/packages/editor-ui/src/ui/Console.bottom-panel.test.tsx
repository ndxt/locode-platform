import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Console } from './Console';
import { useExecutionStore } from '../store/executionStore';

describe('Console plugin tabs', () => {
  it('renders contextual content beside builtins and uses host selection and safe modal layering', () => {
    useExecutionStore.setState({ isRunning: false, lastResult: null });
    const select = vi.fn();
    const maximize = vi.fn();
    const close = vi.fn();
    const props = {
      selectedTab: 'fields',
      onSelectTab: select,
      maximized: true,
      onMaximizedChange: maximize,
      onClose: close,
      panelContext: { file: { id: 'a', type: 'ontology' } },
      tabs: [
        { id: 'fields', label: '字段', badgeCount: () => 3, render: () => <div>对象字段内容</div> },
      ],
    };
    const { rerender } = render(<Console {...props} />);
    expect(screen.getByText('对象字段内容')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '字段 3' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('host-bottom-panel')).toHaveStyle({ zIndex: '100' });
    fireEvent.click(screen.getByRole('button', { name: '还原控制台' }));
    expect(maximize).toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole('tab', { name: /^问题/ }));
    expect(select).toHaveBeenCalledWith('problems');
    fireEvent.click(screen.getByRole('button', { name: '关闭底部面板' }));
    expect(close).toHaveBeenCalledOnce();
    rerender(<Console {...props} maximized={false} />);
    expect(screen.getByTestId('host-bottom-panel').style.zIndex).toBe('');
  });
});
