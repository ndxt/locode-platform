import type { AgentSummaryFileChange } from '../agent/types';

export interface AgentToolResult {
  summary: string;
  output: unknown;
}

export interface AgentDeleteConfirmationResult {
  messageId: string;
  outcome: 'confirmed' | 'cancelled';
}

export interface AgentToolInteractions {
  requestDeleteConfirmation(
    files: AgentSummaryFileChange[],
  ): Promise<AgentDeleteConfirmationResult>;
}

export interface AgentTool<Input extends Record<string, unknown> = Record<string, unknown>> {
  name: string;
  description: string;
  inputSchema: string;
  execute(input: Input): Promise<AgentToolResult>;
}
