import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import { AgentFormPanel, type AgentFormPanelHandle } from './AgentFormPanel';
import { CapabilityStore } from './capability-store';
import { createAgentRuntimeClient } from './agent-runtime-client';

afterEach(cleanup);
it('retries a failed restore without dispatching, cancelling or losing the persisted receipt', async () => {
  let unavailable = true;
  const transport = vi.fn<typeof fetch>(async () =>
    unavailable
      ? Response.json({ error: 'Scope verification unavailable.' }, { status: 503 })
      : Response.json({
          form: {
            ...initial,
            execution: { status: 'received', result: { code: 0, message: '已保存的回执' } },
          },
        }),
  );
  const client = createAgentRuntimeClient({ fetcher: transport });
  const scope = new CapabilityStore(
    { userCode: 'A', topUnit: 'tenant', applicationId: 'app', loginEpoch: 'retry-restore' },
    transport,
  );
  const onCancelled = vi.fn();
  render(
    <AgentFormPanel
      client={client}
      scope={scope}
      sessionId="s"
      busy={false}
      fallbackRevision="saved"
      panelRef={createRef()}
      onCancelled={onCancelled}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: '重新读取' }));
  await waitFor(() => expect(transport).toHaveBeenCalledTimes(2));
  expect(await screen.findByRole('button', { name: '重新读取' })).toBeEnabled();
  unavailable = false;
  fireEvent.click(screen.getByRole('button', { name: '重新读取' }));
  await screen.findByText('已保存的回执');
  expect(screen.queryByRole('button', { name: '重新读取' })).not.toBeInTheDocument();
  expect(screen.queryByText(/暂时无法读取参数或回执/)).not.toBeInTheDocument();
  expect(
    transport.mock.calls.every(
      ([url, init]) =>
        String(url).endsWith('/sessions/s/form') && (!init?.method || init.method === 'GET'),
    ),
  ).toBe(true);
  expect(onCancelled).not.toHaveBeenCalled();
});
const initial = {
  formId: 'a'.repeat(32),
  revision: 'b'.repeat(32),
  optApiId: 'save',
  definitionDigest: 'c'.repeat(64),
  title: '填写申请',
  inputSchema: {
    type: 'object',
    properties: { purpose: { type: 'string', title: '用途', minLength: 1 } },
    required: ['purpose'],
  },
  values: { purpose: '原值' },
  executionEnabled: false,
  expiresAt: '2099-01-01',
};
function fixture() {
  let saved = structuredClone(initial);
  let denied = false;
  const transport = vi.fn<typeof fetch>(async (_url, init) => {
    if (denied) return Response.json({ error: 'denied' }, { status: 403 });
    if (init?.method === 'PUT') {
      const body = JSON.parse(String(init.body));
      expect(body.revision).toBe(saved.revision);
      saved = { ...saved, revision: 'd'.repeat(32), values: body.values };
    }
    return Response.json({ form: saved });
  });
  const client = createAgentRuntimeClient({ fetcher: transport });
  const scope = new CapabilityStore(
    { userCode: 'A', topUnit: 'tenant', applicationId: 'app', loginEpoch: '1' },
    transport,
  );
  return {
    client,
    scope,
    transport,
    deny: () => {
      denied = true;
    },
  };
}
it('autosaves partial edits and reloads a persisted form after remount', async () => {
  const f = fixture();
  const ref = createRef<AgentFormPanelHandle>();
  const view = () => (
    <AgentFormPanel {...f} sessionId="s" busy={false} panelRef={ref} onCancelled={vi.fn()} />
  );
  const mounted = render(view());
  fireEvent.click(await screen.findByText('修改用途'));
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: '' } });
  await waitFor(() =>
    expect(f.transport.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true),
  );
  await waitFor(() => expect(ref.current).toBeTruthy());
  mounted.unmount();
  render(view());
  await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
  expect(f.transport.mock.calls.every(([url]) => String(url).endsWith('/sessions/s/form'))).toBe(
    true,
  );
});
it('failed save preserves input and blocks navigation flush', async () => {
  const f = fixture();
  const ref = createRef<AgentFormPanelHandle>();
  render(<AgentFormPanel {...f} sessionId="s" busy={false} panelRef={ref} onCancelled={vi.fn()} />);
  fireEvent.click(await screen.findByText('修改用途'));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '保留我的输入' } });
  f.deny();
  await screen.findByText(/暂时无法同步/);
  expect(screen.getByRole('textbox')).toHaveValue('保留我的输入');
  expect(await ref.current!.flush()).toBe(false);
});
it('does not display cached values when a remount is no longer authorized', async () => {
  const f = fixture();
  const ref = createRef<AgentFormPanelHandle>();
  const view = () => (
    <AgentFormPanel {...f} sessionId="s" busy={false} panelRef={ref} onCancelled={vi.fn()} />
  );
  const mounted = render(view());
  fireEvent.click(await screen.findByText('修改用途'));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '秘密输入' } });
  f.deny();
  mounted.unmount();
  render(view());
  await screen.findByText(/暂时无法读取参数或回执/);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

