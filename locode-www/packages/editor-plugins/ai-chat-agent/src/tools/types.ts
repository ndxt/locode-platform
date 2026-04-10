export interface AgentToolResult {
  summary: string;
  output: unknown;
}

export interface AgentToolInteractions {
  requestExecutionConfirmation?: never;
}

export interface AgentTool<Input extends Record<string, unknown> = Record<string, unknown>> {
  name: string;
  description: string;
  inputSchema: string;
  execute(input: Input): Promise<AgentToolResult>;
}
