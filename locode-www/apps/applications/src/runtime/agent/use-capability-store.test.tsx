import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { resolveCapabilityTenant, useCapabilityStore } from './use-capability-store';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('takes the application tenant and ignores stale metadata for another application', () => {
  expect(
    resolveCapabilityTenant(
      'app',
      { applicationId: 'login-app', topUnit: 'login-tenant' },
      { applicationId: 'app', topUnit: 'app-tenant' },
    ),
  ).toBe('app-tenant');
  expect(
    resolveCapabilityTenant('next-app', { applicationId: 'app', topUnit: 'app-tenant' }),
  ).toBeUndefined();
  expect(resolveCapabilityTenant('app', { applicationId: 'app' })).toBeUndefined();
});

it('broadcasts invalidation only and rebuilds the scope when identity changes', () => {
  const channels: Channel[] = [];
  class Channel {
    onmessage?: () => void;
    postMessage = vi.fn();
    close = vi.fn();
    constructor() {
      channels.push(this);
    }
  }
  vi.stubGlobal('BroadcastChannel', Channel);
  const fetcher = vi.fn<typeof fetch>();
  const firstIdentity = { userCode: 'A' };
  const hook = renderHook(
    ({ identity }) => useCapabilityStore(identity, 'tenant', 'app', fetcher),
    {
      initialProps: { identity: firstIdentity },
    },
  );
  const first = hook.result.current!;
  const invalidate = vi.spyOn(first, 'invalidate');
  act(() => {
    channels[0]!.onmessage?.();
  });
  expect(invalidate).toHaveBeenCalledTimes(1);
  expect(channels[0]!.postMessage).not.toHaveBeenCalled();
  act(() => {
    window.dispatchEvent(new StorageEvent('storage'));
  });
  expect(channels[0]!.postMessage).toHaveBeenCalledWith('invalidate');
  act(() => {
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new StorageEvent('storage', { key: 'application-layout' }));
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'locode2_store',
        oldValue: JSON.stringify({ user: firstIdentity, accessToken: 'old' }),
        newValue: JSON.stringify({ user: firstIdentity, accessToken: 'new' }),
      }),
    );
  });
  expect(invalidate).toHaveBeenCalledTimes(2);
  act(() => {
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'locode2_store',
        oldValue: JSON.stringify({ user: firstIdentity, accessToken: 'old' }),
        newValue: JSON.stringify({ user: { userCode: 'B' }, accessToken: 'new' }),
      }),
    );
  });
  expect(invalidate).toHaveBeenCalledTimes(3);
  hook.rerender({ identity: { userCode: 'B' } });
  expect(hook.result.current?.scope.userCode).toBe('B');
  expect(hook.result.current?.scope.loginEpoch).not.toBe(first.scope.loginEpoch);
  expect(channels[0]!.close).toHaveBeenCalledOnce();
  expect(
    channels[0]!.postMessage.mock.calls.every(
      (args) => args.length === 1 && args[0] === 'invalidate',
    ),
  ).toBe(true);
  expect(fetcher).not.toHaveBeenCalled();
});
