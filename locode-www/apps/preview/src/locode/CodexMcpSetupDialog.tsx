import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import * as antd from 'antd';
import {
  buildClaudeCodeMcpAddCommand,
  buildClaudeCodeMcpJson,
  buildCodexMcpAddCommand,
  buildCodexMcpToml,
  buildOpenCodeMcpJsonc,
  CODEX_MCP_LOCAL_WORKSPACE_PATH_KEY,
  getCodexMcpSetupMissingFields,
  maskCodexMcpToken,
  normalizeCodexMcpWorkspacePath,
  type CodexMcpSetupInput,
  type CodexMcpSetupMissingField,
} from './codex-mcp-setup';

type McpClientKey = 'codex' | 'claudeCode' | 'openCode';

interface CodexMcpSetupDialogProps {
  open: boolean;
  onClose: () => void;
  baseUrl?: string | undefined;
  apiPrefix?: string | undefined;
  authToken?: string | undefined;
  applicationId?: string | undefined;
  mcpStatusScope?: string | undefined;
  onRegenerateMcpStatusScope?: (() => string | undefined) | undefined;
}

const missingFieldLabels: Record<CodexMcpSetupMissingField, string> = {
  localWorkspacePath: '本地 locode-www 路径',
  authToken: '登录 token',
  applicationId: '当前应用 applicationId',
  mcpStatusScope: '当前用户连接范围',
};

const clientBadgeStyles: Record<McpClientKey, CSSProperties> = {
  codex: {
    background: '#111827',
    color: '#ffffff',
  },
  claudeCode: {
    background: '#d97706',
    color: '#fff7ed',
  },
  openCode: {
    background: '#2563eb',
    color: '#eff6ff',
  },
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

function readStoredWorkspacePath(): string {
  if (typeof localStorage === 'undefined') {
    return '';
  }
  try {
    return localStorage.getItem(CODEX_MCP_LOCAL_WORKSPACE_PATH_KEY) ?? '';
  } catch {
    return '';
  }
}

function writeStoredWorkspacePath(value: string): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  try {
    localStorage.setItem(CODEX_MCP_LOCAL_WORKSPACE_PATH_KEY, value);
  } catch {
    // localStorage may be unavailable in embedded or privacy-restricted browsers.
  }
}

