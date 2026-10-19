import * as React from 'react';
import { createPortal } from 'react-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FLOATING_AUXILIARY_PANEL_MIN_HEIGHT,
  FLOATING_AUXILIARY_PANEL_MIN_WIDTH,
  FloatingAuxiliaryPanelFrame,
  clampFloatingAuxiliaryPanelBounds,
  type FloatingAuxiliaryPanelBounds,
} from './FloatingAuxiliaryPanelFrame';

const START_BOUNDS: FloatingAuxiliaryPanelBounds = {
  x: 100,
  y: 100,
  width: 400,
  height: 400,
};

describe('FloatingAuxiliaryPanelFrame', () => {
  let requestAnimationFrameSpy: ReturnType<typeof vi.spyOn>;
  let cancelAnimationFrameSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    requestAnimationFrameSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation(() => 1);
    cancelAnimationFrameSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  });

  afterEach(() => {
    requestAnimationFrameSpy.mockRestore();
    cancelAnimationFrameSpy.mockRestore();
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  });

  it('将浮窗限制在 16px 边界内并执行 360x320 最小尺寸', () => {
    expect(
      clampFloatingAuxiliaryPanelBounds(
        { x: -100, y: 900, width: 120, height: 100 },
        { width: 1000, height: 800 },
      ),
    ).toEqual({
      x: 16,
      y: 464,
      width: FLOATING_AUXILIARY_PANEL_MIN_WIDTH,
      height: FLOATING_AUXILIARY_PANEL_MIN_HEIGHT,
    });
  });

  it('工作区缩小时会自动收缩并夹紧浮窗', () => {
    const onCommit = vi.fn();
    const size = { width: 1000, height: 800 };
    const container = createContainer(size);
    const containerRef = { current: container };
    render(
      <FloatingAuxiliaryPanelFrame
        containerRef={containerRef}
        dockedWidth={420}
        floatable
        floating
        floatingBounds={START_BOUNDS}
        label="Assistant"
        popOutLabel="Pop out Assistant"
        restoreDockLabel="Dock Assistant"
        onDockedResizeStart={vi.fn()}
        onFloatingBoundsCommit={onCommit}
        onToggleFloating={vi.fn()}
      >
        {() => <div>Panel body</div>}
      </FloatingAuxiliaryPanelFrame>,
    );

    size.width = 500;
    size.height = 400;
    fireEvent(window, new Event('resize'));

    expect(onCommit).toHaveBeenLastCalledWith({ x: 84, y: 16, width: 400, height: 368 });
  });

  it('拖动时仅更新 DOM，结束后才提交边界', () => {
    const onCommit = vi.fn();
    let flushAnimationFrame: FrameRequestCallback | undefined;
    requestAnimationFrameSpy.mockImplementationOnce((callback) => {
      flushAnimationFrame = callback;
      return 1;
    });
    renderFrame({ onCommit });

    const handle = screen.getByText('Assistant').closest('[data-auxiliary-panel-drag-handle]');
    expect(handle).not.toBeNull();
    const setPointerCapture = vi.fn();
    const releasePointerCapture = vi.fn();
    Object.assign(handle!, {
      setPointerCapture,
      hasPointerCapture: () => true,
      releasePointerCapture,
    });
    dispatchPointer(handle!, 'pointerdown', { pointerId: 1, clientX: 100, clientY: 100 });
    dispatchPointer(document, 'pointermove', { pointerId: 1, clientX: 180, clientY: 140 });
    expect(onCommit).not.toHaveBeenCalled();
    flushAnimationFrame?.(0);
    expect(handle?.closest('[data-auxiliary-panel-mode]')).toHaveStyle({
      transform: 'translate3d(180px, 140px, 0)',
    });
    expect(onCommit).not.toHaveBeenCalled();
    dispatchPointer(document, 'pointerup', { pointerId: 1, clientX: 180, clientY: 140 });

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith({ x: 180, y: 140, width: 400, height: 400 });
    expect(setPointerCapture).toHaveBeenCalledWith(1);
    expect(releasePointerCapture).toHaveBeenCalledWith(1);
  });

  it('交互结束时会按最新工作区尺寸再次夹紧边界', () => {
    const onCommit = vi.fn();
    const size = { width: 1000, height: 800 };
    const containerRef = { current: createContainer(size) };
    render(
      <FloatingAuxiliaryPanelFrame
        containerRef={containerRef}
        dockedWidth={420}
        floatable
        floating
        floatingBounds={START_BOUNDS}
        label="Assistant"
        popOutLabel="Pop out Assistant"
        restoreDockLabel="Dock Assistant"
        onDockedResizeStart={vi.fn()}
        onFloatingBoundsCommit={onCommit}
        onToggleFloating={vi.fn()}
      >
        {() => <div>Panel body</div>}
      </FloatingAuxiliaryPanelFrame>,
    );

    const handle = screen.getByText('Assistant').closest('[data-auxiliary-panel-drag-handle]');
    dispatchPointer(handle!, 'pointerdown', { pointerId: 4, clientX: 100, clientY: 100 });
    dispatchPointer(document, 'pointermove', { pointerId: 4, clientX: 700, clientY: 500 });
    size.width = 500;
    size.height = 400;
    dispatchPointer(document, 'pointerup', { pointerId: 4, clientX: 700, clientY: 500 });

    expect(onCommit).toHaveBeenCalledWith({ x: 84, y: 16, width: 400, height: 368 });
  });

  it.each(['lostpointercapture', 'blur'] as const)(
    '%s 会取消交互并恢复全局页面状态',
    (termination) => {
      const onCommit = vi.fn();
      const iframe = document.createElement('iframe');
      iframe.style.pointerEvents = 'auto';
      document.body.appendChild(iframe);
      document.body.style.cursor = 'crosshair';
      document.body.style.userSelect = 'text';
      renderFrame({ onCommit });

      const handle = screen.getByText('Assistant').closest('[data-auxiliary-panel-drag-handle]');
      dispatchPointer(handle!, 'pointerdown', { pointerId: 5, clientX: 100, clientY: 100 });
      dispatchPointer(document, 'pointermove', { pointerId: 5, clientX: 180, clientY: 140 });
      expect(document.body.style.cursor).toBe('grabbing');
      expect(document.body.style.userSelect).toBe('none');
      expect(iframe.style.pointerEvents).toBe('none');

      if (termination === 'lostpointercapture') {
        dispatchPointer(handle!, 'lostpointercapture', {
          pointerId: 5,
          clientX: 180,
          clientY: 140,
        });
      } else {
        fireEvent(window, new Event('blur'));
      }

      expect(onCommit).not.toHaveBeenCalled();
      expect(handle?.parentElement?.parentElement).toHaveStyle({
        transform: 'translate3d(100px, 100px, 0)',
      });
      expect(document.body.style.cursor).toBe('crosshair');
      expect(document.body.style.userSelect).toBe('text');
      expect(iframe.style.pointerEvents).toBe('auto');
      dispatchPointer(document, 'pointerup', { pointerId: 5, clientX: 180, clientY: 140 });
      expect(onCommit).not.toHaveBeenCalled();
      iframe.remove();
    },
  );

  it('浮窗提供命名 dialog 语义且外扩缩放命中区不会被裁剪', () => {
    renderFrame({ onCommit: vi.fn() });

    const frame = screen.getByRole('dialog', { name: 'Assistant' });
    expect(frame).toHaveAttribute('aria-modal', 'false');
    expect(frame).toHaveClass('overflow-visible');
    expect(frame.firstElementChild).toHaveClass('overflow-hidden');
    expect(screen.getByRole('heading', { name: 'Assistant' })).toBeInTheDocument();
    expect(frame.querySelector('[data-auxiliary-panel-resize="e"]')).toHaveClass('-right-2', 'w-4');
  });

  it.each([
    ['n', { x: 100, y: 130, width: 400, height: 370 }],
    ['ne', { x: 100, y: 130, width: 420, height: 370 }],
    ['e', { x: 100, y: 100, width: 420, height: 400 }],
    ['se', { x: 100, y: 100, width: 420, height: 430 }],
    ['s', { x: 100, y: 100, width: 400, height: 430 }],
    ['sw', { x: 120, y: 100, width: 380, height: 430 }],
    ['w', { x: 120, y: 100, width: 380, height: 400 }],
    ['nw', { x: 120, y: 130, width: 380, height: 370 }],
  ] as const)('支持 %s 方向缩放', (direction, expected) => {
    const onCommit = vi.fn();
    renderFrame({ onCommit });

    const handle = document.querySelector(`[data-auxiliary-panel-resize="${direction}"]`);
    expect(handle).not.toBeNull();
    dispatchPointer(handle!, 'pointerdown', { pointerId: 2, clientX: 100, clientY: 100 });
    dispatchPointer(document, 'pointermove', { pointerId: 2, clientX: 120, clientY: 130 });
    dispatchPointer(document, 'pointerup', { pointerId: 2, clientX: 120, clientY: 130 });

    expect(onCommit).toHaveBeenLastCalledWith(expected);
  });

  it('停靠和浮动切换保留标题栏 portal、面板状态且操作区不会触发拖动', () => {
    let mounts = 0;
    function StatefulPanel({ target }: { target: HTMLElement | null }) {
      const [actions, setActions] = React.useState(0);
      React.useEffect(() => {
        mounts += 1;
      }, []);
      return (
        <>
          <input aria-label="draft" defaultValue="保留的草稿" />
          {target
            ? createPortal(
                <button type="button" onClick={() => setActions((value) => value + 1)}>
                  Header action {actions}
                </button>,
                target,
              )
            : null}
        </>
      );
    }
    const containerRef = { current: createContainer() };
    const props = {
      containerRef,
      dockedWidth: 420,
      floatable: true,
      floatingBounds: START_BOUNDS,
      label: 'Assistant',
      popOutLabel: 'Pop out Assistant',
      restoreDockLabel: 'Dock Assistant',
      onDockedResizeStart: vi.fn(),
      onFloatingBoundsCommit: vi.fn(),
      onToggleFloating: vi.fn(),
    };
    const view = render(
      <FloatingAuxiliaryPanelFrame {...props} floating={false}>
        {(target) => <StatefulPanel target={target} />}
      </FloatingAuxiliaryPanelFrame>,
    );
    fireEvent.change(screen.getByLabelText('draft'), { target: { value: '尚未发送' } });
    const actionsContainer = screen.getByRole('button', { name: 'Header action 0' }).parentElement;
    expect(actionsContainer).toHaveAttribute('data-auxiliary-panel-header-actions', 'true');
    expect(actionsContainer?.parentElement).toContainElement(
      screen.getByRole('heading', { name: 'Assistant' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Header action 0' }));

    view.rerender(
      <FloatingAuxiliaryPanelFrame {...props} floating>
        {(target) => <StatefulPanel target={target} />}
      </FloatingAuxiliaryPanelFrame>,
    );

    expect(mounts).toBe(1);
    expect(screen.getByLabelText('draft')).toHaveValue('尚未发送');
    expect(screen.getByRole('button', { name: 'Header action 1' }).parentElement).toBe(
      actionsContainer,
    );
    dispatchPointer(actionsContainer!, 'pointerdown', {
      pointerId: 8,
      clientX: 100,
      clientY: 100,
    });
    dispatchPointer(document, 'pointermove', { pointerId: 8, clientX: 180, clientY: 140 });
    dispatchPointer(document, 'pointerup', { pointerId: 8, clientX: 180, clientY: 140 });
    expect(props.onFloatingBoundsCommit).not.toHaveBeenCalled();
    expect(document.body.style.cursor).not.toBe('grabbing');
  });
});

function renderFrame({ onCommit }: { onCommit: (bounds: FloatingAuxiliaryPanelBounds) => void }) {
  const containerRef = { current: createContainer() };
  return render(
    <FloatingAuxiliaryPanelFrame
      containerRef={containerRef}
      dockedWidth={420}
      floatable
      floating
      floatingBounds={START_BOUNDS}
      label="Assistant"
      popOutLabel="Pop out Assistant"
      restoreDockLabel="Dock Assistant"
      onDockedResizeStart={vi.fn()}
      onFloatingBoundsCommit={onCommit}
      onToggleFloating={vi.fn()}
    >
      {() => <div>Panel body</div>}
    </FloatingAuxiliaryPanelFrame>,
  );
}

function createContainer(size = { width: 1000, height: 800 }): HTMLDivElement {
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', {
    configurable: true,
    get: () => size.width,
  });
  Object.defineProperty(container, 'clientHeight', {
    configurable: true,
    get: () => size.height,
  });
  container.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: size.width,
      bottom: size.height,
      width: size.width,
      height: size.height,
      toJSON: () => ({}),
    }) as DOMRect;
  return container;
}

function dispatchPointer(
  target: EventTarget,
  type: 'lostpointercapture' | 'pointerdown' | 'pointermove' | 'pointerup',
  init: { pointerId: number; clientX: number; clientY: number },
) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    pointerId: { value: init.pointerId },
    clientX: { value: init.clientX },
    clientY: { value: init.clientY },
    button: { value: 0 },
  });
  target.dispatchEvent(event);
}
