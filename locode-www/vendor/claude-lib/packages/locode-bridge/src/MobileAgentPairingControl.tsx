import { useCurrentLocale, useDisplayMessageState } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, QrCode, RefreshCw, Smartphone, Unlink, WifiOff } from 'lucide-react';
import QRCode from 'qrcode';
import type { PermissionDecision } from '@local/claude-code-agent-runtime/browser';
import { resolveAgentApiPath } from './agentApi.js';
import type {
  MobileAgentHostOutgoingMessage,
  MobileAgentHostSocketMessage,
  MobileAgentSnapshot,
  MobilePairingCreateResponse,
} from './mobileRemoteTypes.js';

type ConnectionStatus = 'idle' | 'creating' | 'waiting' | 'connected' | 'disconnected' | 'error';

interface MobileAgentPairingControlProps {
  projectId: string;
  sessionId?: string;
  sessionTitle: string;
  userCode?: string;
  userName?: string;
  snapshot: MobileAgentSnapshot;
  onRemoteSendText(text: string): void | Promise<void>;
  onRemoteStopRun(): void;
  onRemoteResolvePermission(requestId: string, decision: PermissionDecision): void | Promise<void>;
}

export function MobileAgentPairingControl({
  projectId,
  sessionId,
  sessionTitle,
  userCode,
  userName,
  snapshot,
  onRemoteSendText,
  onRemoteStopRun,
  onRemoteResolvePermission,
}: MobileAgentPairingControlProps) {
  const locale = useCurrentLocale();
  const [open, setOpen] = useState(false);
  const [pairing, setPairing] = useState<MobilePairingCreateResponse>();
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [error, setError] = useDisplayMessageState();
  const [now, setNow] = useState(() => Date.now());
  const rootRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | undefined>(undefined);
  const snapshotRef = useRef(snapshot);
  const canCreatePairing = Boolean(projectId && sessionId && userCode);
  const remainingSeconds = pairing
    ? Math.max(0, Math.ceil((Date.parse(pairing.expiresAt) - now) / 1000))
    : 0;
  const statusLabel = useMemo(() => {
    if (!canCreatePairing) return i18n.t('mobilePairing.waitingSession', { ns: 'agentChat' });
    if (status === 'creating') return i18n.t('mobilePairing.creating', { ns: 'agentChat' });
    if (status === 'connected') return i18n.t('mobilePairing.connected', { ns: 'agentChat' });
    if (status === 'waiting') return i18n.t('mobilePairing.waitingScan', { ns: 'agentChat' });
    if (status === 'disconnected') return i18n.t('mobilePairing.disconnected', { ns: 'agentChat' });
    if (status === 'error')
      return error || i18n.t('mobilePairing.connectionError', { ns: 'agentChat' });
    return i18n.t('mobilePairing.noPairing', { ns: 'agentChat' });
  }, [canCreatePairing, error, status, locale]);

  useEffect(() => {
    snapshotRef.current = snapshot;
    sendHostSnapshot(snapshot);
  }, [snapshot]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!pairing) {
      setQrDataUrl('');
      return;
    }
    let disposed = false;
    void QRCode.toDataURL(JSON.stringify(pairing.qrPayload), {
      errorCorrectionLevel: 'M',
      margin: 1,
      scale: 6,
      color: {
        dark: '#15211d',
        light: '#ffffff',
      },
    }).then((dataUrl) => {
      if (!disposed) setQrDataUrl(dataUrl);
    });
    return () => {
      disposed = true;
    };
  }, [pairing]);

  useEffect(() => {
    if (!open || pairing || !canCreatePairing) return;
    void createPairing();
  }, [canCreatePairing, open, pairing]);

  useEffect(() => {
    return () => {
      sendHostMessage({ type: 'host_revoke' });
      wsRef.current?.close(1000, 'Panel unmounted.');
    };
  }, []);

  async function createPairing() {
    if (!sessionId || !userCode) return;
    setStatus('creating');
    setError('');
    const response = await fetch(resolveAgentApiPath('/api/agent/mobile/pairings'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        baseUrl: resolveAgentBaseUrl(),
        locodeApiBaseUrl: resolveLocodeApiBaseUrl(),
        projectId,
        sessionId,
        sessionTitle,
        userCode,
        userName,
      }),
    });
    const payload = (await response.json().catch(() => ({}))) as
      | MobilePairingCreateResponse
      | { error?: string };
    if (!response.ok || !('hostToken' in payload)) {
      const message = 'error' in payload && payload.error ? payload.error : undefined;
      setStatus('error');
      setError(
        () =>
          message ||
          i18n.t('mobilePairing.createFailed', { ns: 'agentChat', status: response.status }),
      );
      return;
    }
    setPairing(payload);
    setNow(Date.now());
    connectHostSocket(payload);
  }

  async function refreshPairing() {
    await revokePairing();
    setPairing(undefined);
    setQrDataUrl('');
    if (open) void createPairing();
  }

  async function revokePairing() {
    const current = pairing;
    sendHostMessage({ type: 'host_revoke' });
    wsRef.current?.close(1000, 'Pairing refreshed.');
    wsRef.current = undefined;
    if (current) {
      await fetch(resolveAgentApiPath(`/api/agent/mobile/pairings/${current.pairingId}`), {
        method: 'DELETE',
      }).catch(() => null);
    }
    setStatus('idle');
  }

  function connectHostSocket(nextPairing: MobilePairingCreateResponse) {
    wsRef.current?.close(1000, 'Host reconnecting.');
    const url = new URL(`${nextPairing.qrPayload.baseUrl}/api/agent/mobile/ws`);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.searchParams.set('role', 'host');
    url.searchParams.set('pairingId', nextPairing.pairingId);
    url.searchParams.set('token', nextPairing.hostToken);
    const socket = new WebSocket(url.toString());
    wsRef.current = socket;
    socket.addEventListener('open', () => {
      setStatus('waiting');
      sendHostSnapshot(snapshotRef.current);
    });
    socket.addEventListener('close', () => {
      if (wsRef.current === socket) {
        setStatus((current) =>
          current === 'connected' || current === 'waiting' ? 'disconnected' : current,
        );
      }
    });
    socket.addEventListener('error', () => {
      setStatus('error');
      setError(() => i18n.t('mobilePairing.socketFailed', { ns: 'agentChat' }));
    });
    socket.addEventListener('message', (event) => {
      handleHostSocketMessage(parseSocketMessage(event.data));
    });
  }

  function handleHostSocketMessage(message: MobileAgentHostSocketMessage | undefined) {
    if (!message) return;
    switch (message.type) {
      case 'pairing_status':
        setStatus(message.mobileConnected ? 'connected' : 'waiting');
        return;
      case 'mobile_connected':
        setStatus('connected');
        sendHostSnapshot(snapshotRef.current);
        return;
      case 'mobile_disconnected':
        setStatus('waiting');
        return;
      case 'send_text':
        void onRemoteSendText(message.text);
        return;
      case 'stop_run':
        onRemoteStopRun();
        return;
      case 'resolve_permission':
        void onRemoteResolvePermission(message.requestId, message.decision);
        return;
      case 'error':
        setError(message.message);
        setStatus('error');
        return;
      default:
        return;
    }
  }

  function sendHostSnapshot(nextSnapshot: MobileAgentSnapshot) {
    sendHostMessage({ type: 'host_snapshot', snapshot: nextSnapshot });
  }

  function sendHostMessage(message: MobileAgentHostOutgoingMessage) {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify(message));
  }

  return (
    <div className="mobile-agent-pairing" ref={rootRef}>
      <button
        className="icon-button subtle-button"
        type="button"
        title={i18n.t('mobilePairing.title', { ns: 'agentChat' })}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <QrCode size={16} />
      </button>
      {open && (
        <div
          className="mobile-agent-pairing__panel"
          role="dialog"
          aria-label={i18n.t('mobilePairing.title', { ns: 'agentChat' })}
        >
          <div className="mobile-agent-pairing__header">
            <strong>{i18n.t('mobilePairing.title', { ns: 'agentChat' })}</strong>
            <span className={status === 'connected' ? 'connected' : ''}>
              {status === 'connected' ? <CheckCircle2 size={13} /> : <Smartphone size={13} />}
              {statusLabel}
            </span>
          </div>
          <div className="mobile-agent-pairing__qr">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt={i18n.t('mobilePairing.qrAlt', { ns: 'agentChat' })} />
            ) : (
              <div className="mobile-agent-pairing__qr-placeholder">
                <QrCode size={32} />
              </div>
            )}
          </div>
          <div className="mobile-agent-pairing__meta">
            <span>{i18n.t('mobilePairing.loginHint', { ns: 'agentChat' })}</span>
            <span>
              {i18n.t('mobilePairing.expiry', { ns: 'agentChat' })}
              {remainingSeconds > 0
                ? `${remainingSeconds}s`
                : i18n.t('mobilePairing.expired', { ns: 'agentChat' })}
            </span>
          </div>
          {error && <div className="mobile-agent-pairing__error">{error}</div>}
          <div className="mobile-agent-pairing__actions">
            <button
              type="button"
              className="secondary-button"
              disabled={!canCreatePairing || status === 'creating'}
              onClick={() => void refreshPairing()}
            >
              <RefreshCw size={14} /> {i18n.t('mobilePairing.refresh', { ns: 'agentChat' })}{' '}
            </button>
            <button
              type="button"
              className="secondary-button danger-button"
              disabled={!pairing}
              onClick={() => void revokePairing()}
            >
              <Unlink size={14} /> {i18n.t('mobilePairing.revoke', { ns: 'agentChat' })}{' '}
            </button>
          </div>
          {status === 'disconnected' && (
            <div className="mobile-agent-pairing__offline">
              <WifiOff size={14} />{' '}
              {i18n.t('mobilePairing.reconnectHint', { ns: 'agentChat' })}{' '}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function resolveAgentBaseUrl(): string {
  if (typeof window === 'undefined') return 'http://localhost:3100';
  const pathname = window.location.pathname;
  if (pathname === '/locode/shenbi' || pathname.startsWith('/locode/shenbi/')) {
    return `${window.location.origin}/locode/shenbi`;
  }
  return window.location.origin;
}

function resolveLocodeApiBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  const pathname = window.location.pathname;
  if (pathname === '/locode/shenbi' || pathname.startsWith('/locode/shenbi/')) {
    return `${window.location.origin}/locode/shenbi/api/locode`;
  }
  return `${window.location.origin}/apis/locode`;
}

function parseSocketMessage(value: unknown): MobileAgentHostSocketMessage | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as MobileAgentHostSocketMessage)
      : undefined;
  } catch {
    return undefined;
  }
}