it('submits a complete call with one click, no prepare/save/confirm step', async () => {
  const transport = vi.fn<typeof fetch>(async (url, init) => {
    if (String(url).endsWith('/submit')) {
      expect(JSON.parse(String(init?.body))).toEqual({ revision: initial.revision });
      return Response.json({
        form: {
          ...initial,
          executionEnabled: true,
          execution: { status: 'received', result: { code: 0, data: { 单号: 'sample' } } },
        },
      });
    }
    return Response.json({ form: { ...initial, executionEnabled: true } });
  });
  const client = createAgentRuntimeClient({ fetcher: transport });
  const scope = new CapabilityStore(
    { userCode: 'A', topUnit: 'tenant', applicationId: 'app', loginEpoch: 'submit' },
    transport,
  );
  render(
    <AgentFormPanel
      client={client}
      scope={scope}
      sessionId="s"
      busy={false}
      panelRef={createRef()}
      onCancelled={vi.fn()}
    />,
  );
  const submit = await screen.findByRole('button', { name: /^提\s*交$/ });
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  fireEvent.click(submit);
  fireEvent.click(submit);
  await screen.findByText('已收到接口返回');
  expect(transport.mock.calls.filter(([url]) => String(url).endsWith('/submit'))).toHaveLength(1);
  expect(transport.mock.calls.some(([url]) => /onetime|prepare|confirm/.test(String(url)))).toBe(
    false,
  );
  expect(screen.queryByRole('button', { name: /^提\s*交$/ })).not.toBeInTheDocument();
});

it.each([0, 701])(
  'distinguishes async acceptance from business result and errors (%s)',
  async (code) => {
    const transport = vi.fn<typeof fetch>(async () =>
      Response.json({
        form: {
          ...initial,
          executionEnabled: true,
          execution: {
            status: 'received',
            asyncRun: true,
            result: { code, message: code === 0 ? 'queued' : 'rejected' },
          },
        },
      }),
    );
    const client = createAgentRuntimeClient({ fetcher: transport });
    const scope = new CapabilityStore(
      { userCode: 'A', topUnit: 'tenant', applicationId: 'app', loginEpoch: 'async' },
      transport,
    );
    render(
      <AgentFormPanel
        client={client}
        scope={scope}
        sessionId="s"
        busy={false}
        panelRef={createRef()}
        onCancelled={vi.fn()}
      />,
    );
    if (code === 0) {
      await screen.findByText('异步请求已受理，业务结果待核实');
      expect(screen.getByText(/此回执仅表示受理/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^提\s*交$/ })).not.toBeInTheDocument();
    } else {
      await screen.findByText('rejected');
      expect(screen.queryByText('异步请求已受理，业务结果待核实')).not.toBeInTheDocument();
    }
  },
);
