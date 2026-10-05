import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CodexMcpSetupButton } from './CodexMcpSetupButton';

describe('CodexMcpSetupButton', () => {
  it('opens Locode MCP setup with the AI Agents toolbar styling', () => {
    const onClick = vi.fn();
    render(<CodexMcpSetupButton onClick={onClick} className="icon-button subtle-button" />);

    const button = screen.getByRole('button', { name: 'Locode MCP 配置' });
    expect(button).toHaveClass('relative', 'icon-button', 'subtle-button');
    expect(button.querySelector('.lucide-plug-zap')).not.toBeNull();
    expect(button.querySelector('.locode-mcp-led')).toBeNull();

    fireEvent.mouseEnter(button);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Locode MCP 配置');
    expect(button).toHaveAttribute('aria-describedby', screen.getByRole('tooltip').id);
    fireEvent.click(button);

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('shows Locode MCP setup as connected when a recent heartbeat exists', () => {
    const onClick = vi.fn();
    render(<CodexMcpSetupButton onClick={onClick} connected />);

    const button = screen.getByRole('button', { name: 'Locode MCP 已连接' });
    expect(button).toHaveStyle({
      color: '#15803d',
      background: 'rgba(34, 197, 94, 0.12)',
      outline: '1px solid rgba(34, 197, 94, 0.45)',
    });
    expect(button).not.toHaveClass('animate-pulse');
    const led = button.querySelector('.locode-mcp-led');
    expect(led).not.toBeNull();
    expect(led).not.toHaveClass('locode-mcp-led--active');

    fireEvent.click(button);

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('shows Locode MCP setup as active when a tool call was seen recently', () => {
    const onClick = vi.fn();
    render(
      <CodexMcpSetupButton
        onClick={onClick}
        status={{
          connected: true,
          active: true,
          lastSeenAt: '2026-06-17T10:00:00.000Z',
          lastToolName: 'mcp__locode_context__get',
        }}
      />,
    );

    const button = screen.getByRole('button', {
      name: 'Locode MCP 正在调用：mcp__locode_context__get',
    });
    expect(button).not.toHaveClass('animate-pulse');
    expect(button).toHaveStyle({
      color: '#15803d',
      background: 'rgba(34, 197, 94, 0.12)',
      outline: '1px solid rgba(34, 197, 94, 0.45)',
    });
    expect(button.style.boxShadow).toBe('');
    const led = button.querySelector('.locode-mcp-led');
    expect(led).not.toBeNull();
    expect(led).toHaveClass('locode-mcp-led--active');

    fireEvent.click(button);

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('updates the label and clears the activity indicator after disconnecting', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <CodexMcpSetupButton
        onClick={onClick}
        status={{ connected: true, active: true, lastToolName: 'get' }}
      />,
    );
    expect(screen.getByRole('button', { name: 'Locode MCP 正在调用：get' })).toBeInTheDocument();

    rerender(
      <CodexMcpSetupButton onClick={onClick} status={{ connected: false, active: false }} />,
    );

    const button = screen.getByRole('button', { name: 'Locode MCP 配置' });
    expect(button.querySelector('.locode-mcp-led')).toBeNull();
    expect(button.style.outline).toBe('');
  });
});
