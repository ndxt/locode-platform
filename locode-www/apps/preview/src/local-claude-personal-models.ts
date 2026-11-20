declare module '@local/claude-code-agent-locode-bridge' {
  export function readLocodeAccessToken(): string | undefined;

  export interface PersonalModelConnection {
    subscribe(listener: () => void): () => void;
    snapshot(): {
      provider: string;
      label?: string;
      source: 'PERSONAL';
      apiFormat: 'openai' | 'anthropic';
      models: string[];
      defaultModel: string;
      modelLabels?: Record<string, string>;
    }[];
    lock(): void;
    transport(
      provider: string,
      model: string,
    ):
      | {
          baseUrl: string;
          endpoint: string;
          provider: string;
          apiFormat: 'openai' | 'anthropic';
          model: string;
          fetch: typeof fetch;
        }
      | undefined;
  }
  export interface PersonalModelIntegration {
    connect(userCode: string, applicationId: string): PersonalModelConnection;
    renderSettings(
      connection: PersonalModelConnection,
      close: () => void,
    ): import('react').ReactNode;
  }
}
