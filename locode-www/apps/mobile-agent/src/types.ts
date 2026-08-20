import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export interface MobileAgentQrPayload {
  type: 'locode-agent-pair';
  version: 1;
  baseUrl: string;
  pairingId: string;
  pairingCode: string;
  expiresAt: string;
  projectId: string;
  sessionId: string;
  locodeApiBaseUrl?: string;
}

export interface PairingClaimResponse {
  pairingId: string;
  connectToken: string;
  expiresAt: string;
  projectId: string;
  sessionId: string;
  sessionTitle: string;
  userCode: string;
  userName: string;
  wsUrl: string;
}

export interface LocodeLoginResult {
  token: string;
  user?: Record<string, unknown>;
  loginInfo?: Record<string, unknown>;
}

export interface RuntimeAttachment {
  type: 'image' | 'file' | 'document';
  name?: string;
  mimeType?: string;
  uri?: string;
  metadata?: Record<string, unknown>;
}

export interface BaseTimelineItem {
  id: string;
  createdAt: number;
  updatedAt: number;
}

export type TimelineItem =
  | (BaseTimelineItem & { type: 'user'; text: string; attachments: RuntimeAttachment[] })
  | (BaseTimelineItem & { type: 'assistant'; text: string; streaming: boolean })
  | (BaseTimelineItem & { type: 'thinking'; text: string; redacted: boolean })
  | (BaseTimelineItem & {
      type: 'tool';
      toolName: string;
      input: unknown;
      status: string;
      result?: unknown;
      isError?: boolean;
    })
  | (BaseTimelineItem & {
      type: 'permission';
      requestId: string;
      toolName: string;
      input: unknown;
      message: string;
      status: string;
    })
  | (BaseTimelineItem & { type: 'system'; title: string; detail?: string })
  | (BaseTimelineItem & { type: 'runtime_error'; message: string; code?: string })
  | (BaseTimelineItem & { type: 'result'; text: string; isError: boolean })
  | (BaseTimelineItem & { type: string; [key: string]: unknown });

export interface ChatContextUsage {
  status: string;
  messageCount: number;
  inputTokensEstimate: number;
  maxInputTokens?: number;
  warnAt?: number;
  compactAt?: number;
  blockAt?: number;
  mode: string;
}

export interface PermissionDecision {
  behavior: 'allow' | 'deny';
  message?: string;
  updatedInput?: unknown;
}

export interface PermissionRequestEvent {
  type: 'permission_request';
  requestId: string;
  toolUseId?: string;
  toolName: string;
  input: unknown;
  message?: string;
  preview?: unknown;
}

export interface MobileAgentSnapshot {
  projectId: string;
  sessionId: string;
  sessionTitle: string;
  items: TimelineItem[];
  running: boolean;
  canSend: boolean;
  pendingPermission?: PermissionRequestEvent;
  contextUsage?: ChatContextUsage;
}

export type ServerSocketMessage =
  | { type: 'snapshot'; snapshot: MobileAgentSnapshot }
  | { type: 'snapshot_patch'; patch?: unknown; event?: unknown; snapshot?: MobileAgentSnapshot }
  | { type: 'host_offline'; reason?: string }
  | { type: 'pairing_expired'; reason?: string }
  | { type: 'error'; message: string };

export type MobileSocketCommand =
  | { type: 'send_text'; text: string }
  | { type: 'stop_run' }
  | { type: 'resolve_permission'; requestId: string; decision: PermissionDecision };

export type RootStackParamList = {
  Scan: undefined;
  Login: { qrPayload: MobileAgentQrPayload };
  Chat: { qrPayload: MobileAgentQrPayload; claim: PairingClaimResponse; token: string };
};

export type ScanScreenProps = NativeStackScreenProps<RootStackParamList, 'Scan'>;
export type LoginScreenProps = NativeStackScreenProps<RootStackParamList, 'Login'>;
export type ChatScreenProps = NativeStackScreenProps<RootStackParamList, 'Chat'>;
