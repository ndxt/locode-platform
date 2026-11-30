export interface CreateImPluginContext {
  commands: {
    executeAppCommand: (commandId: string, payload?: unknown) => Promise<unknown>;
  };
}
