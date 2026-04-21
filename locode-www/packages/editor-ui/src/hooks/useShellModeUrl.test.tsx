import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getInitialShellMode, syncShellModeToUrl, useShellModeUrl } from './useShellModeUrl';

describe('useShellModeUrl', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
    delete (window as unknown as Record<string, unknown>).__SHENBI_SHELL_MODE__;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('始终初始化为 shell 模式', () => {
    window.history.replaceState(null, '', '/?mode=shell');
    expect(getInitialShellMode()).toBe('shell');
  });

  it('会忽略历史 scenarios URL 模式', () => {
    window.history.replaceState(null, '', '/?mode=scenarios');
    expect(getInitialShellMode()).toBe('shell');
  });

  it('会忽略历史全局 flag', () => {
    (window as unknown as Record<string, unknown>).__SHENBI_SHELL_MODE__ = true;
    expect(getInitialShellMode()).toBe('shell');
  });

  it('非浏览器环境默认 shell', () => {
    vi.stubGlobal('window', undefined);
    expect(getInitialShellMode()).toBe('shell');
  });

  it('syncShellModeToUrl 不再写入 mode 查询参数', () => {
    window.history.replaceState(null, '', '/?page=1');
    syncShellModeToUrl('shell');
    expect(window.location.search).toContain('page=1');
    expect(window.location.search).not.toContain('mode=');

    syncShellModeToUrl('scenarios');
    expect(window.location.search).toContain('page=1');
    expect(window.location.search).not.toContain('mode=');
  });

  it('hook 切换模式时不会同步 URL', () => {
    window.history.replaceState(null, '', '/');
    const { result } = renderHook(() => useShellModeUrl());

    expect(result.current[0]).toBe('shell');

    act(() => {
      result.current[1]('shell');
    });
    expect(window.location.search).toBe('');

    act(() => {
      result.current[1]('scenarios');
    });
    expect(result.current[0]).toBe('scenarios');
    expect(window.location.search).toBe('');
  });
});
