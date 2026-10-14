import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { message } from 'antd';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLocodeAuthorizedFetch } from '../../../locode-shell/src/locode/runtime-api';
import { RuntimeAccessBoundary } from './access-feedback/RuntimeAccessBoundary';
import { FileUpload } from './FileUpload';
import { accessFeedbackText } from './access-feedback/access-feedback-text';

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('FileUpload guarded network access', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(['upload', 'download', 'delete', 'preview', 'thumbnail', 'metadata'] as const)(
    'preserves the page and files for a denied %s transport, with one public operation toast',
    async (operation) => {
      const rawMessage = 'No auth: file-management-secret-role';
      const transport = vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
        if (
          operation !== 'metadata' &&
          init?.method === 'GET' &&
          String(url).includes('/file/info/file/')
        ) {
          return json({ code: 0, data: { fileId: 'file-1', fileName: '材料.png' } });
        }
        // Upload/download denial envelopes can use HTTP 200; the guard reads a clone.
        return json({ code: 403, message: rawMessage }, operation === 'delete' ? 403 : 200);
      });
      const fetcher = createLocodeAuthorizedFetch(transport, { unauthorizedMode: 'throw' });
      const toast = vi.spyOn(message, 'error').mockImplementation(() => undefined as never);
      const warning = vi.spyOn(message, 'warning').mockImplementation(() => undefined as never);
      const success = vi.spyOn(message, 'success').mockImplementation(() => undefined as never);
      const opened = { opener: {}, location: { href: 'about:blank' }, close: vi.fn() };
      vi.spyOn(window, 'open').mockReturnValue(opened as unknown as Window);
      const onChange = vi.fn();
      const { container } = render(
        <RuntimeAccessBoundary fetcher={fetcher} pageName="材料登记">
          {() => (
            <div>
              <input aria-label="未提交说明" defaultValue="保留未提交输入" />
              <FileUpload
                apiPrefix="/apis"
                value="file-1"
                multiple={operation === 'upload'}
                listType={operation === 'thumbnail' ? 'picture' : 'text'}
                onChange={onChange}
                deleteOnRemove
              />
            </div>
          )}
        </RuntimeAccessBoundary>,
      );
      fireEvent.change(screen.getByLabelText('未提交说明'), {
        target: { value: '用户刚写的未提交说明' },
      });
      if (operation === 'upload') {
        fireEvent.change(container.querySelector('input[type="file"]')!, {
          target: { files: [new File(['content'], '材料.pdf')] },
        });
      } else if (operation === 'preview') {
        fireEvent.click(await screen.findByText('材料.png'));
      } else if (operation !== 'thumbnail' && operation !== 'metadata') {
        fireEvent.click(
          await screen.findByTitle(operation === 'delete' ? 'Remove file' : 'Download file'),
        );
      }
      await waitFor(() => expect(warning).toHaveBeenCalledOnce());
      expect(warning).toHaveBeenCalledWith({
        key: 'runtime-access-operation',
        content: accessFeedbackText('operationForbidden'),
      });
      expect(screen.queryByTestId('runtime-access-feedback')).not.toBeInTheDocument();
      expect(screen.getByLabelText('未提交说明')).toHaveValue('用户刚写的未提交说明');
      expect(
        await screen.findByText(operation === 'metadata' ? 'file-1' : '材料.png'),
      ).toBeInTheDocument();
      expect(screen.queryByText(rawMessage)).not.toBeInTheDocument();
      expect(container.querySelector('img[src*="/file/"]')).toBeNull();
      expect(toast).not.toHaveBeenCalled();
      expect(onChange).not.toHaveBeenCalled();
      expect(success).not.toHaveBeenCalled();
      if (operation === 'upload') {
        const init = transport.mock.calls.find(([url]) =>
          String(url).includes('/file/upload/whole?'),
        )?.[1];
        expect(init?.body).toBeInstanceOf(FormData);
        expect(new Headers(init?.headers).has('Content-Type')).toBe(false);
      }
      if (operation === 'preview') expect(opened.close).toHaveBeenCalledOnce();
    },
  );

  it('notifies an expired upload session without hiding the form', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json({ code: 401, message: 'private session detail' }, 401));
    const toast = vi.spyOn(message, 'error').mockImplementation(() => undefined as never);
    const warning = vi.spyOn(message, 'warning').mockImplementation(() => undefined as never);
    const { container } = render(
      <RuntimeAccessBoundary
        fetcher={createLocodeAuthorizedFetch(transport, { unauthorizedMode: 'throw' })}
      >
        {() => <FileUpload />}
      </RuntimeAccessBoundary>,
    );
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [new File(['content'], '材料.pdf')] },
    });
    await waitFor(() => expect(warning).toHaveBeenCalledOnce());
    expect(warning).toHaveBeenCalledWith({
      key: 'runtime-access-operation',
      content: accessFeedbackText('operationLogin'),
    });
    expect(screen.queryByTestId('runtime-access-feedback')).not.toBeInTheDocument();
    expect(container.querySelector('input[type="file"]')).not.toBeNull();
    expect(screen.queryByText('private session detail')).not.toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();
  });

  it('allows a later authorized download without losing the input after an operation denial', async () => {
    const NativeURL = URL;
    vi.stubGlobal(
      'URL',
      class extends NativeURL {
        static createObjectURL = vi.fn(() => 'blob:authorized-file');
        static revokeObjectURL = vi.fn();
      },
    );
    let downloads = 0;
    const transport = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (String(url).includes('/file/info/file/'))
        return json({ code: 0, data: { fileId: 'file-1', fileName: '原材料.pdf' } });
      downloads++;
      return downloads === 1
        ? json({ code: 403, message: 'No auth: download' }, 403)
        : new Response('authorized bytes', {
            headers: {
              'content-type': 'application/pdf',
              'content-disposition': 'attachment; filename="original.pdf"',
            },
          });
    });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const warning = vi.spyOn(message, 'warning').mockImplementation(() => undefined as never);
    render(
      <RuntimeAccessBoundary fetcher={transport}>
        {() => (
          <div>
            <input aria-label="未提交说明" defaultValue="" />
            <FileUpload value="file-1" />
          </div>
        )}
      </RuntimeAccessBoundary>,
    );
    fireEvent.change(screen.getByLabelText('未提交说明'), { target: { value: '用户待提交内容' } });
    fireEvent.click(await screen.findByTitle('Download file'));
    await waitFor(() => expect(warning).toHaveBeenCalledOnce());
    expect(click).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTitle('Download file'));
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(downloads).toBe(2);
    expect(screen.getByLabelText('未提交说明')).toHaveValue('用户待提交内容');
    expect(screen.getByText('原材料.pdf')).toBeInTheDocument();
    expect(screen.queryByTestId('runtime-access-feedback')).not.toBeInTheDocument();
    expect(warning).toHaveBeenCalledOnce();
  });
});
