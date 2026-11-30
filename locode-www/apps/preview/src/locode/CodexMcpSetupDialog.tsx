import { createDisplayError } from '@shenbi/i18n/core';
import { previewText, usePreviewLocale } from '../frontend-i18n';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import * as antd from 'antd';
import type {
  LocodeMcpAccessTokenCreateResponse,
  LocodeMcpAccessTokenView,
} from '../../../locode-shell/src/locode/client';
import {
  buildClaudeCodeMcpAddCommand,
  buildClaudeCodeMcpJson,
  buildLocodeAgentSetupPrompt,
  buildCodexMcpAddCommand,
  buildCodexMcpToml,
  buildOpenCodeMcpJsonc,
  buildOpenCodeMcpSetupCommand,
  getCodexMcpSetupMissingFields,
  getLocodeMcpReleaseIssue,
  LOCODE_MCP_VERSION,
  LOCODE_SKILLS_VERSION,
  maskCodexMcpToken,
  resolveLocodeMcpTargetApplication,
  type CodexMcpSetupInput,
  type CodexMcpSetupMissingField,
  type LocodeMcpClientKind,
  type SpecialtyMcpSetup,
  type LocodeMcpTargetApplicationInput,
} from './codex-mcp-setup';

type McpClientKey = 'codex' | 'claudeCode' | 'openCode';
type McpTokenApiAvailability = 'loading' | 'available' | 'unavailable' | 'error';
type CopyStatus = 'copied' | 'failed';

interface CodexMcpSetupDialogProps {
  open: boolean;
  onClose: () => void;
  specialty?: SpecialtyMcpSetup | undefined;
  baseUrl?: string | undefined;
  apiPrefix?: string | undefined;
  legacyAuthToken?: string | undefined;
  mcpStatusScope?: string | undefined;
  mcpStatusToken?: string | undefined;
  targetApplication?: LocodeMcpTargetApplicationInput | undefined;
  onRegenerateMcpStatusScope?: (() => string | undefined) | undefined;
  onCreateMcpToken?: (input: {
    tokenName: string;
    clientName: string;
    expiresInDays: number;
    scope?: 'locode:specialty';
  }) => Promise<LocodeMcpAccessTokenCreateResponse>;
  onListMcpTokens?: () => Promise<LocodeMcpAccessTokenView[]>;
  onRevokeMcpToken?: (tokenId: string) => Promise<void>;
}

const missingFieldLabels: Record<CodexMcpSetupMissingField, string> = {
  get authToken() {
    return previewText('mCPAccessTokenCreatedInThisDialog');
  },
  get mcpStatusScope() {
    return previewText('accountConnectionScope');
  },
};

const targetBindingIssueLabels = {
  get 'missing-application'() {
    return previewText('noApplicationIsCurrentlyOpen');
  },
  get 'missing-tenant'() {
    return previewText('theCurrentApplicationHasNoTenantBindingInformation');
  },
  get 'missing-backend-record'() {
    return previewText(
      'theCurrentApplicationWasNotFoundInTheBackendListItsTenantBindingCannotBeConfirmed',
    );
  },
  get 'context-conflict'() {
    return previewText('theApplicationAndTenantContextDoNotMatchWaitForThePageSwitchToFinish');
  },
  get 'invalid-identifier'() {
    return previewText('theApplicationOrTenantIDFormatIsInvalid');
  },
} as const;

const clientLabels: Record<McpClientKey, string> = {
  codex: 'Codex',
  claudeCode: 'Claude Code',
  openCode: 'OpenCode',
};

const clientKinds: Record<McpClientKey, LocodeMcpClientKind> = {
  codex: 'codex',
  claudeCode: 'claude-code',
  openCode: 'opencode',
};

const clientBadgeStyles: Record<McpClientKey, CSSProperties> = {
  codex: { background: '#111827', color: '#ffffff' },
  claudeCode: { background: '#d97706', color: '#fff7ed' },
  openCode: { background: '#2563eb', color: '#eff6ff' },
};

function ClientTabLabel({ client, label }: { client: McpClientKey; label: string }) {
  usePreviewLocale();
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <span
        aria-hidden
        style={{
          width: 22,
          height: 22,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 6,
          fontSize: 10,
          fontWeight: 700,
          lineHeight: 1,
          ...clientBadgeStyles[client],
        }}
      >
        {client === 'codex' ? 'C' : client === 'claudeCode' ? 'CC' : 'OC'}
      </span>
      <span>{label}</span>
    </span>
  );
}

