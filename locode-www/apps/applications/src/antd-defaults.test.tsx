import '@testing-library/jest-dom/vitest';
import { act } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App, Button, ConfigProvider, Modal, type ModalProps } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { ApplicationsLocaleProvider, configureApplicationsAntdStaticMethods } from './locale';

beforeEach(async () => {
  const getComputedStyle = window.getComputedStyle;
  // jsdom cannot measure pseudo-element scrollbars; keep native element styling.
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => getComputedStyle(element));
  await changeLanguage('zh-CN');
  configureApplicationsAntdStaticMethods();
});

afterEach(async () => {
  cleanup();
  await act(async () => Modal.destroyAll());
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  ConfigProvider.config({ holderRender: (children) => children });
  await act(() => changeLanguage('zh-CN'));
  vi.restoreAllMocks();
});

async function clickOutside() {
  const dialog = await screen.findByRole('dialog');
  const wrapper = dialog.closest('.ant-modal-wrap')!;
  fireEvent.mouseDown(wrapper);
  fireEvent.mouseUp(wrapper);
  fireEvent.click(wrapper);
}

const overrides: { name: string; props: ModalProps; closes: boolean }[] = [
  { name: 'no page override', props: {}, closes: false },
  {
    name: 'page explicitly allows mask closing',
    props: { mask: { closable: true } },
    closes: true,
  },
  {
    name: 'page explicitly blocks mask closing',
    props: { mask: { closable: false } },
    closes: false,
  },
  { name: 'page uses maskClosable', props: { maskClosable: true }, closes: true },
  {
    name: 'mask.closable takes precedence over maskClosable',
    props: { mask: { closable: false }, maskClosable: true },
    closes: false,
  },
];

describe('application modal defaults', () => {
  it.each(overrides)('$name survives nested theme configuration', async ({ props, closes }) => {
    const onCancel = vi.fn();
    render(
      <ApplicationsLocaleProvider>
        <ConfigProvider theme={{ token: { motion: false } }}>
          <Modal open title="Dialog" onCancel={onCancel} {...props} />
        </ConfigProvider>
      </ApplicationsLocaleProvider>,
    );

    await clickOutside();
    expect(onCancel).toHaveBeenCalledTimes(closes ? 1 : 0);
  });

  it('preserves close button, cancel button and Escape handling', async () => {
    const onCancel = vi.fn();
    render(
      <ApplicationsLocaleProvider>
        <Modal open title="Dialog" onCancel={onCancel} />
      </ApplicationsLocaleProvider>,
    );
    const dialog = await screen.findByRole('dialog');
    await clickOutside();
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: '取 消' }));
    fireEvent.keyDown(dialog.closest('.ant-modal-wrap')!, { key: 'Escape', keyCode: 27 });
    expect(onCancel).toHaveBeenCalledTimes(3);
  });

  it.each([undefined, true, false])(
    'preserves the App modal hook override %s',
    async (closable) => {
      const onCancel = vi.fn();
      function HookDialog() {
        const { modal } = App.useApp();
        return (
          <Button
            onClick={() =>
              modal.confirm({
                title: 'Hook dialog',
                onCancel,
                ...(closable === undefined ? {} : { mask: { closable } }),
              })
            }
          >
            Open
          </Button>
        );
      }
      render(
        <ApplicationsLocaleProvider>
          <App>
            <HookDialog />
          </App>
        </ApplicationsLocaleProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Open' }));
      await clickOutside();
      expect(onCancel).toHaveBeenCalledTimes(closable ? 1 : 0);
    },
  );
});

describe('static modal methods', () => {
  it.each(['confirm', 'info', 'success', 'warning', 'error'] as const)(
    '%s does not close on outside clicks',
    async (method) => {
      const onCancel = vi.fn();
      act(() => {
        Modal[method]({ title: 'Static dialog', onCancel });
      });
      await clickOutside();
      expect(onCancel).not.toHaveBeenCalled();
    },
  );

  it.each([{ mask: { closable: true } }, { maskClosable: true }])(
    'honors explicit closing configuration %j',
    async (props) => {
      const onCancel = vi.fn();
      act(() => {
        Modal.confirm({ title: 'Static dialog', onCancel, ...props });
      });
      await clickOutside();
      await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    },
  );

  it('uses the current application language and follows language changes', async () => {
    act(() => {
      Modal.confirm({ title: 'Static dialog' });
    });
    await screen.findByRole('button', { name: '取 消' });
    await act(() => changeLanguage('en-US'));
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });
});
