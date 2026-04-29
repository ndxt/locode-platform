import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { beginPaletteDrag, readPaletteDragPayload, type PaletteDragPayload } from './PalettePanel';
import { PalettePanel, type PaletteGroup } from './PalettePanel';

function createDataTransferMock(initial: Record<string, string> = {}): DataTransfer {
  const store = new Map(Object.entries(initial));
  return {
    dropEffect: 'none',
    effectAllowed: 'all',
    files: [] as unknown as FileList,
    items: [] as unknown as DataTransferItemList,
    types: [],
    clearData(format?: string) {
      if (format) {
        store.delete(format);
        return;
      }
      store.clear();
    },
    getData(format: string) {
      return store.get(format) ?? '';
    },
    setData(format: string, data: string) {
      store.set(format, data);
    },
    setDragImage() {},
  } as unknown as DataTransfer;
}

describe('palette drag payload helpers', () => {
  it('encodes and decodes palette payloads through DataTransfer', () => {
    const payload: PaletteDragPayload = {
      kind: 'component',
      type: 'Button',
      label: '按钮',
      description: '普通按钮',
      icon: 'MousePointer2',
    };
    const dataTransfer = createDataTransferMock();
    const event = {
      dataTransfer,
    } as unknown as React.DragEvent<HTMLElement>;

    beginPaletteDrag(event, payload);

    expect(dataTransfer.effectAllowed).toBe('copy');
    expect(dataTransfer.getData('text/plain')).toBe('Button');
    expect(readPaletteDragPayload(dataTransfer)).toEqual(payload);
  });

  it('returns null for malformed payloads', () => {
    const dataTransfer = createDataTransferMock({
      'application/x-shenbi-palette-item': '{"kind":"component"}',
    });

    expect(readPaletteDragPayload(dataTransfer)).toBeNull();
  });
});

function createComponentGroup(): PaletteGroup {
  return {
    id: 'basic',
    name: 'Basic',
    items: [
      {
        id: 'Button',
        name: 'Button',
        description: 'Button component',
        dragPayload: {
          kind: 'component',
          type: 'Button',
          label: 'Button',
        },
      },
    ],
  };
}

function createPointerEvent(
  type: string,
  init: {
    pointerId: number;
    clientX: number;
    clientY: number;
    button?: number;
  },
) {
  const event = new Event(type, { bubbles: true, cancelable: true }) as Event & {
    pointerId: number;
    clientX: number;
    clientY: number;
    button: number;
  };
  Object.defineProperties(event, {
    pointerId: { value: init.pointerId },
    clientX: { value: init.clientX },
    clientY: { value: init.clientY },
    button: { value: init.button ?? 0 },
  });
  return event;
}

describe('PalettePanel pointer drag', () => {
  it('超过移动阈值后触发组件栏 pointer 拖拽并抑制点击插入', () => {
    const onInsert = vi.fn();
    const onStartPointerDrag = vi.fn();
    render(
      React.createElement(PalettePanel, {
        groups: [createComponentGroup()],
        onInsert,
        onStartPointerDrag,
      }),
    );

    const buttonLabel = screen.getByText('Button');
    fireEvent(
      buttonLabel,
      createPointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 10,
        clientY: 10,
      }),
    );
    fireEvent(
      window,
      createPointerEvent('pointermove', {
        pointerId: 1,
        clientX: 24,
        clientY: 10,
      }),
    );
    fireEvent.click(buttonLabel);

    expect(onStartPointerDrag).toHaveBeenCalledTimes(1);
    expect(onStartPointerDrag.mock.calls[0]?.[0]).toMatchObject({
      kind: 'component',
      type: 'Button',
    });
    expect(onStartPointerDrag.mock.calls[0]?.[2]).toMatchObject({
      pointerId: 1,
      clientX: 24,
      clientY: 10,
    });
    expect(onInsert).not.toHaveBeenCalled();
  });

  it('未超过移动阈值时仍按点击插入处理', () => {
    const onInsert = vi.fn();
    const onStartPointerDrag = vi.fn();
    render(
      React.createElement(PalettePanel, {
        groups: [createComponentGroup()],
        onInsert,
        onStartPointerDrag,
      }),
    );

    const buttonLabel = screen.getByText('Button');
    fireEvent(
      buttonLabel,
      createPointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 10,
        clientY: 10,
      }),
    );
    fireEvent(
      window,
      createPointerEvent('pointermove', {
        pointerId: 1,
        clientX: 12,
        clientY: 10,
      }),
    );
    fireEvent(
      window,
      createPointerEvent('pointerup', {
        pointerId: 1,
        clientX: 12,
        clientY: 10,
      }),
    );
    fireEvent.click(buttonLabel);

    expect(onStartPointerDrag).not.toHaveBeenCalled();
    expect(onInsert).toHaveBeenCalledTimes(1);
  });
});