function redactToken(value: string, token?: string): string {
  const normalized = token?.trim();
  return normalized ? value.split(normalized).join(maskCodexMcpToken(normalized)) : value;
}

function CopyBlock({
  title,
  value,
  displayValue,
  disabled,
  onCopy,
}: {
  title: string;
  value: string;
  displayValue: string;
  disabled: boolean;
  onCopy: () => void;
}) {
  usePreviewLocale();
  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 6, overflow: 'hidden' }}>
      <div
        style={{
          minHeight: 38,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '8px 12px',
          background: '#f8fafc',
          borderBottom: '1px solid #e5e7eb',
        }}
      >
        <span style={{ fontWeight: 600, color: '#111827' }}>{title}</span>
        <antd.Button size="small" type="primary" disabled={disabled} onClick={onCopy}>
          {previewText('copyIncludingTheRealToken')}
        </antd.Button>
      </div>
      <textarea
        readOnly
        value={displayValue}
        aria-label={title}
        style={{
          width: '100%',
          minHeight: 178,
          display: 'block',
          border: 0,
          resize: 'vertical',
          padding: 12,
          color: '#111827',
          background: '#ffffff',
          fontFamily:
            'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
          fontSize: 12,
          lineHeight: 1.6,
          outline: 'none',
        }}
      />
    </div>
  );
}

async function writeClipboardText(value: string): Promise<void> {
  let clipboardError: unknown;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch (error) {
      clipboardError = error;
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    if (document.execCommand?.('copy')) {
      return;
    }
  } finally {
    textarea.remove();
  }

  throw clipboardError instanceof Error
    ? clipboardError
    : createDisplayError(() => previewText('thisBrowserDoesNotSupportClipboardWrites'));
}

function getErrorStatus(error: unknown): number | undefined {
  return typeof error === 'object' && error !== null && 'status' in error
    ? Number((error as { status?: unknown }).status)
    : undefined;
}

