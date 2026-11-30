import type { AgentAnalysisView } from '@shenbi/schema';
import { randomUUID } from 'node:crypto';
import { RuntimeAnalysisResults } from './runtimeAnalysis.js';
import { RuntimeSelectionResults } from './runtimeSelections.js';
import { createRuntimeToolGate, type RuntimeAssistantPolicy } from './runtimePolicy.js';
import type { RuntimeCapabilitySummary } from './runtimeDiscovery.js';
import type { RuntimeAgentGatewayTool, RuntimeAgentMessage, RuntimeAgentSession } from './runtimeAgent.js';
import type { ActionValues } from './runtimePageActions.js';
import type { NavigationReference } from './runtimeNavigation.js';

/** Ephemeral query handles for one explicit business turn. Durable work stays in the
 * existing conversation/form store; restarting requires a new turn and fresh queries.
 */
export interface RuntimeBusinessTurn {
  id: string;
  messageId: string;
  controlMessageId?: string;
  message?: RuntimeAgentMessage;
  previousPersonalTaskQuery?: boolean;
  personalTaskQuery?: boolean;
  recentAnalyses?: AgentAnalysisView[];
  userId: string;
  applicationId: string;
  topUnit: string;
  policyDigest: string;
  expiresAt: number;
  tools: RuntimeAgentGatewayTool[];
  formCandidates: RuntimeAgentGatewayTool[];
  navigationCandidates: NavigationReference[];
  discoveries: Map<string, RuntimeCapabilitySummary>;
  handlingRoute?: { kind: 'form' | 'page'; id: string };
  pageReview?: { emptyKeywords: Set<string>; found: boolean; inspected: boolean };
  discoveredWriteForms?: Set<string>;
  issuedPageQueries?: Map<string, ActionValues[]>;
  navigationFound: Map<string, NavigationReference>;
  selectionResults: RuntimeSelectionResults;
  analysisResults: RuntimeAnalysisResults;
  admitTool: ReturnType<typeof createRuntimeToolGate>;
}

export function createRuntimeBusinessTurn(
  session: RuntimeAgentSession,
  policy: RuntimeAssistantPolicy,
  now: number,
): RuntimeBusinessTurn {
  return {
    id: randomUUID().replaceAll('-', ''),
    messageId: '',
    userId: session.userId,
    applicationId: session.applicationId || '',
    topUnit: session.topUnit || '',
    policyDigest: policy.digest,
    expiresAt: now + 10 * 60_000,
    tools: [],
    formCandidates: [],
    navigationCandidates: [],
    discoveries: new Map(),
    navigationFound: new Map(),
    selectionResults: new RuntimeSelectionResults(),
    analysisResults: new RuntimeAnalysisResults(),
    admitTool: createRuntimeToolGate(policy),
  };
}

export interface PreparedRuntimeBusinessTools {
  tools: RuntimeAgentGatewayTool[];
  execute(input: {
    tool: RuntimeAgentGatewayTool;
    input: unknown;
    session: RuntimeAgentSession;
  }): Promise<unknown>;
  formLimitations: Array<{ title: string; reason: string; path: string }>;
}

export function describeRuntimeBusinessTool(tool: RuntimeAgentGatewayTool) {
  return {
    id: tool.id,
    title: tool.label,
    description: tool.description,
    inputSchema: tool.inputSchema ?? {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    capability: {
      persona: 'business',
      scope: 'current-application-current-person',
      effect: tool.formReference ? 'prepare' : tool.navigation ? 'navigate' : 'read',
      businessWrite: false,
      ...(tool.definitionDigest ? { definitionDigest: tool.definitionDigest } : {}),
    },
  };
}
