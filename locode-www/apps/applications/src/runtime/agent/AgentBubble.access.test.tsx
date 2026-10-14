import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RuntimeAccessBoundary } from '../access-feedback/RuntimeAccessBoundary';
import { AgentBubble } from './AgentBubble';
import { AgentRuntimeContext } from './agent-runtime-context';
import { message } from 'antd';
import { accessFeedbackText } from '../access-feedback/access-feedback-text';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as typeof ResizeObserver;

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('AgentBubble attachment access', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([200, 403])(
    'keeps inputs, session and old attachments when a batch upload is denied with HTTP %s',
    async (status) => {
      const uploadFetch = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(json({ code: 0, data: { fileId: 'old-file' } }))
        .mockResolvedValue(json({ code: 403, message: 'No auth: private file role' }, status));
      const agentFetch = vi
        .fn<typeof fetch>()
        .mockImplementation(async (url) =>
          String(url).endsWith('/sessions')
            ? json({ sessionId: 'session-1' })
            : json({ attachmentId: 'old-attachment', fileId: 'old-file', name: '旧附件.pdf' }),
        );
      const warning = vi.spyOn(message, 'warning').mockImplementation(() => undefined as never);
      const { container } = render(
        <RuntimeAccessBoundary fetcher={uploadFetch}>
          {() => (
            <AgentRuntimeContext.Provider value={{ fetcher: agentFetch, applicationId: 'app' }}>
              <AgentBubble
                agentProfileId="assistant"
                displayMode="inline"
                showConversationList={false}
              />
            </AgentRuntimeContext.Provider>
          )}
        </RuntimeAccessBoundary>,
      );
      fireEvent.change(container.querySelector('input[type="file"]')!, {
        target: { files: [new File(['old content'], '旧附件.pdf')] },
      });
      await screen.findByLabelText('旧附件.pdf');
      const input = screen.getByPlaceholderText('输入问题，Shift + Enter 换行');
      fireEvent.change(input, { target: { value: '待发送的原输入' } });
      fireEvent.change(container.querySelector('input[type="file"]')!, {
        target: {
          files: [new File(['content'], '材料.pdf'), new File(['other'], '未发起材料.pdf')],
        },
      });
      await waitFor(() =>
        expect(screen.getAllByText(accessFeedbackText('operationForbidden'))).toHaveLength(2),
      );
      expect(screen.queryByTestId('runtime-access-feedback')).not.toBeInTheDocument();
      expect(input).toHaveValue('待发送的原输入');
      expect(input).toBeEnabled();
      expect(screen.getByLabelText('旧附件.pdf')).toBeInTheDocument();
      expect(screen.getByLabelText('材料.pdf')).toBeInTheDocument();
      expect(screen.getByLabelText('未发起材料.pdf')).toBeInTheDocument();
      expect(warning).toHaveBeenCalledOnce();
      expect(screen.queryByText('No auth: private file role')).not.toBeInTheDocument();
      expect(uploadFetch).toHaveBeenCalledTimes(2);
      expect(agentFetch).toHaveBeenCalledTimes(2);
      expect(
        agentFetch.mock.calls.filter(([url]) => String(url).endsWith('/sessions')),
      ).toHaveLength(1);
      expect(String(agentFetch.mock.calls[0]?.[0])).toMatch(/\/sessions$/);
      expect(uploadFetch.mock.calls[1]?.[1]?.body).toBeInstanceOf(FormData);
    },
  );

  it('keeps an ordinary attachment upload failure in the attachment feedback', async () => {
    const uploadFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json({ code: 500, message: 'file storage unavailable' }, 500));
    const agentFetch = vi.fn<typeof fetch>().mockResolvedValue(json({ sessionId: 'session-1' }));
    const { container } = render(
      <RuntimeAccessBoundary fetcher={uploadFetch}>
        {() => (
          <AgentRuntimeContext.Provider value={{ fetcher: agentFetch, applicationId: 'app' }}>
            <AgentBubble
              agentProfileId="assistant"
              displayMode="inline"
              showConversationList={false}
            />
          </AgentRuntimeContext.Provider>
        )}
      </RuntimeAccessBoundary>,
    );
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [new File(['content'], '材料.pdf')] },
    });
    await screen.findByText('file storage unavailable');
    expect(screen.queryByTestId('runtime-access-feedback')).not.toBeInTheDocument();
  });

  it('preserves chat attachment authorization failure without classifying the page as denied', async () => {
    const uploadFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json({ code: 0, data: { fileId: 'uploaded-1' } }));
    const agentFetch = vi
      .fn<typeof fetch>()
      .mockImplementation(async (url) =>
        String(url).endsWith('/sessions')
          ? json({ sessionId: 'session-1' })
          : json({ error: 'chat attachment forbidden' }, 403),
      );
    const { container } = render(
      <RuntimeAccessBoundary fetcher={uploadFetch}>
        {() => (
          <AgentRuntimeContext.Provider value={{ fetcher: agentFetch, applicationId: 'app' }}>
            <AgentBubble
              agentProfileId="assistant"
              displayMode="inline"
              showConversationList={false}
            />
          </AgentRuntimeContext.Provider>
        )}
      </RuntimeAccessBoundary>,
    );
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [new File(['content'], '材料.pdf')] },
    });
    await waitFor(() => expect(agentFetch).toHaveBeenCalledTimes(2));
    await screen.findByText('chat attachment forbidden');
    expect(screen.queryByTestId('runtime-access-feedback')).not.toBeInTheDocument();
  });
});
