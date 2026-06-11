import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SettingsWorkbenchView } from './SettingsWorkbenchView';

describe('SettingsWorkbenchView', () => {
  it('renders the application settings basic page', () => {
    render(<SettingsWorkbenchView />);

    expect(screen.getByRole('heading', { name: '应用设置' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '保存' })).toBeInTheDocument();
    expect(screen.getByText('应用基础信息')).toBeInTheDocument();
    expect(screen.getByText('品牌与外观')).toBeInTheDocument();
    expect(screen.getByText('访问与安全')).toBeInTheDocument();
    expect(screen.getByText('扩展脚本')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '导出应用' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '删除应用' })).toBeInTheDocument();
  });

  it('updates local form controls without backend wiring', () => {
    render(<SettingsWorkbenchView />);

    const appName = screen.getByLabelText('应用名称');
    fireEvent.change(appName, { target: { value: 'New App' } });
    expect(appName).toHaveValue('New App');

    const i18nSwitch = screen.getByRole('switch', { name: '国际化' });
    expect(i18nSwitch).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(i18nSwitch);
    expect(i18nSwitch).toHaveAttribute('aria-checked', 'false');

    const infoLevel = screen.getByRole('radio', { name: 'INFO' });
    fireEvent.click(infoLevel);
    expect(infoLevel).toBeChecked();
  });

  it('supports clipboard copy and tab switching', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    render(<SettingsWorkbenchView />);

    fireEvent.click(screen.getByRole('button', { name: '复制应用ID' }));
    expect(writeText).toHaveBeenCalledWith('zP8YUbn5QnWkJrIQDtKYcQ');

    fireEvent.click(screen.getByRole('button', { name: '资源配置' }));
    expect(screen.getByRole('heading', { name: '资源配置' })).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.queryByText('应用基础信息')).not.toBeInTheDocument();
  });
});
