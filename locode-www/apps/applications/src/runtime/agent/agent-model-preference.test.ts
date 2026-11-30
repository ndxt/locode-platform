import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { agentModelPreferenceKey, useAgentModelPreference } from './agent-model-preference';

const scope = { userCode: 'user', topUnit: 'tenant', applicationId: 'app', loginEpoch: '1' };
const model = 'provider::chosen-model';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  window.localStorage.clear();
});

it('uses the verified environment, tenant, account, application and profile as the preference key', () => {
  vi.stubEnv('VITE_LOCODE_API_PREFIX', '/api-a');
  const key = agentModelPreferenceKey(scope, 'default');
  expect(key).toBe('locode:applications:agent-model:["/api-a","tenant","user","app","default"]');
  expect(agentModelPreferenceKey({ ...scope, loginEpoch: '2' }, 'default')).toBe(key);
  for (const field of ['topUnit', 'userCode', 'applicationId'] as const) {
    expect(agentModelPreferenceKey({ ...scope, [field]: 'other' }, 'default')).not.toBe(key);
    expect(agentModelPreferenceKey({ ...scope, [field]: '' }, 'default')).toBeUndefined();
  }
  expect(agentModelPreferenceKey(undefined, 'default')).toBeUndefined();
  expect(agentModelPreferenceKey(scope, ' ')).toBeUndefined();
  expect(agentModelPreferenceKey(scope, 'other')).not.toBe(key);
  vi.stubEnv('VITE_LOCODE_API_PREFIX', '/api-b');
  expect(agentModelPreferenceKey(scope, 'default')).not.toBe(key);
});

it('shares explicit choices across mounted assistants and restores only the active scope', () => {
  const key = agentModelPreferenceKey(scope, 'default')!;
  const page = renderHook(({ key }) => useAgentModelPreference(key), { initialProps: { key } });
  const frame = renderHook(() => useAgentModelPreference(key));

  expect(page.result.current[0]).toBeUndefined();
  expect(window.localStorage.length).toBe(0);
  act(() => page.result.current[1](model));
  expect(window.localStorage.getItem(key)).toBe(model);
  expect(frame.result.current[0]).toBe(model);

  page.rerender({ key: agentModelPreferenceKey({ ...scope, userCode: 'other' }, 'default')! });
  expect(page.result.current[0]).toBeUndefined();
  page.rerender({ key });
  expect(page.result.current[0]).toBe(model);

  window.localStorage.removeItem(key);
  act(() =>
    window.dispatchEvent(new StorageEvent('storage', { key, storageArea: window.localStorage })),
  );
  expect(page.result.current[0]).toBeUndefined();
  expect(frame.result.current[0]).toBeUndefined();
});

it('keeps choices in memory when storage access is blocked and avoids writing unowned keys', () => {
  const key = agentModelPreferenceKey(scope, 'default')!;
  const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error();
  });
  const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error();
  });
  const hook = renderHook(({ key }: { key: string | undefined }) => useAgentModelPreference(key), {
    initialProps: { key: undefined as string | undefined },
  });
  act(() => hook.result.current[1](model));
  expect(hook.result.current[0]).toBe(model);
  expect(getItem).not.toHaveBeenCalled();
  expect(setItem).not.toHaveBeenCalled();

  hook.rerender({ key });
  expect(hook.result.current[0]).toBeUndefined();
  act(() => hook.result.current[1](model));
  expect(hook.result.current[0]).toBe(model);
  expect(setItem).toHaveBeenCalledWith(key, model);
});
