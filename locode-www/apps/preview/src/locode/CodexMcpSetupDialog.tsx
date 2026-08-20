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
  maskCodexMcpToken,
  resolveLocodeMcpTargetApplication,
  type CodexMcpSetupInput,
  type CodexMcpSetupMissingField,
  type LocodeMcpClientKind,
  type LocodeMcpTargetApplicationInput,
} from './codex-mcp-setup';

type McpClientKey = 'codex' | 'claudeCode' | 'openCode';
type McpTokenApiAvailability = 'loading' | 'available' | 'unavailable' | 'error';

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
  }) => Promise<LocodeMcpAccessTokenCreateResponse>;
  onListMcpTokens?: () => Promise<LocodeMcpAccessTokenView[]>;
  onRevokeMcpToken?: (tokenId: string) => Promise<void>;
}

const missingFieldLabels: Record<CodexMcpSetupMissingField, string> = {
  authToken: 'MCP 访问令牌或可复用配置',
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

function AgentPromptBlock({
  clientLabel,
  displayValue,
  disabled,
  credentialMode,
  onCopy,
}: {
  clientLabel: string;
  displayValue: string;
  disabled: boolean;
  credentialMode: 'inline-created-token' | 'existing-client-config' | 'missing';
  onCopy: () => void;
}) {
  const title = `推荐：复制给 ${clientLabel}，让它自动安装 MCP 和 Skills`;
  return (
    <div
      style={{
        display: 'grid',
        gap: 12,
        padding: 16,
        border: '1px solid #91caff',
        borderRadius: 8,
        background: '#f0f7ff',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div>
          <div style={{ color: '#111827', fontWeight: 600 }}>{title}</div>
          <div style={{ color: '#475569', fontSize: 12, marginTop: 4 }}>
            适合普通用户；客户端 CLI 不是必需条件，没有 CLI 时 Agent 会安全修改用户配置文件。
          </div>
        </div>
        <antd.Button type="primary" disabled={disabled} onClick={onCopy}>
          复制给 {clientLabel} 自动配置
        </antd.Button>
      </div>

      <ol style={{ margin: 0, paddingLeft: 20, color: '#334155', lineHeight: 1.8 }}>
        <li>
          {credentialMode === 'existing-client-config'
            ? '复用下方已选择的有效令牌；Agent 会从当前客户端用户配置中安全读取并核对。'
            : '首次配置时创建当前客户端的专用访问令牌。'}
        </li>
        <li>复制并粘贴给 {clientLabel}，按提示批准 Skills、doctor 和用户配置操作。</li>
        <li>安装完成后重启 {clientLabel} 或新建会话，再验证连接。</li>
      </ol>

      <antd.Alert
        type={credentialMode === 'existing-client-config' ? 'info' : 'warning'}
        showIcon
        message={
          credentialMode === 'existing-client-config'
            ? `复制内容不包含 PAT；仅适用于 ${clientLabel} 用户级配置中仍保存所选令牌的情况。缺失或不匹配时 Agent 会停止。`
            : `复制内容包含 ${clientLabel} 专用 PAT，只能粘贴到可信的 ${clientLabel} 会话，禁止发送到共享聊天、工单或公开渠道。`
        }
      />

      <textarea
        readOnly
        value={displayValue}
        aria-label={`${clientLabel} 自动配置提示词`}
        style={{
          width: '100%',
          minHeight: 210,
          display: 'block',
          border: '1px solid #bfdbfe',
          borderRadius: 6,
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

function isReusableToken(token: LocodeMcpAccessTokenView, clientName: string): boolean {
  return isActiveToken(token) && token.clientName === clientName;
}

function selectPreferredToken(
  tokens: LocodeMcpAccessTokenView[],
  clientName: string,
): LocodeMcpAccessTokenView | undefined {
  return tokens
    .filter((token) => isReusableToken(token, clientName))
    .sort((left, right) => {
      const lastUsedDifference = dateValue(right.lastUsedAt) - dateValue(left.lastUsedAt);
      return lastUsedDifference || dateValue(right.createdAt) - dateValue(left.createdAt);
    })[0];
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
  const [issuedToken, setIssuedToken] = useState<LocodeMcpAccessTokenCreateResponse>();
  const [selectedTokenId, setSelectedTokenId] = useState<string>();
  const [tokens, setTokens] = useState<LocodeMcpAccessTokenView[]>([]);
  const [apiAvailability, setApiAvailability] = useState<McpTokenApiAvailability>('loading');
  const [creating, setCreating] = useState(false);
  const [revokingTokenId, setRevokingTokenId] = useState<string>();
  const [legacyMode, setLegacyMode] = useState(false);
  const [localArtifactRoot, setLocalArtifactRoot] = useState('');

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
      setIssuedToken(undefined);
      setSelectedTokenId(undefined);
      setLegacyMode(false);
      setLocalArtifactRoot('');
      return;
    }
    void refreshTokens();
    // The callback is stable in App; reloading is intentionally tied to opening the dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open || issuedToken) {
      return;
    }
    const clientName = clientLabels[activeClient];
    setSelectedTokenId((current) => {
      const currentToken = tokens.find((token) => token.tokenId === current);
      if (currentToken && isReusableToken(currentToken, clientName)) {
        return current;
      }
      return selectPreferredToken(tokens, clientName)?.tokenId;
    });
  }, [activeClient, issuedToken, open, tokens]);

  const rawAuthToken = legacyMode ? legacyAuthToken : issuedToken?.token;
  const selectedToken = useMemo(
    () => tokens.find((token) => token.tokenId === selectedTokenId),
    [selectedTokenId, tokens],
  );
  const reusableSelectedToken =
    selectedToken && isReusableToken(selectedToken, clientLabels[activeClient])
      ? selectedToken
      : undefined;
  const existingCredential =
    !legacyMode && !rawAuthToken && reusableSelectedToken
      ? {
          tokenId: reusableSelectedToken.tokenId,
          tokenName: reusableSelectedToken.tokenName,
          clientName: reusableSelectedToken.clientName,
        }
      : undefined;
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
      existingCredential,
      mcpStatusScope,
      mcpStatusToken,
      localWorkspacePath: localArtifactRoot,
      targetApplication,
    }),
    [
      apiPrefix,
      baseUrl,
      existingCredential,
      legacyMode,
      localArtifactRoot,
      mcpStatusScope,
      mcpStatusToken,
      rawAuthToken,
      targetApplication,
    ],
  );
  const missingFields = useMemo(() => getCodexMcpSetupMissingFields(setupInput), [setupInput]);
  const canCopyAgentPrompt = missingFields.length === 0;
  const canCopyManualConfiguration = Boolean(rawAuthToken && mcpStatusScope?.trim());
  const credentialMode = rawAuthToken
    ? 'inline-created-token'
    : existingCredential
      ? 'existing-client-config'
      : 'missing';
  const toml = useMemo(() => buildCodexMcpToml(setupInput), [setupInput]);
  const addCommand = useMemo(() => buildCodexMcpAddCommand(setupInput), [setupInput]);
  const claudeCodeMcpJson = useMemo(() => buildClaudeCodeMcpJson(setupInput), [setupInput]);
  const claudeCodeAddCommand = useMemo(
    () => buildClaudeCodeMcpAddCommand(setupInput),
    [setupInput],
  );
  const openCodeJsonc = useMemo(() => buildOpenCodeMcpJsonc(setupInput), [setupInput]);
  const openCodeSetupCommand = useMemo(
    () => buildOpenCodeMcpSetupCommand(setupInput),
    [setupInput],
  );
  const agentSetupPrompt = useMemo(
    () => buildLocodeAgentSetupPrompt(setupInput, clientKinds[activeClient]),
    [activeClient, setupInput],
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

  const copyText = async (label: string, value: string, agentPrompt = false) => {
    const copyAllowed = agentPrompt ? canCopyAgentPrompt : canCopyManualConfiguration;
    if (!copyAllowed) {
      void message.warning(
        agentPrompt ? '请选择可复用令牌或创建新令牌' : '完整手工配置需要本次新建的令牌',
      );
      return;
    }
    if (!navigator.clipboard?.writeText) {
      void message.error('当前浏览器不支持剪贴板写入');
      return;
    }
    await navigator.clipboard.writeText(value);
    void message.success(
      agentPrompt
        ? credentialMode === 'existing-client-config'
          ? `已复制 ${label}，内容不含 PAT，将复用 ${clientLabels[activeClient]} 用户级配置中的所选令牌`
          : `已复制 ${label}，内容包含专用 PAT，请只粘贴到可信的 ${clientLabels[activeClient]} 会话`
        : `已复制 ${label}`,
    );
  };

  const createToken = async () => {
    if (!onCreateMcpToken) {
      return;
    }
    setCreating(true);
    try {
      const clientName = clientLabels[activeClient];
      const created = await onCreateMcpToken({
        tokenName: `${clientName} MCP`,
        clientName,
      });
      setIssuedToken(created);
      setSelectedTokenId(created.tokenId);
      setLegacyMode(false);
      await refreshTokens();
      void message.success('访问令牌已创建；明文仅在本次对话框打开期间保留');
    } catch (error) {
      void message.error(error instanceof Error ? error.message : '创建访问令牌失败');
    } finally {
      setCreating(false);
    }
  };

  const requestCreateToken = () => {
    if (!reusableSelectedToken && !issuedToken) {
      void createToken();
      return;
    }
    antd.Modal.confirm({
      title: '已有可复用的有效令牌',
      content: '继续创建会增加一个新令牌。仅在首次配置、原配置丢失或主动轮换时使用。',
      okText: '仍然创建',
      cancelText: '取消',
      onOk: createToken,
    });
  };

  const revokeToken = async (tokenId: string) => {
    if (!onRevokeMcpToken) {
      return;
    }
    setRevokingTokenId(tokenId);
    try {
      await onRevokeMcpToken(tokenId);
      setTokens((current) => current.filter((token) => token.tokenId !== tokenId));
      if (issuedToken?.tokenId === tokenId) {
        setIssuedToken(undefined);
      }
      if (selectedTokenId === tokenId) {
        setSelectedTokenId(undefined);
      }
      await refreshTokens();
      void message.success('访问令牌已撤销，不影响当前浏览器登录');
    } catch (error) {
      void message.error(error instanceof Error ? error.message : '撤销访问令牌失败');
    } finally {
      setRevokingTokenId(undefined);
    }
  };

  const closeDialog = () => {
    setIssuedToken(undefined);
    setSelectedTokenId(undefined);
    setLegacyMode(false);
    setLocalArtifactRoot('');
    onClose();
  };
  const normalizedStatusScope = (mcpStatusScope ?? '').trim();

  return (
    <antd.Modal
      open={open}
      title="Locode MCP 配置向导"
      width={920}
      onCancel={closeDialog}
      footer={[
        <antd.Button key="close" onClick={closeDialog}>
          关闭
        </antd.Button>,
      ]}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <antd.Alert
          type="info"
          showIcon
          message="MCP 使用用户级独立 PAT，不绑定租户或应用，也不会读取、替换或轮换浏览器登录 Session。PAT 泄露会影响当前用户有权访问的全部 MCP 应用，请妥善保管。公开 npm 包可直接启动；大页面本地文件模式可选，且只读取下方显式配置的项目根目录。"
        />

        <div
          aria-label="本次操作目标（应用及其绑定租户）"
          style={{
            border: `1px solid ${
              resolvedTargetApplication.bindingState === 'bound' ? '#bbf7d0' : '#fde68a'
            }`,
            borderRadius: 8,
            background: resolvedTargetApplication.bindingState === 'bound' ? '#f0fdf4' : '#fffbeb',
            padding: '12px 14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <strong style={{ color: '#111827' }}>本次操作目标（应用及其绑定租户）</strong>
            <antd.Tag color={resolvedTargetApplication.bindingState === 'bound' ? 'green' : 'gold'}>
              {resolvedTargetApplication.bindingState === 'bound' ? '已自动绑定' : '未绑定'}
            </antd.Tag>
          </div>
          {resolvedTargetApplication.bindingState === 'bound' ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 8,
                color: '#334155',
                fontSize: 13,
              }}
            >
              <div>
                租户：{resolvedTargetApplication.tenantName || '未读取名称'}（topUnit=
                {resolvedTargetApplication.topUnit}）
              </div>
              <div>
                应用：{resolvedTargetApplication.applicationName || '未读取名称'}（applicationId=
                {resolvedTargetApplication.applicationId}）
              </div>
              <div style={{ gridColumn: '1 / -1', color: '#64748b', fontSize: 12 }}>
                这些标识只用于防止项目操作串线，不会写入用户级 PAT 或固定到 MCP 环境变量。
              </div>
            </div>
          ) : (
            <div style={{ color: '#92400e', fontSize: 13 }}>
              {targetBindingIssueLabels[resolvedTargetApplication.reason]}。仍可配置 MCP 和 Skills，
              但提示词会禁止项目写入，直到后续任务明确并核对 applicationId 与 topUnit。
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
          <div>
            <div style={{ color: '#6b7280', fontSize: 12, marginBottom: 4 }}>LOCODE_BASE_URL</div>
            <div style={{ color: '#111827', wordBreak: 'break-all' }}>{baseUrl || '未读取'}</div>
          </div>
          <div>
            <div style={{ color: '#6b7280', fontSize: 12, marginBottom: 4 }}>LOCODE_API_PREFIX</div>
            <div style={{ color: '#111827', wordBreak: 'break-all' }}>
              {apiPrefix || '/locode2/api'}
            </div>
          </div>
          <div>
            <div style={{ color: '#6b7280', fontSize: 12, marginBottom: 4 }}>LOCODE_AUTH_MODE</div>
            <antd.Tag color={legacyMode ? 'orange' : 'green'}>
              {legacyMode ? 'session（临时兼容）' : 'bearer（PAT）'}
            </antd.Tag>
          </div>
          <div>
            <div style={{ color: '#6b7280', fontSize: 12, marginBottom: 4 }}>
              LOCODE_AUTH_TOKEN（用户级，不绑定租户或应用）
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <antd.Tag color={rawAuthToken || reusableSelectedToken ? 'green' : 'red'}>
                {rawAuthToken
                  ? '本次新建'
                  : reusableSelectedToken
                    ? '复用已有配置'
                    : '待选择或创建'}
              </antd.Tag>
              <span style={{ color: '#111827' }}>
                {rawAuthToken
                  ? maskCodexMcpToken(rawAuthToken)
                  : reusableSelectedToken
                    ? `${reusableSelectedToken.tokenName || reusableSelectedToken.clientName}（tokenId=${reusableSelectedToken.tokenId}）`
                    : '未选择有效令牌'}
              </span>
            </div>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <div style={{ color: '#6b7280', fontSize: 12, marginBottom: 4 }}>
              LOCODE_MCP_STATUS_SCOPE（账号连接标识，不是租户）
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <antd.Tag color={normalizedStatusScope ? 'green' : 'red'}>
                {normalizedStatusScope ? '已生成' : '未生成'}
              </antd.Tag>
              <span style={{ color: '#111827', wordBreak: 'break-all' }}>
                {normalizedStatusScope || '当前用户连接范围未生成'}
              </span>
              <antd.Button
                size="small"
                disabled={!onRegenerateMcpStatusScope}
                onClick={() => {
                  const nextScope = onRegenerateMcpStatusScope?.();
                  if (nextScope) {
                    void message.success('已重新生成连接范围，请重新复制 MCP 配置');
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
            <div style={{ color: '#6b7280', fontSize: 12, marginBottom: 4 }}>
              LOCODE_MCP_LOCAL_ARTIFACT_ROOT（可选，大页面本地文件根目录）
            </div>
            <input
              aria-label="LOCODE_MCP_LOCAL_ARTIFACT_ROOT"
              value={localArtifactRoot}
              onChange={(event) => setLocalArtifactRoot(event.target.value)}
              placeholder={String.raw`例如 C:\work\locode-artifacts；必须是当前客户端可访问的绝对项目目录`}
              style={{
                width: '100%',
                minHeight: 32,
                border: '1px solid #d9d9d9',
                borderRadius: 6,
                padding: '4px 11px',
                color: '#111827',
                background: '#ffffff',
                outline: 'none',
              }}
            />
            <div style={{ color: '#64748b', fontSize: 12, marginTop: 4 }}>
              留空时继续使用原有 artifacts 参数。不要填写用户主目录或系统临时目录；填写后复制的
              配置和 doctor 会验证该目录。
            </div>
          </div>
        </div>

        {apiAvailability === 'unavailable' ? (
          <antd.Alert
            type="warning"
            showIcon
            message={
              <span>
                当前后台未提供 PAT 接口。
                {legacyAuthToken ? (
                  <antd.Button
                    size="small"
                    onClick={() => {
                      setIssuedToken(undefined);
                      setLegacyMode(true);
                    }}
                  >
                    使用旧后台临时 Session 模式
                  </antd.Button>
                ) : null}
              </span>
            }
          />
        ) : null}
        {apiAvailability === 'error' ? (
          <antd.Alert
            type="error"
            showIcon
            message="PAT 接口调用失败，请检查登录状态或后台服务；未自动降级到 Session。"
          />
        ) : null}

        <antd.Tabs
          activeKey={activeClient}
          onChange={(key) => {
            setActiveClient(key as McpClientKey);
            setIssuedToken(undefined);
            setSelectedTokenId(undefined);
            setLegacyMode(false);
          }}
          items={(Object.keys(clientLabels) as McpClientKey[]).map((key) => ({
            key,
            label: <ClientTabLabel client={key} label={clientLabels[key]} />,
          }))}
        />

        {apiAvailability === 'available' ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <antd.Button
              type={reusableSelectedToken || issuedToken ? 'default' : 'primary'}
              loading={creating}
              onClick={requestCreateToken}
            >
              {reusableSelectedToken || issuedToken
                ? '创建新令牌（仅首次/轮换）'
                : `为 ${clientLabels[activeClient]} 创建 90 天访问令牌`}
            </antd.Button>
            <span style={{ color: '#6b7280', fontSize: 12 }}>
              {reusableSelectedToken
                ? '已自动选择最近使用的有效令牌，可直接复制下方提示词。'
                : '首次配置或原配置丢失时才需创建；明文关闭对话框后即清除。'}
            </span>
          </div>
        ) : null}

        {issuedToken ? (
          <antd.Alert
            type="success"
            showIcon
            message={`令牌 ${issuedToken.tokenName} 已创建，有效期至 ${formatDate(issuedToken.expiresAt)}。请立即复制给 ${clientLabels[activeClient]} 自动配置。`}
          />
        ) : null}

        {missingFields.length > 0 ? (
          <antd.Alert
            type="warning"
            showIcon
            message={`还缺少：${missingFields.map((field) => missingFieldLabels[field]).join('、')}`}
          />
        ) : null}

        {!legacyMode ? (
          <AgentPromptBlock
            clientLabel={clientLabels[activeClient]}
            displayValue={redactToken(agentSetupPrompt, rawAuthToken)}
            disabled={!canCopyAgentPrompt}
            credentialMode={credentialMode}
            onCopy={() =>
              void copyText(`${clientLabels[activeClient]} 自动配置提示词`, agentSetupPrompt, true)
            }
          />
        ) : (
          <antd.Alert
            type="warning"
            showIcon
            message="当前使用旧后台 Session 兼容模式。为避免把浏览器 Session 发送到 Agent 聊天，不提供自动配置提示词，请仅使用下方高级手动配置。"
          />
        )}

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
            高级手动配置与故障排查
          </summary>
          <div
            style={{
              display: 'grid',
              gap: 12,
              padding: '0 14px 14px',
              borderTop: '1px solid #f1f5f9',
            }}
          >
            <div style={{ color: '#64748b', fontSize: 12, paddingTop: 12 }}>
              {!rawAuthToken && reusableSelectedToken
                ? '当前正在安全复用客户端已有配置；令牌列表只有标识信息，没有可用于手工片段的 PAT 明文。'
                : '自动配置失败、Agent 缺少终端权限或需要人工检查时再使用。配置文件片段不依赖客户端 CLI；标明 CLI 的命令仅在对应命令可用时运行。以下复制内容同样包含真实凭证。'}
            </div>
            {!rawAuthToken && reusableSelectedToken ? (
              <antd.Alert
                type="info"
                showIcon
                message="令牌列表不保存 PAT 明文，因此复用模式不生成可能写入空令牌的手工配置。请使用上方自动配置提示词；如本地客户端配置已丢失，请创建一次新令牌。"
              />
            ) : (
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
            )}
          </div>
        </details>

        {apiAvailability === 'available' ? (
          <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 12 }}>
            <div style={{ fontWeight: 600, marginBottom: 8 }}>已签发的 MCP 访问令牌</div>
            {tokens.length === 0 ? (
              <div style={{ color: '#6b7280' }}>暂无令牌</div>
            ) : (
              <div style={{ display: 'grid', gap: 8 }}>
                {tokens.map((token) => {
                  const active = isActiveToken(token);
                  const reusable = isReusableToken(token, clientLabels[activeClient]);
                  const selected = selectedTokenId === token.tokenId;
                  return (
                    <div
                      key={token.tokenId}
                      style={{
                        display: 'grid',
                        gridTemplateColumns:
                          'auto minmax(190px, 1fr) minmax(150px, 1fr) minmax(150px, 1fr) auto',
                        gap: 12,
                        alignItems: 'center',
                        padding: 10,
                        border: `1px solid ${selected ? '#1677ff' : '#e5e7eb'}`,
                        borderRadius: 6,
                        background: selected ? '#f0f7ff' : '#ffffff',
                      }}
                    >
                      <input
                        type="radio"
                        name={`locode-mcp-token-${activeClient}`}
                        aria-label={`使用 ${token.tokenName || token.clientName}`}
                        checked={selected}
                        disabled={!reusable}
                        onChange={() => {
                          setIssuedToken(undefined);
                          setLegacyMode(false);
                          setSelectedTokenId(token.tokenId);
                        }}
                      />
                      <div>
                        <div>{token.tokenName || token.clientName}</div>
                        <div style={{ color: '#6b7280', fontSize: 12 }}>{token.clientName}</div>
                        <div style={{ color: '#94a3b8', fontSize: 11 }}>ID：{token.tokenId}</div>
                      </div>
                      <div style={{ fontSize: 12 }}>过期：{formatDate(token.expiresAt)}</div>
                      <div style={{ fontSize: 12 }}>最后使用：{formatDate(token.lastUsedAt)}</div>
                      <antd.Button
                        danger
                        size="small"
                        disabled={!active}
                        loading={revokingTokenId === token.tokenId}
                        onClick={() => void revokeToken(token.tokenId)}
                      >
                        {active ? '撤销' : getUnavailableTokenLabel(token)}
                      </antd.Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </antd.Modal>
  );
}
