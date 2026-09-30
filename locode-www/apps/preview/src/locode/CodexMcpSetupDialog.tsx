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
  type LocodeMcpTargetApplicationInput,
} from './codex-mcp-setup';

type McpClientKey = 'codex' | 'claudeCode' | 'openCode';
type McpTokenApiAvailability = 'loading' | 'available' | 'unavailable' | 'error';
type CopyStatus = 'copied' | 'failed';

interface CodexMcpSetupDialogProps {
  open: boolean;
  onClose: () => void;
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
  }) => Promise<LocodeMcpAccessTokenCreateResponse>;
  onListMcpTokens?: () => Promise<LocodeMcpAccessTokenView[]>;
  onRevokeMcpToken?: (tokenId: string) => Promise<void>;
}

const missingFieldLabels: Record<CodexMcpSetupMissingField, string> = {
  authToken: '本次新建的 MCP 访问令牌',
  mcpStatusScope: '账号连接范围',
};

const targetBindingIssueLabels = {
  'missing-application': '当前未打开具体应用',
  'missing-tenant': '当前应用缺少租户绑定信息',
  'missing-backend-record': '后端应用列表中未找到当前应用，无法确认租户绑定',
  'context-conflict': '当前应用与租户上下文不一致，请等待页面切换完成',
  'invalid-identifier': '当前应用或租户标识格式无效',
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
          复制，包含真实 token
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

  throw clipboardError instanceof Error ? clipboardError : new Error('当前浏览器不支持剪贴板写入');
}

function getErrorStatus(error: unknown): number | undefined {
  return typeof error === 'object' && error !== null && 'status' in error
    ? Number((error as { status?: unknown }).status)
    : undefined;
}

