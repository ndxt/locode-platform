import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import PrivateAssistant from '../../../../im/src/assistant/PrivateAssistant';
import { useImStore } from '../../../../im/src/store/imStore';

vi.mock('antd', () => ({
  Alert: ({ title }: any) => <div role="alert">{title}</div>,
  Button: ({ children, onClick }: any) => <button onClick={onClick}>{children}</button>,
  Space: ({ children }: any) => <div>{children}</div>,
  Spin: () => <div>Loading</div>,
  Select: ({ options, value, onChange }: any) => (
    <select aria-label="业务应用" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose</option>
      {options.map((item: any) => (
        <option key={item.value} value={item.value}>
          {item.label}
        </option>
      ))}
    </select>
  ),
}));
vi.mock('./AgentBubble', async () => {
  const { useContext, useState } = await import('react');
  const { AgentRuntimeContext } = await import('./agent-runtime-context');
  return {
    AgentBubble: () => {
      const context = useContext(AgentRuntimeContext)!;
      const [input, setInput] = useState('');
      return (
        <div>
          <output data-testid="scope">
            {context.capabilityStore?.scope.applicationId}:{context.capabilityStore?.scope.userCode}
          </output>
          <input
            aria-label="private draft"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </div>
      );
    },
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('switches the application scope, discards another application draft and removes revoked choices', async () => {
  let apps = ['app-a', 'app-b'];
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input, init) => {
      expect(new Headers(init?.headers).get('x-auth-token')).toBe('verified-token');
      const path = String(input);
      calls.push(path);
      const data = path.endsWith('currentUser')
        ? { userCode: 'user' }
        : path.includes('userDetails')
          ? { tenantList: [{ topUnit: 'tenant' }] }
          : apps.map((applicationId) => ({ applicationId, applicationName: applicationId }));
      return Response.json({ code: 0, data });
    }),
  );
  useImStore.getState().setAuth('verified-token', 'user');
  render(<PrivateAssistant />);
  await waitFor(() => expect(screen.getByTestId('scope')).toHaveTextContent('app-a:user'));
  fireEvent.change(screen.getByLabelText('private draft'), {
    target: { value: 'A private params' },
  });
  fireEvent.change(screen.getByLabelText('业务应用'), { target: { value: 'app-b' } });
  expect(screen.getByTestId('scope')).toHaveTextContent('app-b:user');
  expect(screen.getByLabelText('private draft')).toHaveValue('');
  apps = ['app-a'];
  fireEvent.click(screen.getByRole('button', { name: '刷新应用' }));
  await waitFor(() => expect(screen.getByTestId('scope')).toHaveTextContent('app-a:user'));
  expect(screen.queryByRole('option', { name: 'app-b' })).not.toBeInTheDocument();
  expect(calls.some((path) => /modules|userPower|page\//.test(path))).toBe(false);
  expect(
    calls.filter((path) => path.endsWith('/dde/meta/mcp-tools/applications?topUnit=tenant')),
  ).toHaveLength(2);
});
