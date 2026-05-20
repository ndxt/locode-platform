import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TitleBar } from './TitleBar';

function renderTitleBar(overrides: Partial<React.ComponentProps<typeof TitleBar>> = {}) {
  return render(
    <TitleBar
      theme="light"
      onToggleTheme={vi.fn()}
      locale="zh-CN"
      onChangeLocale={vi.fn()}
      showSidebar
      onToggleSidebar={vi.fn()}
      showInspector
      onToggleInspector={vi.fn()}
      showConsole={false}
      onToggleConsole={vi.fn()}
      showAssistantPanel={false}
      onToggleAssistantPanel={vi.fn()}
      isMaximized={false}
      onToggleMaximize={vi.fn()}
      title="考勤管理系统"
      {...overrides}
    />,
  );
}

describe('TitleBar', () => {
  it('uses tenant metadata instead of the backend resource subtitle in Locode mode', () => {
    const { container } = renderTitleBar({
      subtitle: '后台资源',
      tenantName: '南大先腾',
    });

    expect(screen.getByText('南大先腾')).toBeInTheDocument();
    expect(screen.queryByText('后台资源')).toBeNull();
    expect(container.querySelector('.lucide-git-branch')).toBeNull();
  });
});