function formatDate(value?: string): string {
  if (!value) {
    return '从未';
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
    ? '已过期'
    : '不可用';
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
  onRegenerateMcpStatusScope,
  onCreateMcpToken,
  onListMcpTokens,
  onRevokeMcpToken,
}: CodexMcpSetupDialogProps) {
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

  const refreshTokens = async () => {
    if (!onListMcpTokens) {
      setApiAvailability('unavailable');
      return;
    }
    setApiAvailability('loading');
    try {
      const nextTokens = await onListMcpTokens();
      setTokens(nextTokens.filter((token) => !isRevokedToken(token)));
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
      effectiveStatusScope,
      legacyMode,
      localArtifactRoot,
      mcpStatusToken,
      rawAuthToken,
      targetApplication,
    ],
  );
  const missingFields = useMemo(() => getCodexMcpSetupMissingFields(setupInput), [setupInput]);
  const releaseIssue = getLocodeMcpReleaseIssue();
  const canCopyManualConfiguration = !releaseIssue && Boolean(rawAuthToken && effectiveStatusScope);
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
  const copyBlocks = useMemo(
    () => ({
      codex: [
        {
          title: '~/.codex/config.toml 片段（只复制配置，不安装 Skills）',
          value: toml,
          copyLabel: 'config.toml 片段',
        },
        {
          title: 'PowerShell 验证并安装 Skills（不依赖 Codex CLI，配置片段需另行合并）',
          value: addCommand,
          copyLabel: 'Codex 验证与 Skills 安装命令',
        },
      ],
      claudeCode: [
        {
          title: '~/.claude.json 用户级 mcpServers 片段（不要写入项目 .mcp.json）',
          value: claudeCodeMcpJson,
          copyLabel: 'Claude Code 用户级配置片段',
        },
        {
          title: 'PowerShell 验证、安装 Skills 并通过 Claude CLI 更新用户级配置',
          value: claudeCodeAddCommand,
          copyLabel: 'claude mcp add-json --scope user 命令',
        },
      ],
      openCode: [
        {
          title: 'PowerShell 验证并安装 Skills（不依赖 OpenCode CLI，配置片段需另行合并）',
          value: openCodeSetupCommand,
          copyLabel: 'OpenCode 验证与 Skills 安装命令',
        },
        {
          title: '用户级 opencode.jsonc 稳定 V1 片段（只复制配置，不安装 Skills）',
          value: openCodeJsonc,
          copyLabel: 'OpenCode 用户级稳定 V1 配置片段',
        },
      ],
    }),
    [
      addCommand,
      claudeCodeAddCommand,
      claudeCodeMcpJson,
      openCodeJsonc,
      openCodeSetupCommand,
      toml,
    ],
  );

  const copyText = async (label: string, value: string) => {
    if (releaseIssue) {
      void message.warning(releaseIssue);
      return;
    }
    if (!canCopyManualConfiguration) {
      void message.warning('完整手工配置需要本次新建的令牌');
      return;
    }
    try {
      await writeClipboardText(value);
      void message.success(`已复制 ${label}`);
    } catch (error) {
      void message.error(error instanceof Error ? error.message : '复制失败，请检查浏览器权限');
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
          ? `令牌已创建，${clientLabels[clientKey]} 自动配置已复制`
          : `已再次复制 ${clientLabels[clientKey]} 自动配置`,
      );
      return true;
    } catch {
      setCopyStatuses((current) => ({ ...current, [clientKey]: 'failed' }));
      void message.error(
        createdNow
          ? '令牌已创建，但自动复制失败；请点击“复制配置”重试'
          : '复制失败，请检查浏览器剪贴板权限后重试',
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
    if (!statusScope) {
      statusScope = onRegenerateMcpStatusScope?.()?.trim() || '';
      if (statusScope) {
        setSessionStatusScope(statusScope);
      }
    }
    if (!statusScope) {
      void message.error('账号连接范围生成失败，尚未创建访问令牌');
      return;
    }

    setCreating(true);
    try {
      const created = await onCreateMcpToken({
        tokenName: `${clientName} MCP`,
        clientName,
        expiresInDays: 90,
      });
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
      const errorMessage = error instanceof Error ? error.message : '创建访问令牌失败';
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
      void message.success('访问令牌已撤销，不影响当前浏览器登录');
    } catch (error) {
      void message.error(error instanceof Error ? error.message : '撤销访问令牌失败');
    } finally {
      setRevokingTokenId(undefined);
    }
  };

  const requestRevokeToken = (token: LocodeMcpAccessTokenView) => {
    antd.Modal.confirm({
      title: '撤销访问令牌',
      content: `撤销“${token.tokenName || token.clientName}”后，仍使用该令牌的客户端会立即失效。`,
      okText: '确认撤销',
      okButtonProps: { danger: true },
      cancelText: '取消',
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
      title="Locode MCP 配置向导"
      width={760}
      onCancel={closeDialog}
      footer={[
        <antd.Button key="close" onClick={closeDialog}>
          关闭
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
            {releaseIssue ? '候选版本' : '推荐安装版本'}
          </span>
          <antd.Tag color="blue">MCP {LOCODE_MCP_VERSION}</antd.Tag>
          <antd.Tag color="purple">Skills {LOCODE_SKILLS_VERSION}</antd.Tag>
        </div>

        {!releaseIssue ? (
          <div style={{ color: '#64748b', fontSize: 12 }}>
            升级后请重启或重连客户端，并核验 MCP 与 Skills 版本；连接绿灯不代表升级完成。
          </div>
        ) : null}

        {releaseIssue ? <antd.Alert type="warning" showIcon message={releaseIssue} /> : null}

        {!releaseIssue && resolvedTargetApplication.bindingState === 'unbound' ? (
          <antd.Alert
            type="warning"
            showIcon
            message={`${targetBindingIssueLabels[resolvedTargetApplication.reason]}；可以完成客户端配置，但复制内容会禁止项目写入。`}
          />
        ) : null}

        {apiAvailability === 'unavailable' ? (
          <antd.Alert
            type="warning"
            showIcon
            message={
              releaseIssue
                ? '当前后台未提供 PAT 接口，不能创建访问令牌。'
                : '当前后台未提供 PAT 接口，不能创建访问令牌；可展开高级设置使用旧后台兼容模式。'
            }
          />
        ) : null}
        {apiAvailability === 'error' ? (
          <antd.Alert
            type="error"
            showIcon
            message="访问令牌服务调用失败，请检查登录状态或后台服务。"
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
                  ? '复制配置'
                  : '再次复制配置'
                : createdClients[activeClient]
                  ? '本次令牌已撤销'
                  : `为 ${clientLabels[activeClient]} 创建令牌并复制配置`}
            </antd.Button>
            {!activeIssuedToken && !createdClients[activeClient] ? (
              <span style={{ color: '#64748b', fontSize: 12 }}>
                创建 90 天专用令牌，并复制完整自动配置内容
              </span>
            ) : !activeIssuedToken ? (
              <span style={{ color: '#64748b', fontSize: 12 }}>
                每个客户端每次打开最多创建一枚；关闭后重新进入可再创建
              </span>
            ) : null}
          </div>
          {activeIssuedToken ? (
            <antd.Alert
              type={activeCopyStatus === 'copied' ? 'success' : 'warning'}
              showIcon
              message={
                activeCopyStatus === 'copied'
                  ? `配置已复制。令牌有效期至 ${formatDate(activeIssuedToken.expiresAt)}，请只粘贴到可信的 ${clientLabels[activeClient]} 会话。`
                  : `令牌已创建并保留到本次窗口关闭，请点击“复制配置”重试。`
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
              历史令牌（{tokens.length}）
            </summary>
            <div style={{ display: 'grid', gap: 8, padding: '0 14px 14px' }}>
              {tokens.length === 0 ? (
                <div style={{ color: '#6b7280' }}>暂无令牌</div>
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
                        {active ? '有效' : getUnavailableTokenLabel(token)}
                      </antd.Tag>
                      <div style={{ fontSize: 12 }}>过期：{formatDate(token.expiresAt)}</div>
                      <div style={{ fontSize: 12 }}>最后使用：{formatDate(token.lastUsedAt)}</div>
                      <antd.Button
                        danger
                        size="small"
                        disabled={!active}
                        loading={revokingTokenId === token.tokenId}
                        onClick={() => requestRevokeToken(token)}
                      >
                        {active ? '撤销' : getUnavailableTokenLabel(token)}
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
            高级设置与故障排查
          </summary>
          <div
            style={{
              display: 'grid',
              gap: 12,
              padding: '0 14px 14px',
              borderTop: '1px solid #f1f5f9',
            }}
          >
            <antd.Alert
              type="info"
              showIcon
              message="MCP 使用用户级独立 PAT，不绑定租户或应用，也不会替换浏览器登录 Session。PAT 泄露会影响当前用户可访问的全部 MCP 应用。"
            />

            <div
              aria-label="本次操作目标（应用及其绑定租户）"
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
              <strong style={{ color: '#111827' }}>本次操作目标</strong>
              {resolvedTargetApplication.bindingState === 'bound' ? (
                <div
                  style={{ display: 'grid', gap: 6, marginTop: 8, color: '#334155', fontSize: 13 }}
                >
                  <div>
                    租户：{resolvedTargetApplication.tenantName || '未读取名称'}（topUnit=
                    {resolvedTargetApplication.topUnit}）
                  </div>
                  <div>
                    应用：{resolvedTargetApplication.applicationName || '未读取名称'}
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

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 12,
              }}
            >
              <div>
                <div style={{ color: '#6b7280', fontSize: 12 }}>LOCODE_BASE_URL</div>
                <div style={{ wordBreak: 'break-all' }}>{baseUrl || '未读取'}</div>
              </div>
              <div>
                <div style={{ color: '#6b7280', fontSize: 12 }}>LOCODE_API_PREFIX</div>
                <div>{apiPrefix || '/locode2/api'}</div>
              </div>
              <div>
                <div style={{ color: '#6b7280', fontSize: 12 }}>LOCODE_AUTH_MODE</div>
                <antd.Tag color={legacyMode ? 'orange' : 'green'}>
                  {legacyMode ? 'session（临时兼容）' : 'bearer（PAT）'}
                </antd.Tag>
              </div>
              <div>
                <div style={{ color: '#6b7280', fontSize: 12 }}>LOCODE_AUTH_TOKEN</div>
                <span>{rawAuthToken ? maskCodexMcpToken(rawAuthToken) : '本次尚未创建'}</span>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <div style={{ color: '#6b7280', fontSize: 12 }}>LOCODE_MCP_STATUS_SCOPE</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ wordBreak: 'break-all' }}>
                    {normalizedStatusScope || '当前用户连接范围未生成'}
                  </span>
                  <antd.Button
                    size="small"
                    disabled={!onRegenerateMcpStatusScope}
                    onClick={() => {
                      const nextScope = onRegenerateMcpStatusScope?.()?.trim();
                      if (nextScope) {
                        setSessionStatusScope(nextScope);
                        void message.success('已重新生成连接范围，请重新复制配置');
                      } else {
                        void message.warning('当前缺少用户信息，暂不能重新生成连接范围');
                      }
                    }}
                  >
                    重新生成
                  </antd.Button>
                </div>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <div style={{ color: '#6b7280', fontSize: 12 }}>
                  LOCODE_MCP_LOCAL_ARTIFACT_ROOT（可选）
                </div>
                <input
                  aria-label="LOCODE_MCP_LOCAL_ARTIFACT_ROOT"
                  value={localArtifactRoot}
                  onChange={(event) => setLocalArtifactRoot(event.target.value)}
                  placeholder={String.raw`例如 C:\work\locode-artifacts`}
                  style={{
                    width: '100%',
                    minHeight: 32,
                    border: '1px solid #d9d9d9',
                    borderRadius: 6,
                    padding: '4px 11px',
                  }}
                />
              </div>
            </div>

            {apiAvailability === 'unavailable' && legacyAuthToken ? (
              <antd.Button
                size="small"
                disabled={Boolean(releaseIssue)}
                onClick={() => {
                  setLegacyMode(true);
                }}
              >
                使用旧后台临时 Session 模式
              </antd.Button>
            ) : null}

            {missingFields.length > 0 ? (
              <antd.Alert
                type="warning"
                showIcon
                message={`手工配置还缺少：${missingFields.map((field) => missingFieldLabels[field]).join('、')}`}
              />
            ) : null}

            {legacyMode ? (
              <antd.Alert
                type="warning"
                showIcon
                message="当前使用旧后台 Session 兼容模式，仅用于高级手工配置。"
              />
            ) : null}

            <div style={{ color: '#64748b', fontSize: 12 }}>
              自动复制失败或需要人工检查时再使用。以下复制内容包含本次真实凭证。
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
                message="历史令牌不保存 PAT 明文；需要手工配置时请先在本次窗口创建新令牌。"
              />
            )}
          </div>
        </details>
      </div>
    </antd.Modal>
  );
}