function CopyBlock({
  title,
  value,
  disabled,
  onCopy,
}: {
  title: string;
  value: string;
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
        value={value}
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

export function CodexMcpSetupDialog({
  open,
  onClose,
  baseUrl,
  apiPrefix,
  authToken,
  applicationId,
  mcpStatusScope,
  onRegenerateMcpStatusScope,
}: CodexMcpSetupDialogProps) {
  const { message } = antd.App.useApp();
  const [localWorkspacePath, setLocalWorkspacePath] = useState('');
  const [activeClient, setActiveClient] = useState<McpClientKey>('codex');

  useEffect(() => {
    if (open) {
      setLocalWorkspacePath(readStoredWorkspacePath());
    }
  }, [open]);

  const setupInput = useMemo<CodexMcpSetupInput>(
    () => ({
      localWorkspacePath,
      baseUrl,
      apiPrefix,
      authToken,
      applicationId,
      mcpStatusScope,
    }),
    [apiPrefix, applicationId, authToken, baseUrl, localWorkspacePath, mcpStatusScope],
  );
  const missingFields = useMemo(() => getCodexMcpSetupMissingFields(setupInput), [setupInput]);
  const canCopy = missingFields.length === 0;
  const toml = useMemo(() => buildCodexMcpToml(setupInput), [setupInput]);
  const addCommand = useMemo(() => buildCodexMcpAddCommand(setupInput), [setupInput]);
  const claudeCodeMcpJson = useMemo(() => buildClaudeCodeMcpJson(setupInput), [setupInput]);
  const claudeCodeAddCommand = useMemo(
    () => buildClaudeCodeMcpAddCommand(setupInput),
    [setupInput],
  );
  const openCodeJsonc = useMemo(() => buildOpenCodeMcpJsonc(setupInput), [setupInput]);

  const copyBlocks = useMemo(
    () => ({
      codex: [
        {
          title: '~/.codex/config.toml 片段',
          value: toml,
          copyLabel: 'config.toml 片段',
        },
        {
          title: 'PowerShell codex mcp add 命令',
          value: addCommand,
          copyLabel: 'codex mcp add 命令',
        },
      ],
      claudeCode: [
        {
          title: '.mcp.json 片段',
          value: claudeCodeMcpJson,
          copyLabel: 'Claude Code .mcp.json 片段',
        },
        {
          title: 'PowerShell claude mcp add 命令',
          value: claudeCodeAddCommand,
          copyLabel: 'claude mcp add 命令',
        },
      ],
      openCode: [
        {
          title: 'opencode.jsonc 片段',
          value: openCodeJsonc,
          copyLabel: 'OpenCode opencode.jsonc 片段',
        },
      ],
    }),
    [addCommand, claudeCodeAddCommand, claudeCodeMcpJson, openCodeJsonc, toml],
  );

  const copyText = async (label: string, value: string) => {
    if (!canCopy) {
      void message.warning('缺少必要信息，暂不能复制完整配置');
      return;
    }
    if (!navigator.clipboard?.writeText) {
      void message.error('当前浏览器不支持剪贴板写入');
      return;
    }
    await navigator.clipboard.writeText(value);
    void message.success(`已复制 ${label}`);
  };

  const normalizedWorkspacePath = normalizeCodexMcpWorkspacePath(localWorkspacePath);
  const normalizedStatusScope = (mcpStatusScope ?? '').trim();

  return (
    <antd.Modal
      open={open}
      title="Locode MCP 配置向导"
      width={860}
      onCancel={onClose}
      footer={[
        <antd.Button key="close" onClick={onClose}>
          关闭
        </antd.Button>,
      ]}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <antd.Alert
          type="info"
          showIcon
          message="浏览器不能安全写入本机客户端配置文件，本向导只生成可复制配置。复制内容会包含真实 token。"
        />

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
          <div>
            <div style={{ color: '#6b7280', fontSize: 12, marginBottom: 4 }}>LOCODE_BASE_URL</div>
            <div style={{ color: '#111827', wordBreak: 'break-all' }}>{baseUrl || '未读取'}</div>
          </div>
          <div>
            <div style={{ color: '#6b7280', fontSize: 12, marginBottom: 4 }}>LOCODE_API_PREFIX</div>
            <div style={{ color: '#111827', wordBreak: 'break-all' }}>
              {apiPrefix || '/apis/locode'}
            </div>
          </div>
          <div>
            <div style={{ color: '#6b7280', fontSize: 12, marginBottom: 4 }}>LOCODE_AUTH_TOKEN</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <antd.Tag color={authToken ? 'green' : 'red'}>
                {authToken ? '已读取' : '未读取'}
              </antd.Tag>
              <span style={{ color: '#111827' }}>{maskCodexMcpToken(authToken)}</span>
            </div>
          </div>
          <div>
            <div style={{ color: '#6b7280', fontSize: 12, marginBottom: 4 }}>
              LOCODE_APPLICATION_ID
            </div>
            <div style={{ color: '#111827', wordBreak: 'break-all' }}>
              {applicationId || '未进入应用'}
            </div>
          </div>
          <div>
            <div style={{ color: '#6b7280', fontSize: 12, marginBottom: 4 }}>
              LOCODE_MCP_STATUS_SCOPE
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
                    void message.warning('当前缺少应用或用户信息，暂不能重新生成连接范围');
                  }
                }}
              >
                重新生成
              </antd.Button>
            </div>
          </div>
        </div>

        <div>
          <label
            htmlFor="codex-mcp-workspace-path"
            style={{ display: 'block', color: '#374151', fontWeight: 600, marginBottom: 6 }}
          >
            本地 locode-www 路径
          </label>
          <antd.Input
            id="codex-mcp-workspace-path"
            value={localWorkspacePath}
            placeholder={String.raw`请输入本机 locode-www 目录，例如 C:\Users\zhang\Code\Centit\locode-platform\locode-www`}
            onChange={(event) => {
              const nextValue = event.target.value;
              setLocalWorkspacePath(nextValue);
              writeStoredWorkspacePath(nextValue);
            }}
          />
          <div style={{ marginTop: 4, color: '#6b7280', fontSize: 12 }}>
            {normalizedWorkspacePath
              ? '已保存到当前浏览器 localStorage，下次打开会自动回填。'
              : '这是你本机 locode-www 仓库目录；上面的灰字只是示例，浏览器无法自动读取，请手动粘贴。'}
          </div>
        </div>

        {missingFields.length > 0 ? (
          <antd.Alert
            type="warning"
            showIcon
            message={`还缺少：${missingFields.map((field) => missingFieldLabels[field]).join('、')}`}
          />
        ) : null}

        <antd.Tabs
          activeKey={activeClient}
          onChange={(key) => setActiveClient(key as McpClientKey)}
          items={[
            {
              key: 'codex',
              label: <ClientTabLabel client="codex" label="Codex" />,
            },
            {
              key: 'claudeCode',
              label: <ClientTabLabel client="claudeCode" label="Claude Code" />,
            },
            {
              key: 'openCode',
              label: <ClientTabLabel client="openCode" label="OpenCode" />,
            },
          ]}
        />
        {copyBlocks[activeClient].map((block) => (
          <CopyBlock
            key={block.title}
            title={block.title}
            value={block.value}
            disabled={!canCopy}
            onCopy={() => void copyText(block.copyLabel, block.value)}
          />
        ))}
      </div>
    </antd.Modal>
  );
}