function formatDate(value?: string): string {
  if (!value) {
    return previewText('never');
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function dateValue(value?: string): number {
  if (!value) {
    return Number.NEGATIVE_INFINITY;
  }
  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? Number.NEGATIVE_INFINITY : timestamp;
}

function isActiveToken(token: LocodeMcpAccessTokenView): boolean {
  return token.status === 'ACTIVE' && !token.revokedAt && dateValue(token.expiresAt) > Date.now();
}

function isRevokedToken(token: LocodeMcpAccessTokenView): boolean {
  return token.status.toUpperCase() === 'REVOKED' || Boolean(token.revokedAt);
}

function getUnavailableTokenLabel(token: LocodeMcpAccessTokenView): string {
  return token.status.toUpperCase() === 'EXPIRED' || dateValue(token.expiresAt) <= Date.now()
    ? previewText('expired')
    : previewText('unavailable');
}

export function CodexMcpSetupDialog({
  open,
  onClose,
  baseUrl,
  apiPrefix,
  legacyAuthToken,
  mcpStatusScope,
  mcpStatusToken,
  targetApplication,
  specialty,
  onRegenerateMcpStatusScope,
  onCreateMcpToken,
  onListMcpTokens,
  onRevokeMcpToken,
}: CodexMcpSetupDialogProps) {
  usePreviewLocale();
  const { message } = antd.App.useApp();
  const [activeClient, setActiveClient] = useState<McpClientKey>('codex');
  const [issuedTokens, setIssuedTokens] = useState<
    Partial<Record<McpClientKey, LocodeMcpAccessTokenCreateResponse>>
  >({});
  const [copyStatuses, setCopyStatuses] = useState<Partial<Record<McpClientKey, CopyStatus>>>({});
  const [createdClients, setCreatedClients] = useState<Partial<Record<McpClientKey, true>>>({});
  const [tokens, setTokens] = useState<LocodeMcpAccessTokenView[]>([]);
  const [apiAvailability, setApiAvailability] = useState<McpTokenApiAvailability>('loading');
  const [creating, setCreating] = useState(false);
  const [revokingTokenId, setRevokingTokenId] = useState<string>();
  const [legacyMode, setLegacyMode] = useState(false);
  const [localArtifactRoot, setLocalArtifactRoot] = useState('');
  const [sessionStatusScope, setSessionStatusScope] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);

  const [bundleState, setBundleState] = useState<'loading' | 'ready' | 'missing'>('loading');
  const bundleUrl = specialty?.mcpPackage;
  useEffect(() => {
    if (!open || !bundleUrl) return;
    const controller = new AbortController();
    setBundleState('loading');
    fetch(bundleUrl, { method: 'HEAD', cache: 'no-store', signal: controller.signal })
      .then((response) => {
        const type = response.headers.get('content-type') || '';
        if (!controller.signal.aborted)
          setBundleState(
            response.ok &&
              /application\/(?:octet-stream|(?:x-)?gzip|x-(?:compressed-)?tar)/i.test(type)
              ? 'ready'
              : 'missing',
          );
      })
      .catch(() => {
        if (!controller.signal.aborted) setBundleState('missing');
      });
    return () => controller.abort();
  }, [open, bundleUrl]);

  const refreshTokens = async () => {
    if (!onListMcpTokens) {
      setApiAvailability('unavailable');
      return;
    }
    setApiAvailability('loading');
    try {
      const nextTokens = await onListMcpTokens();
      setTokens(
        nextTokens.filter(
          (token) =>
            !isRevokedToken(token) &&
            (specialty
              ? token.scopes?.includes('locode:specialty')
              : !token.scopes?.includes('locode:specialty')),
        ),
      );
      setApiAvailability('available');
    } catch (error) {
      const status = getErrorStatus(error);
      setApiAvailability(
        status === 404 || status === 405 || status === 501 ? 'unavailable' : 'error',
      );
    }
  };

  useEffect(() => {
    if (!open) {
      setActiveClient('codex');
      setIssuedTokens({});
      setCopyStatuses({});
      setCreatedClients({});
      setLegacyMode(false);
      setLocalArtifactRoot('');
      setSessionStatusScope('');
      setHistoryOpen(false);
      return;
    }
    setHistoryOpen(false);
    void refreshTokens();
    // The callback is stable in App; reloading is intentionally tied to opening the dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const activeIssuedToken = issuedTokens[activeClient];
  const activeCopyStatus = copyStatuses[activeClient];
  const rawAuthToken = legacyMode ? legacyAuthToken : activeIssuedToken?.token;
  const effectiveStatusScope = mcpStatusScope?.trim() || sessionStatusScope;
  const resolvedTargetApplication = useMemo(
    () => resolveLocodeMcpTargetApplication(targetApplication),
    [targetApplication],
  );
  const setupInput = useMemo<CodexMcpSetupInput>(
    () => ({
      baseUrl,
      specialty,
      apiPrefix,
      authMode: legacyMode ? 'session' : 'bearer',
      authToken: rawAuthToken,
      mcpStatusScope: effectiveStatusScope,
      mcpStatusToken,
      localWorkspacePath: localArtifactRoot,
      targetApplication,
    }),
    [
      apiPrefix,
      baseUrl,
      specialty,
      effectiveStatusScope,
      legacyMode,
      localArtifactRoot,
      mcpStatusToken,
      rawAuthToken,
      targetApplication,
    ],
  );
  const missingFields = useMemo(() => getCodexMcpSetupMissingFields(setupInput), [setupInput]);
  const releaseIssue = specialty
    ? bundleState === 'ready'
      ? undefined
      : previewText(
          bundleState === 'loading' ? 'checkingSpecialtyMcpPackage' : 'missingSpecialtyMcpPackage',
        )
    : getLocodeMcpReleaseIssue();
  const canCopyManualConfiguration =
    !releaseIssue && Boolean(rawAuthToken && (specialty || effectiveStatusScope));
  const toml = useMemo(
    () => (releaseIssue ? '' : buildCodexMcpToml(setupInput)),
    [setupInput, releaseIssue],
  );
  const addCommand = useMemo(
    () => (releaseIssue ? '' : buildCodexMcpAddCommand(setupInput)),
    [setupInput, releaseIssue],
  );
  const claudeCodeMcpJson = useMemo(
    () => (releaseIssue ? '' : buildClaudeCodeMcpJson(setupInput)),
    [setupInput, releaseIssue],
  );
  const claudeCodeAddCommand = useMemo(
    () => (releaseIssue ? '' : buildClaudeCodeMcpAddCommand(setupInput)),
    [setupInput, releaseIssue],
  );
  const openCodeJsonc = useMemo(
    () => (releaseIssue ? '' : buildOpenCodeMcpJsonc(setupInput)),
    [setupInput, releaseIssue],
  );
  const openCodeSetupCommand = useMemo(
    () => (releaseIssue ? '' : buildOpenCodeMcpSetupCommand(setupInput)),
    [setupInput, releaseIssue],
  );
  const copyBlocks = useMemo(() => {
    if (specialty) {
      const configBlocks = (config: string, command: string) => [
        {
          title: previewText('specialtyClientConfig'),
          copyLabel: previewText('specialtyClientConfig'),
          value: config,
        },
        {
          title: previewText('specialtyClientCommands'),
          copyLabel: previewText('specialtyClientCommands'),
          value: command,
        },
      ];
      return {
        codex: configBlocks(toml, addCommand),
        claudeCode: configBlocks(claudeCodeMcpJson, claudeCodeAddCommand),
        openCode: configBlocks(openCodeJsonc, openCodeSetupCommand),
      };
    }
    return {
      codex: [
        {
          get title() {
            return previewText('codexConfigTomlSnippetConfigurationOnlyDoesNotInstallSkills');
          },
          value: toml,
          get copyLabel() {
            return previewText('configTomlSnippet');
          },
        },
        {
          get title() {
            return previewText(
              'powerShellVerificationAndSkillsInstallationCodexCLIIsOptionalMergeTheConfigurationSnippetSeparately',
            );
          },
          value: addCommand,
          get copyLabel() {
            return previewText('codexVerificationSkillsInstallationCommands');
          },
        },
      ],
      claudeCode: [
        {
          get title() {
            return previewText('claudeJsonUserMcpServersSnippetDoNotWriteToProjectMcpJson');
          },
          value: claudeCodeMcpJson,
          get copyLabel() {
            return previewText('claudeCodeUserConfigurationSnippet');
          },
        },
        {
          get title() {
            return previewText(
              'powerShellVerificationSkillsInstallationAndUserConfigurationUpdateThroughClaudeCLI',
            );
          },
          value: claudeCodeAddCommand,
          get copyLabel() {
            return previewText('claudeMcpAddJsonScopeUserCommand');
          },
        },
      ],
      openCode: [
        {
          get title() {
            return previewText(
              'powerShellVerificationAndSkillsInstallationOpenCodeCLIIsOptionalMergeTheConfigurationSnippetSeparately',
            );
          },
          value: openCodeSetupCommand,
          get copyLabel() {
            return previewText('openCodeVerificationSkillsInstallationCommands');
          },
        },
        {
          get title() {
            return previewText(
              'userOpencodeJsoncStableV1SnippetConfigurationOnlyDoesNotInstallSkills',
            );
          },
          value: openCodeJsonc,
          get copyLabel() {
            return previewText('openCodeStableV1UserConfigurationSnippet');
          },
        },
      ],
    };
  }, [
    specialty,
    addCommand,
    claudeCodeAddCommand,
    claudeCodeMcpJson,
    openCodeJsonc,
    openCodeSetupCommand,
    toml,
  ]);

  const copyText = async (label: string, value: string) => {
    if (releaseIssue) {
      void message.warning(releaseIssue);
      return;
    }
    if (!canCopyManualConfiguration) {
      void message.warning(
        previewText('completeManualConfigurationRequiresTheTokenCreatedInThisDialog'),
      );
      return;
    }
    try {
      await writeClipboardText(value);
      void message.success(previewText('copiedLabel', { label: label }));
    } catch (error) {
      void message.error(
        error instanceof Error ? error.message : previewText('copyFailedCheckBrowserPermissions'),
      );
    }
  };

  const copyTokenConfiguration = async (
    clientKey: McpClientKey,
    token: LocodeMcpAccessTokenCreateResponse,
    statusScope: string,
    createdNow: boolean,
  ): Promise<boolean> => {
    if (releaseIssue) {
      void message.warning(releaseIssue);
      return false;
    }
    const prompt = buildLocodeAgentSetupPrompt(
      {
        ...setupInput,
        authMode: 'bearer',
        authToken: token.token,
        mcpStatusScope: statusScope,
      },
      clientKinds[clientKey],
    );
    try {
      await writeClipboardText(prompt);
      setCopyStatuses((current) => ({ ...current, [clientKey]: 'copied' }));
      void message.success(
        createdNow
          ? previewText('tokenCreatedConfigurationCopied', { client: clientLabels[clientKey] })
          : previewText('clientConfigurationCopiedAgain', { client: clientLabels[clientKey] }),
      );
      return true;
    } catch {
      setCopyStatuses((current) => ({ ...current, [clientKey]: 'failed' }));
      void message.error(
        createdNow
          ? previewText('theTokenWasCreatedButAutomaticCopyingFailedClickCopyConfigurationToRetry')
          : previewText('copyFailedCheckBrowserClipboardPermissionsAndRetry'),
      );
      return false;
    }
  };

  const createTokenAndCopy = async () => {
    if (releaseIssue) {
      void message.warning(releaseIssue);
      return;
    }
    if (!onCreateMcpToken) {
      return;
    }
    const clientKey = activeClient;
    const clientName = clientLabels[clientKey];
    let statusScope = effectiveStatusScope;
    if (!statusScope && !specialty) {
      statusScope = onRegenerateMcpStatusScope?.()?.trim() || '';
      if (statusScope) {
        setSessionStatusScope(statusScope);
      }
    }
    if (!statusScope && !specialty) {
      void message.error(
        previewText('accountConnectionScopeCouldNotBeGeneratedNoAccessTokenWasCreated'),
      );
      return;
    }

    setCreating(true);
    try {
      const created = await onCreateMcpToken({
        tokenName: specialty ? `${clientName} · Locode 领域知识库` : `${clientName} MCP`,
        clientName,
        expiresInDays: 90,
        ...(specialty ? { scope: 'locode:specialty' as const } : {}),
      });
      if (specialty && (created.scopes?.length !== 1 || created.scopes[0] !== 'locode:specialty')) {
        if (onRevokeMcpToken) await onRevokeMcpToken(created.tokenId);
        throw createDisplayError(() => previewText('specialtyTokenScopeMismatch'));
      }
      setCreatedClients((current) => ({ ...current, [clientKey]: true }));
      setIssuedTokens((current) => ({ ...current, [clientKey]: created }));
      setCopyStatuses((current) => {
        const next = { ...current };
        delete next[clientKey];
        return next;
      });
      setLegacyMode(false);
      await copyTokenConfiguration(clientKey, created, statusScope, true);
      await refreshTokens();
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : previewText('failedToCreateTheAccessToken');
      if (/上限|limit|maximum/i.test(errorMessage)) {
        setHistoryOpen(true);
      }
      void message.error(errorMessage);
    } finally {
      setCreating(false);
    }
  };

  const revokeToken = async (tokenId: string) => {
    if (!onRevokeMcpToken) {
      return;
    }
    setRevokingTokenId(tokenId);
    try {
      await onRevokeMcpToken(tokenId);
      setTokens((current) => current.filter((token) => token.tokenId !== tokenId));
      setIssuedTokens((current) => {
        const next = { ...current };
        for (const key of Object.keys(clientLabels) as McpClientKey[]) {
          if (next[key]?.tokenId === tokenId) {
            delete next[key];
          }
        }
        return next;
      });
      setCopyStatuses((current) => {
        const next = { ...current };
        for (const key of Object.keys(clientLabels) as McpClientKey[]) {
          if (next[key] && issuedTokens[key]?.tokenId === tokenId) {
            delete next[key];
          }
        }
        return next;
      });
      await refreshTokens();
      void message.success(previewText('theAccessTokenWasRevokedYourBrowserLoginRemainsActive'));
    } catch (error) {
      void message.error(
        error instanceof Error ? error.message : previewText('failedToRevokeTheAccessToken'),
      );
    } finally {
      setRevokingTokenId(undefined);
    }
  };

  const requestRevokeToken = (token: LocodeMcpAccessTokenView) => {
    antd.Modal.confirm({
      get title() {
        return previewText('revokeAccessToken');
      },
      content: previewText('revokeTokenConfirm', { name: token.tokenName || token.clientName }),
      get okText() {
        return previewText('confirmRevocation');
      },
      okButtonProps: { danger: true },
      get cancelText() {
        return previewText('common.cancel');
      },
      onOk: () => revokeToken(token.tokenId),
    });
  };

  const closeDialog = () => {
    setIssuedTokens({});
    setCopyStatuses({});
    setCreatedClients({});
    setLegacyMode(false);
    setLocalArtifactRoot('');
    setSessionStatusScope('');
    setHistoryOpen(false);
    onClose();
  };
  const normalizedStatusScope = effectiveStatusScope;

  return (
    <antd.Modal
      open={open}
      title={previewText('locodeMCPSetupWizard')}
      width={760}
      onCancel={closeDialog}
      footer={[
        <antd.Button key="close" onClick={closeDialog}>
          {previewText('common.close')}
        </antd.Button>,
      ]}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <antd.Tabs
          activeKey={activeClient}
          onChange={(key) => {
            setActiveClient(key as McpClientKey);
            setLegacyMode(false);
          }}
          items={(Object.keys(clientLabels) as McpClientKey[]).map((key) => ({
            key,
            label: <ClientTabLabel client={key} label={clientLabels[key]} />,
          }))}
        />

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ color: '#64748b', fontSize: 12 }}>
            {specialty
              ? previewText('specialtyMcpPlatformBuild')
              : releaseIssue
                ? previewText('candidateVersion')
                : previewText('recommendedInstallationVersion')}
          </span>
          <antd.Tag color="blue">MCP {LOCODE_MCP_VERSION}</antd.Tag>
          {!specialty && <antd.Tag color="purple">Skills {LOCODE_SKILLS_VERSION}</antd.Tag>}
        </div>

        {!specialty && !releaseIssue ? (
          <div style={{ color: '#64748b', fontSize: 12 }}>
            {previewText(
              'restartOrReconnectTheClientAfterUpgradingThenVerifyMCPAndSkillsVersionsAGreenConnectionIndicatorDoesNotConfirmTheUpgradeIsComplete',
            )}
          </div>
        ) : null}

        {!specialty && !releaseIssue ? (
          <antd.Alert type="info" showIcon message={previewText('mcpUpgradeNotice')} />
        ) : null}

        {releaseIssue ? <antd.Alert type="warning" showIcon message={releaseIssue} /> : null}

        {specialty && (
          <antd.Alert type="info" showIcon message={previewText('specialtyMcpScopeNotice')} />
        )}
        {!specialty && !releaseIssue && resolvedTargetApplication.bindingState === 'unbound' ? (
          <antd.Alert
            type="warning"
            showIcon
            message={previewText('targetBindingWarning', {
              reason: targetBindingIssueLabels[resolvedTargetApplication.reason],
            })}
          />
        ) : null}

        {apiAvailability === 'unavailable' ? (
          <antd.Alert
            type="warning"
            showIcon
            message={
              releaseIssue || specialty
                ? previewText('theBackendDoesNotProvideAPATAPIAnAccessTokenCannotBeCreated')
                : previewText(
                    'theBackendDoesNotProvideAPATAPIAnAccessTokenCannotBeCreatedExpandAdvancedSettingsToUseLegacyBackendMode',
                  )
            }
          />
        ) : null}
        {apiAvailability === 'error' ? (
          <antd.Alert
            type="error"
            showIcon
            message={previewText(
              'theAccessTokenServiceFailedCheckLoginStatusOrBackendAvailability',
            )}
          />
        ) : null}

        <div
          style={{
            display: 'grid',
            gap: 12,
            padding: 16,
            border: '1px solid #dbeafe',
            borderRadius: 10,
            background: '#f8fbff',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <antd.Button
              type="primary"
              loading={creating}
              disabled={
                Boolean(releaseIssue) ||
                (activeIssuedToken
                  ? false
                  : Boolean(createdClients[activeClient]) ||
                    apiAvailability !== 'available' ||
                    !onCreateMcpToken)
              }
              onClick={() => {
                if (activeIssuedToken) {
                  void copyTokenConfiguration(
                    activeClient,
                    activeIssuedToken,
                    effectiveStatusScope,
                    false,
                  );
                } else {
                  void createTokenAndCopy();
                }
              }}
            >
              {activeIssuedToken
                ? activeCopyStatus === 'failed'
                  ? previewText('copyConfiguration')
                  : previewText('copyConfigurationAgain')
                : createdClients[activeClient]
                  ? previewText('theTokenFromThisDialogWasRevoked')
                  : previewText('createClientToken', { client: clientLabels[activeClient] })}
            </antd.Button>
            {!activeIssuedToken && !createdClients[activeClient] ? (
              <span style={{ color: '#64748b', fontSize: 12 }}>
                {previewText('createADedicated90DayTokenAndCopyTheCompleteAutomaticSetupContent')}
              </span>
            ) : !activeIssuedToken ? (
              <span style={{ color: '#64748b', fontSize: 12 }}>
                {previewText(
                  'atMostOneTokenIsCreatedForEachClientPerDialogSessionReopenTheDialogToCreateAnother',
                )}
              </span>
            ) : null}
          </div>
          {activeIssuedToken ? (
            <antd.Alert
              type={activeCopyStatus === 'copied' ? 'success' : 'warning'}
              showIcon
              message={
                activeCopyStatus === 'copied'
                  ? previewText('copiedTokenValidity', {
                      expiry: formatDate(activeIssuedToken.expiresAt),
                      client: clientLabels[activeClient],
                    })
                  : previewText(
                      'theTokenIsRetainedUntilThisDialogClosesClickCopyConfigurationToRetry',
                    )
              }
            />
          ) : null}
        </div>

        {apiAvailability === 'available' ? (
          <details
            open={historyOpen}
            onToggle={(event) => setHistoryOpen(event.currentTarget.open)}
            style={{ border: '1px solid #e5e7eb', borderRadius: 8, background: '#ffffff' }}
          >
            <summary
              style={{ cursor: 'pointer', padding: '12px 14px', color: '#334155', fontWeight: 600 }}
            >
              {previewText('historicalTokenCount', { count: tokens.length })}
            </summary>
            <div style={{ display: 'grid', gap: 8, padding: '0 14px 14px' }}>
              {tokens.length === 0 ? (
                <div style={{ color: '#6b7280' }}>{previewText('noTokens')}</div>
              ) : (
                tokens.map((token) => {
                  const active = isActiveToken(token);
                  return (
                    <div
                      key={token.tokenId}
                      style={{
                        display: 'grid',
                        gridTemplateColumns:
                          'minmax(180px, 1.2fr) auto minmax(135px, 1fr) minmax(135px, 1fr) auto',
                        gap: 10,
                        alignItems: 'center',
                        padding: 10,
                        border: '1px solid #e5e7eb',
                        borderRadius: 6,
                      }}
                    >
                      <div>
                        <div>{token.tokenName || token.clientName}</div>
                        <div style={{ color: '#6b7280', fontSize: 12 }}>{token.clientName}</div>
                      </div>
                      <antd.Tag color={active ? 'green' : 'default'}>
                        {active ? previewText('valid') : getUnavailableTokenLabel(token)}
                      </antd.Tag>
                      <div style={{ fontSize: 12 }}>
                        {previewText('expiryDate', { date: formatDate(token.expiresAt) })}
                      </div>
                      <div style={{ fontSize: 12 }}>
                        {previewText('lastUseDate', { date: formatDate(token.lastUsedAt) })}
                      </div>
                      <antd.Button
                        danger
                        size="small"
                        disabled={!active}
                        loading={revokingTokenId === token.tokenId}
                        onClick={() => requestRevokeToken(token)}
                      >
                        {active ? previewText('revoke') : getUnavailableTokenLabel(token)}
                      </antd.Button>
                    </div>
                  );
                })
              )}
            </div>
          </details>
        ) : null}

        <details
          style={{
            border: '1px solid #e5e7eb',
            borderRadius: 8,
            background: '#ffffff',
          }}
        >
          <summary
            style={{
              cursor: 'pointer',
              padding: '12px 14px',
              color: '#334155',
              fontWeight: 600,
            }}
          >
            {previewText('advancedSettingsTroubleshooting')}
          </summary>
          <div
            style={{
              display: 'grid',
              gap: 12,
              padding: '0 14px 14px',
              borderTop: '1px solid #f1f5f9',
            }}
          >
            {!specialty && (
              <>
                {' '}
                <antd.Alert
                  type="info"
                  showIcon
                  message={previewText(
                    'mCPUsesAnIndependentUserPATItIsNotBoundToATenantOrApplicationAndDoesNotReplaceTheBrowserLoginSessionALeakedPATAffectsAllMCPApplicationsAccessibleToTheUser',
                  )}
                />
                <div
                  aria-label={previewText('currentTargetApplicationAndItsTenant')}
                  style={{
                    border: `1px solid ${
                      resolvedTargetApplication.bindingState === 'bound' ? '#bbf7d0' : '#fde68a'
                    }`,
                    borderRadius: 8,
                    background:
                      resolvedTargetApplication.bindingState === 'bound' ? '#f0fdf4' : '#fffbeb',
                    padding: '12px 14px',
                  }}
                >
                  <strong style={{ color: '#111827' }}>{previewText('currentTarget')}</strong>
                  {resolvedTargetApplication.bindingState === 'bound' ? (
                    <div
                      style={{
                        display: 'grid',
                        gap: 6,
                        marginTop: 8,
                        color: '#334155',
                        fontSize: 13,
                      }}
                    >
                      <div>
                        {previewText('tenant')}
                        {resolvedTargetApplication.tenantName || previewText('nameNotRead')}
                        （topUnit=
                        {resolvedTargetApplication.topUnit}）
                      </div>
                      <div>
                        {previewText('application')}
                        {resolvedTargetApplication.applicationName || previewText('nameNotRead')}
                        （applicationId=
                        {resolvedTargetApplication.applicationId}）
                      </div>
                    </div>
                  ) : (
                    <div style={{ color: '#92400e', fontSize: 13, marginTop: 8 }}>
                      {targetBindingIssueLabels[resolvedTargetApplication.reason]}
                    </div>
                  )}
                </div>
              </>
            )}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 12,
              }}
            >
              <div>
                <div style={{ color: '#6b7280', fontSize: 12 }}>LOCODE_BASE_URL</div>
                <div style={{ wordBreak: 'break-all' }}>{baseUrl || previewText('notRead')}</div>
              </div>
              <div>
                <div style={{ color: '#6b7280', fontSize: 12 }}>LOCODE_API_PREFIX</div>
                <div>{apiPrefix || '/locode2/api'}</div>
              </div>
              <div>
                <div style={{ color: '#6b7280', fontSize: 12 }}>LOCODE_AUTH_MODE</div>
                <antd.Tag color={legacyMode ? 'orange' : 'green'}>
                  {legacyMode ? previewText('sessionTemporaryCompatibility') : 'bearer（PAT）'}
                </antd.Tag>
              </div>
              <div>
                <div style={{ color: '#6b7280', fontSize: 12 }}>LOCODE_AUTH_TOKEN</div>
                <span>
                  {rawAuthToken
                    ? maskCodexMcpToken(rawAuthToken)
                    : previewText('notCreatedInThisDialogYet')}
                </span>
              </div>
              {!specialty && (
                <>
                  {' '}
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div style={{ color: '#6b7280', fontSize: 12 }}>LOCODE_MCP_STATUS_SCOPE</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ wordBreak: 'break-all' }}>
                        {normalizedStatusScope || previewText('connectionScopeNotGenerated')}
                      </span>
                      <antd.Button
                        size="small"
                        disabled={!onRegenerateMcpStatusScope}
                        onClick={() => {
                          const nextScope = onRegenerateMcpStatusScope?.()?.trim();
                          if (nextScope) {
                            setSessionStatusScope(nextScope);
                            void message.success(
                              previewText('connectionScopeRegeneratedCopyTheConfigurationAgain'),
                            );
                          } else {
                            void message.warning(
                              previewText(
                                'userInformationIsUnavailableConnectionScopeCannotBeRegeneratedYet',
                              ),
                            );
                          }
                        }}
                      >
                        {previewText('regenerate')}
                      </antd.Button>
                    </div>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div style={{ color: '#6b7280', fontSize: 12 }}>
                      {previewText('lOCODEMCPLOCALARTIFACTROOTOptional')}
                    </div>
                    <input
                      aria-label="LOCODE_MCP_LOCAL_ARTIFACT_ROOT"
                      value={localArtifactRoot}
                      onChange={(event) => setLocalArtifactRoot(event.target.value)}
                      placeholder={previewText('forExampleCWorkLocodeArtifacts')}
                      style={{
                        width: '100%',
                        minHeight: 32,
                        border: '1px solid #d9d9d9',
                        borderRadius: 6,
                        padding: '4px 11px',
                      }}
                    />
                  </div>
                </>
              )}
            </div>

            {!specialty && apiAvailability === 'unavailable' && legacyAuthToken ? (
              <antd.Button
                size="small"
                disabled={Boolean(releaseIssue)}
                onClick={() => {
                  setLegacyMode(true);
                }}
              >
                {previewText('useTemporarySessionModeForAnOlderBackend')}
              </antd.Button>
            ) : null}

            {missingFields.length > 0 ? (
              <antd.Alert
                type="warning"
                showIcon
                message={previewText('missingManualConfigFields', {
                  fields: missingFields.map((field) => missingFieldLabels[field]).join('、'),
                })}
              />
            ) : null}

            {legacyMode ? (
              <antd.Alert
                type="warning"
                showIcon
                message={previewText(
                  'usingSessionCompatibilityModeForAnOlderBackendForAdvancedManualConfigurationOnly',
                )}
              />
            ) : null}

            <div style={{ color: '#64748b', fontSize: 12 }}>
              {previewText(
                'useThisWhenAutomaticCopyingFailsOrManualReviewIsNeededTheCopiedContentIncludesTheRealCredentialsFromThisDialog',
              )}
            </div>
            {releaseIssue ? null : rawAuthToken ? (
              copyBlocks[activeClient].map((block) => (
                <CopyBlock
                  key={block.title}
                  title={block.title}
                  value={block.value}
                  displayValue={redactToken(block.value, rawAuthToken)}
                  disabled={!canCopyManualConfiguration}
                  onCopy={() => void copyText(block.copyLabel, block.value)}
                />
              ))
            ) : (
              <antd.Alert
                type="info"
                showIcon
                message={previewText(
                  'historicalTokensDoNotStorePATPlaintextCreateANewTokenInThisDialogBeforeConfiguringManually',
                )}
              />
            )}
          </div>
        </details>
      </div>
    </antd.Modal>
  );
}
