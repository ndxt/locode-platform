import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEVICE_PRESETS } from '../canvas/constants';
import { DevicePreviewBar } from './DevicePreviewBar';

const noop = vi.fn();

function renderBar(overrides: Partial<React.ComponentProps<typeof DevicePreviewBar>> = {}) {
  return render(
    <DevicePreviewBar
      presets={DEVICE_PRESETS}
      activeDeviceId="desktop"
      stageWidth={1200}
      viewportMode="fixed"
      widthMode="fixed"
      widthLabel="1200"
      heightLabel="800"
      scale={1}
      showDeviceFrame={false}
      hasFrame
      onSelectDevice={noop}
      onChangeWidth={noop}
      onChangeHeight={noop}
      onToggleFrame={noop}
      onSelectScale={noop}
      onFit={noop}
      {...overrides}
    />,
  );
}

describe('DevicePreviewBar', () => {
  it('shows fixed viewport dimensions', () => {
    renderBar();

    expect(screen.getByText('1200')).toBeInTheDocument();
    expect(screen.getByText('800')).toBeInTheDocument();
  });

  it('shows content fill viewport dimensions as 100% x auto', () => {
    renderBar({
      viewportMode: 'content',
      widthMode: 'fill',
      widthLabel: '100%',
      heightLabel: 'auto',
    });

    expect(screen.getAllByText('100%').length).toBeGreaterThan(0);
    expect(screen.getByText('auto')).toBeInTheDocument();
  });

  it('shows content fixed-width viewport dimensions as px x auto', () => {
    renderBar({
      stageWidth: 640,
      viewportMode: 'content',
      widthMode: 'fixed',
      widthLabel: '640',
      heightLabel: 'auto',
    });

    expect(screen.getByText('640')).toBeInTheDocument();
    expect(screen.getByText('auto')).toBeInTheDocument();
  });
});
