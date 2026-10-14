import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { ResourcePanel } from '../../../packages/editor-ui/src/ui/ResourcePanel';
import { Console } from '../../../packages/editor-ui/src/ui/Console';
import { DevicePreviewBar } from '@shenbi/editor-ui/canvas-preview';

afterEach(async () => {
  cleanup();
  await changeLanguage('zh-CN');
});

describe('platform UI with real bilingual resources', () => {
  it('refreshes the empty Problems message without remounting the console', async () => {
    await changeLanguage('zh-CN');
    render(
      <Console
        selectedTab="problems"
        activeFile={{ fileId: 'empty-problems-page', fileType: 'page' }}
      />,
    );
    const panel = screen.getByTestId('host-bottom-panel');
    expect(screen.getByText('当前文件没有问题。')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^问题/ })).toHaveAttribute('aria-selected', 'true');

    await act(async () => {
      await changeLanguage('en-US');
    });
    expect(screen.getByText('No problems in current file.')).toBeInTheDocument();
    expect(screen.queryByText('当前文件没有问题。')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^Problems/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('host-bottom-panel')).toBe(panel);

    await act(async () => {
      await changeLanguage('zh-CN');
    });
    expect(screen.getByText('当前文件没有问题。')).toBeInTheDocument();
    expect(screen.queryByText('No problems in current file.')).not.toBeInTheDocument();
    expect(screen.getByTestId('host-bottom-panel')).toBe(panel);
  });

  it('refreshes resource actions and notices in both languages', async () => {
    await changeLanguage('zh-CN');
    render(<ResourcePanel />);
    expect(screen.getByRole('button', { name: '新建文件夹' })).toBeInTheDocument();
    expect(screen.getByText('就绪')).toBeInTheDocument();
    await act(async () => {
      await changeLanguage('en-US');
    });
    expect(screen.getByRole('button', { name: 'New folder' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload files' })).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.queryByText('就绪')).not.toBeInTheDocument();
  });

  it('keeps an uncommitted device size input while updating canvas actions', async () => {
    await changeLanguage('zh-CN');
    const onChangeWidth = vi.fn();
    render(
      <DevicePreviewBar
        presets={[]}
        activeDeviceId="custom"
        stageWidth={1200}
        viewportMode="fixed"
        widthMode="fixed"
        widthLabel="1200"
        heightLabel="1080"
        scale={1}
        showDeviceFrame={false}
        hasFrame={false}
        onSelectDevice={vi.fn()}
        onChangeWidth={onChangeWidth}
        onChangeHeight={vi.fn()}
        onToggleFrame={vi.fn()}
        onSelectScale={vi.fn()}
        onFit={vi.fn()}
        onOpenRuntimePage={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText('1200'));
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: '1440' } });
    await act(async () => {
      await changeLanguage('en-US');
    });
    expect(screen.getByRole('textbox')).toBe(input);
    expect(input).toHaveValue('1440');
    expect(screen.getByRole('button', { name: 'Open runtime page' })).toBeInTheDocument();
    expect(onChangeWidth).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChangeWidth).toHaveBeenCalledWith(1440);
  });
});
