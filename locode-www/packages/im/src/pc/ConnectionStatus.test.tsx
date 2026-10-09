import { act, cleanup, render, screen } from '@testing-library/react';
import { changeLanguage } from '@shenbi/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionStatus } from './ConnectionStatus';

const connection = vi.hoisted(() => ({ enabled: true, connected: false }));
vi.mock('../core/connection-provider', () => ({ useConnection: () => connection }));

beforeEach(async () => {
  connection.enabled = true;
  connection.connected = false;
  await changeLanguage('zh-CN');
});
afterEach(cleanup);

describe('shared connection status', () => {
  it('does not report reconnecting when the connection is disabled', () => {
    connection.enabled = false;
    render(<ConnectionStatus />);
    expect(screen.getByRole('status').textContent).toBe('即时通讯连接未启用');
    expect(screen.queryByText('重连中')).toBeNull();
  });

  it('keeps the enabled connection states and online icon styling', () => {
    const view = render(<ConnectionStatus icon />);
    const status = screen.getByRole('status', { name: '重连中' });
    expect(status.classList.contains('chat-panel__status--online')).toBe(false);
    connection.connected = true;
    view.rerender(<ConnectionStatus icon />);
    expect(
      screen
        .getByRole('status', { name: '已连接' })
        .classList.contains('chat-panel__status--online'),
    ).toBe(true);
    connection.enabled = false;
    view.rerender(<ConnectionStatus icon />);
    expect(
      screen
        .getByRole('status', { name: '即时通讯连接未启用' })
        .classList.contains('chat-panel__status--online'),
    ).toBe(false);
  });

  it('updates the status language without changing the connection', async () => {
    connection.enabled = false;
    render(<ConnectionStatus className="host-status" />);
    await act(() => changeLanguage('en-US'));
    const status = screen.getByRole('status', { name: 'Chat connection is not enabled' });
    expect(status.textContent).toBe('Chat connection is not enabled');
    expect(status.classList.contains('host-status')).toBe(true);
    expect(connection.enabled).toBe(false);
  });
});
