import type { PermissionDecision } from '@local/claude-code-agent-runtime/browser';
import type {
  ChatContextUsage,
  PermissionRequestEvent,
  TimelineItem,
} from '@local/claude-code-agent-web-ui';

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

export interface MobileAgentSnapshot {
  projectId: string;
  sessionId: string;
  sessionTitle: string;
  running: boolean;
  canSend: boolean;
  contextUsage?: ChatContextUsage;
  pendingPermission?: PermissionRequestEvent;
  items: TimelineItem[];
}

export type MobileAgentHostSocketMessage =
  | { type: 'pairing_status'; mobileConnected: boolean }
  | { type: 'mobile_connected' }
  | { type: 'mobile_disconnected' }
  | { type: 'send_text'; text: string }
  | { type: 'stop_run' }
  | {
      type: 'resolve_permission';
      requestId: string;
      decision: PermissionDecision;
    }
  | { type: 'error'; message: string };

export type MobileAgentHostOutgoingMessage =
  | { type: 'host_snapshot'; snapshot: MobileAgentSnapshot }
  | { type: 'host_revoke' };

export interface MobilePairingCreateResponse {
  pairingId: string;
  pairingCode: string;
  hostToken: string;
  expiresAt: string;
  qrPayload: MobileAgentQrPayload;
}
