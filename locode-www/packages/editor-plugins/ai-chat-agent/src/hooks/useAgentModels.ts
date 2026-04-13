import { useEffect, useMemo, useState } from 'react';
import type { PluginPersistenceService } from '@shenbi/editor-plugin-api';

const FALLBACK_MODEL = 'openai-compatible::GLM-4.7';
const PERSISTENCE_NAMESPACE = 'ai-chat-agent';
const PERSISTENCE_KEY = 'model-selection';
const AI_MODELS_ENDPOINT =
  (import.meta as ImportMeta & { env?: { PROD?: boolean } }).env?.PROD === true
    ? '/locode/shenbi/api/ai/models'
    : '/api/ai/models';

interface ModelInfo {
  id: string;
  name: string;
  provider?: string;
}

export interface ModelOption {
  value: string;
  label: string;
  provider: string;
}

export interface ModelGroup {
  provider: string;
  label: string;
  options: ModelOption[];
}

function humanizeProviderLabel(provider: string): string {
  return provider
    .split(/[-_]/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function flattenGroups(groups: ModelGroup[]): ModelOption[] {
  return groups.flatMap((group) => group.options);
}

export function useAgentModels(persistence?: PluginPersistenceService) {
  const [model, setModel] = useState(FALLBACK_MODEL);
  const [groups, setGroups] = useState<ModelGroup[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectionHydrated, setSelectionHydrated] = useState(!persistence);

  useEffect(() => {
    let cancelled = false;
    if (!persistence) {
      setSelectionHydrated(true);
      return () => {
        cancelled = true;
      };
    }

    void persistence
      .getJSON<{ model?: string }>(PERSISTENCE_NAMESPACE, PERSISTENCE_KEY)
      .then((stored) => {
        if (!cancelled && stored?.model) {
          setModel(stored.model);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) {
          setSelectionHydrated(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [persistence]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    fetch(AI_MODELS_ENDPOINT)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Failed to fetch models: ${response.status}`);
        }
        return (await response.json()) as { success?: boolean; data?: ModelInfo[] };
      })
      .then((body) => {
        if (cancelled) {
          return;
        }
        if (!body.success || !Array.isArray(body.data) || body.data.length === 0) {
          throw new Error('Model list response is invalid');
        }
        const groupsMap = new Map<string, ModelOption[]>();
        for (const entry of body.data) {
          const provider = entry.provider || 'default';
          const options = groupsMap.get(provider) ?? [];
          options.push({
            value: entry.id,
            label: entry.name,
            provider,
          });
          groupsMap.set(provider, options);
        }
        setGroups(
          Array.from(groupsMap.entries()).map(([provider, options]) => ({
            provider,
            label: humanizeProviderLabel(provider),
            options,
          })),
        );
      })
      .catch((fetchError: unknown) => {
        if (!cancelled) {
          setGroups([]);
          setError(fetchError instanceof Error ? fetchError.message : 'Failed to load models');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const flatOptions = useMemo(() => flattenGroups(groups), [groups]);

  useEffect(() => {
    if (flatOptions.length === 0) {
      return;
    }
    if (!flatOptions.some((option) => option.value === model)) {
      setModel(flatOptions[0]!.value);
    }
  }, [flatOptions, model]);

  useEffect(() => {
    if (!persistence || !selectionHydrated) {
      return;
    }
    void persistence.setJSON(PERSISTENCE_NAMESPACE, PERSISTENCE_KEY, { model }).catch(() => undefined);
  }, [model, persistence, selectionHydrated]);

  return {
    model,
    setModel,
    groups,
    isLoading,
    error,
  };
}
