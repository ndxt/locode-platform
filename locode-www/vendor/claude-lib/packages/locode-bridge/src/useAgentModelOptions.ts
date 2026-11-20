import { useCallback, useEffect, useState } from 'react';
import { normalizeModelOptions, type ModelOptions } from '@local/claude-code-agent-web-ui';
import { readLocodeAccessToken } from './locodeBrowserArtifactService.js';

export const EMPTY_AGENT_MODEL_OPTIONS: ModelOptions = {
  defaultProvider: '',
  defaultModel: '',
  providers: [],
};

export function useAgentModelOptions(endpoint: string, scoped: boolean) {
  const [options, setOptions] = useState<ModelOptions>(EMPTY_AGENT_MODEL_OPTIONS);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    if (!scoped || typeof window === 'undefined') return;
    window.addEventListener('focus', retry);
    return () => window.removeEventListener('focus', retry);
  }, [retry, scoped]);

  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();
    setStatus('loading');
    setOptions(EMPTY_AGENT_MODEL_OPTIONS);
    const token = scoped ? readLocodeAccessToken() : undefined;
    void fetch(endpoint, {
      signal: controller.signal,
      ...(token ? { headers: { 'x-auth-token': token } } : {}),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Failed to load model options: ${response.status}`);
        const payload: unknown = await response.json();
        // A failed or malformed catalog must not become the normalizer's default model.
        if (!hasConfiguredModels(payload))
          throw new Error('Model options contain no configured models');
        return normalizeModelOptions(payload);
      })
      .then((loaded) => {
        if (disposed) return;
        setOptions(loaded);
        setStatus('ready');
      })
      .catch(() => {
        if (!disposed) setStatus('error');
      });
    return () => {
      disposed = true;
      controller.abort();
    };
  }, [endpoint, scoped, attempt]);

  return { options, status, ready: status === 'ready', retry };
}

function hasConfiguredModels(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const input = value as {
    providers?: unknown;
    defaultProvider?: unknown;
    defaultModel?: unknown;
    scoped?: unknown;
  };
  if (!Array.isArray(input.providers) || input.providers.length === 0) return false;
  const catalog = new Map<string, string[]>();
  for (const provider of input.providers) {
    if (!provider || typeof provider !== 'object' || Array.isArray(provider)) return false;
    const item = provider as { provider?: unknown; models?: unknown; defaultModel?: unknown };
    if (typeof item.provider !== 'string' || !item.provider.trim()) return false;
    const name = item.provider.trim();
    if (catalog.has(name) || !Array.isArray(item.models) || item.models.length === 0) return false;
    if (!item.models.every((model: unknown) => typeof model === 'string' && model.trim()))
      return false;
    const models = item.models.map((model: string) => model.trim());
    if (
      item.defaultModel !== undefined &&
      (typeof item.defaultModel !== 'string' || !models.includes(item.defaultModel.trim()))
    )
      return false;
    catalog.set(name, models);
  }
  if (input.scoped === true && input.defaultProvider === '' && input.defaultModel === '')
    return true;
  const defaultProvider = input.defaultProvider ?? catalog.keys().next().value;
  if (typeof defaultProvider !== 'string') return false;
  const defaultModels = catalog.get(defaultProvider.trim());
  if (!defaultModels) return false;
  return (
    input.defaultModel === undefined ||
    (typeof input.defaultModel === 'string' && defaultModels.includes(input.defaultModel.trim()))
  );
}
