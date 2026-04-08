export type AgentDisplayRole = 'user' | 'assistant' | 'system';

export interface AgentDisplayMessage {
  id: string;
  role: AgentDisplayRole;
  content: string;
  timestamp: number;
}

export interface ParsedToolCall {
  name: string;
  input: Record<string, unknown>;
  raw: string;
}

export type AgentLoopEvent =
  | { type: 'status'; message: string }
  | { type: 'assistant_delta'; delta: string }
  | { type: 'tool_call'; toolName: string; input: Record<string, unknown> }
  | { type: 'tool_result'; toolName: string; ok: boolean; summary: string; output?: unknown }
  | { type: 'error'; message: string }
  | { type: 'done'; content: string };

export interface AgentRunOptions {
  history: AgentDisplayMessage[];
  prompt: string;
  model: string;
  thinkingEnabled: boolean;
  signal?: AbortSignal;
  onEvent?: (event: AgentLoopEvent) => void;
}
