import React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SettingsWorkbenchView } from './SettingsWorkbenchView';

describe('SettingsWorkbenchView', () => {
  it('renders the application settings basic page', () => {
    const { container } = render(<SettingsWorkbenchView />);
    const text = container.textContent ?? '';

    expect(container.querySelector('main[aria-label="应用设置 - 资源配置"]')).toBeInTheDocument();
    expect(container.querySelector('[aria-label="保存"]')).toBeInTheDocument();
    expect(container.querySelector('.settings-workbench__split')).toBeInTheDocument();
    expect(text).toContain('品牌与外观');
    expect(text).toContain('访问与安全');
    expect(text).toContain('扩展脚本');
    expect(text).toContain('资源配置');
    expect(container.querySelector('[aria-label="导出应用"]')).toBeInTheDocument();
    expect(container.querySelector('[aria-label="删除应用"]')).toBeInTheDocument();
    expect(container.querySelector('.settings-table-panel__header')).not.toBeInTheDocument();
  }, 10000);

  it('updates local form controls without backend wiring', () => {
    const { container } = render(<SettingsWorkbenchView />);

    const appName = container.querySelector('#appName') as HTMLInputElement;
    fireEvent.change(appName, { target: { value: 'New App' } });
    expect(appName).toHaveValue('New App');

    const i18nSwitch = container.querySelector('#i18nEnabled') as HTMLElement;
    expect(i18nSwitch).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(i18nSwitch);
    expect(i18nSwitch).toHaveAttribute('aria-checked', 'false');

    const infoLevel = container.querySelector('input[type="radio"][value="INFO"]') as HTMLElement;
    fireEvent.click(infoLevel);
    expect(infoLevel).toBeChecked();
  });

  it('supports clipboard copy and resource tab switching', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    const { container } = render(<SettingsWorkbenchView />);

    fireEvent.click(container.querySelector('[aria-label="复制应用ID"]') as HTMLElement);
    expect(writeText).toHaveBeenCalledWith('zP8YUbn5QnWkJrIQDtKYcQ');

    const dictionaryTab = Array.from(container.querySelectorAll('.ant-tabs-tab-btn')).find(
      (node) => node.textContent === '字典配置',
    );
    fireEvent.click(dictionaryTab as HTMLElement);
    const text = container.textContent ?? '';
    expect(text).toContain('字典配置');
    expect(container.querySelector('.settings-table-panel')).toBeInTheDocument();
    expect(container.querySelector('[aria-label="引入字典"]')).toBeInTheDocument();
  }, 10000);
});
