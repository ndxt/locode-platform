import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '@shenbi/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { Focus } from 'lucide-react';
import { CanvasToolRail } from './CanvasToolRail';

function createProps() {
  return {
    activeTool: 'select' as const,
    spacePanActive: false,
    focusSelectionDisabled: false,
    onSelectTool: vi.fn(),
    onPanTool: vi.fn(),
    onFit: vi.fn(),
    onFocusSelection: vi.fn(),
  };
}

describe('CanvasToolRail', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en-US');
  });

  afterEach(async () => {
    await i18n.changeLanguage('zh-CN');
  });

  it('keeps fit and focus actions without a separate center action', () => {
    const props = createProps();
    render(<CanvasToolRail {...props} />);

    fireEvent.click(screen.getByTitle('Fit View (Shift+1)'));
    fireEvent.click(screen.getByTitle('Focus Selected Node (Shift+3)'));
    expect(props.onFit).toHaveBeenCalledOnce();
    expect(props.onFocusSelection).toHaveBeenCalledOnce();
    expect(screen.queryByTitle('Center Stage (Shift+2)')).toBeNull();
  });

  it('renders custom secondary actions when provided', () => {
    const onCustomAction = vi.fn();
    const onPointerEnter = vi.fn();
    const onPointerLeave = vi.fn();

    render(
      <CanvasToolRail
        {...createProps()}
        actions={[
          {
            id: 'fit',
            title: 'Fit Graph',
            icon: <Focus size={14} />,
            onClick: onCustomAction,
            onPointerEnter,
            onPointerLeave,
          },
        ]}
      />,
    );

    const button = screen.getByTitle('Fit Graph');
    fireEvent.pointerEnter(button);
    fireEvent.pointerLeave(button);
    fireEvent.click(button);
    expect(onCustomAction).toHaveBeenCalledTimes(1);
    expect(onPointerEnter).toHaveBeenCalledOnce();
    expect(onPointerLeave).toHaveBeenCalledOnce();
    expect(screen.queryByTitle('Center Stage (Shift+2)')).toBeNull();
  });
});
