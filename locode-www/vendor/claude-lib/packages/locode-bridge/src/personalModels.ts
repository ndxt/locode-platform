import { useSyncExternalStore, type ReactNode } from 'react';
import type { PersonalModelTransport } from '@local/claude-code-agent-web';
import type { ModelProviderOption } from '@local/claude-code-agent-web-ui';

const empty: ModelProviderOption[] = [];
const noop = () => () => undefined;
const getEmpty = () => empty;

export interface PersonalModelConnection {
  subscribe(listener: () => void): () => void;
  snapshot(): ModelProviderOption[];
  lock(): void;
  transport(provider: string, model: string): PersonalModelTransport | undefined;
}

export interface PersonalModelIntegration {
  connect(userCode: string, applicationId: string): PersonalModelConnection;
  renderSettings(connection: PersonalModelConnection, close: () => void): ReactNode;
}

export function isPersonalModel(provider: string): boolean {
  return provider.startsWith('personal/');
}

export function usePersonalModelOptions(connection?: PersonalModelConnection) {
  return useSyncExternalStore(
    connection?.subscribe ?? noop,
    connection?.snapshot ?? getEmpty,
    getEmpty,
  );
}
