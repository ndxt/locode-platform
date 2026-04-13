import {
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  FileImage,
  FileText,
  LoaderCircle,
  PauseCircle,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import MarkdownIt from 'markdown-it';
import { getStoredAttachment } from '@shenbi/editor-plugin-ai-chat';
import type {
  AgentAssistantTextMessage,
  AgentConfirmationRequestMessage,
  AgentDisplayMessage,
  AgentStatusLogMessage,
  AgentSummaryFileChange,
  AgentThoughtTraceMessage,
  AgentTurnActivityMessage,
  AgentUserTextMessage,
} from '../agent/types';
import { AgentTurnSummaryCard } from './AgentTurnSummaryCard';

const markdownRenderer = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
});

interface AgentMessageListProps {
  messages: AgentDisplayMessage[];
  onOpenFile?: (file: AgentSummaryFileChange) => void;
  onOpenTraceAnalysis?(): void;
  onToggleThought?(messageId: string): void;
  onToggleActivity?(messageId: string): void;
  onConfirmRequest?(messageId: string): void;
  onCancelRequest?(messageId: string): void;
  onSelectRequest?(messageId: string, fileId: string): void;
  onRetryFailedTurn?(): void;
}

type ActorScopedMessage = AgentThoughtTraceMessage | AgentTurnActivityMessage;

type MessageBlock =
  | { kind: 'single'; message: AgentDisplayMessage }
  | { kind: 'actor'; actorKey: string; messages: ActorScopedMessage[] }
  | { kind: 'confirmation'; message: AgentConfirmationRequestMessage }
  | { kind: 'status'; message: AgentStatusLogMessage };

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getRetryLabel(): string {
  if (typeof navigator !== 'undefined') {
    const language = navigator.language.toLowerCase();
    if (language.startsWith('zh')) {
      return '重试';
    }
  }
  return 'Retry';
}

function describeConversationRole(message: AgentUserTextMessage | AgentAssistantTextMessage): string {
  return message.role === 'user' ? '你' : 'AI Agent';
}

function describeStatusLevel(level: AgentStatusLogMessage['level']): string {
  if (level === 'error') {
    return '失败';
  }
  if (level === 'success') {
    return '结果';
  }
  return '过程';
}

function isDangerousConfirmation(message: AgentConfirmationRequestMessage): boolean {
  if (message.requestType === 'delete_shadow_docs') {
    return true;
  }
  return message.targets.some((target) => target.change === 'deleted');
}

function describePlanChange(change: AgentConfirmationRequestMessage['targets'][number]['change']): string {
  if (change === 'created') {
    return '新增';
  }
  if (change === 'deleted') {
    return '删除';
  }
  return '修改';
}

function describePlanDocType(docType: AgentConfirmationRequestMessage['targets'][number]['docType']): string {
  if (docType === 'page') {
    return '页面';
  }
  if (docType === 'api') {
    return '接口';
  }
  if (docType === 'model') {
    return '模型';
  }
  return '文档';
}

function describePlanOwner(owner?: AgentConfirmationRequestMessage['targets'][number]['owner']): string | null {
  if (owner === 'page-specialist') {
    return '页面';
  }
  if (owner === 'api-specialist') {
    return '接口';
  }
  if (owner === 'model-specialist') {
    return '模型';
  }
  if (owner === 'cleanup-specialist') {
    return '清理';
  }
  return null;
}

function describePlanDocTypeBadgeClass(
  docType: AgentConfirmationRequestMessage['targets'][number]['docType'],
): string {
  if (docType === 'page') {
    return 'border-sky-400/25 bg-sky-500/[0.08] text-text-primary';
  }
  if (docType === 'api') {
    return 'border-violet-400/25 bg-violet-500/[0.08] text-text-primary';
  }
  if (docType === 'model') {
    return 'border-emerald-400/25 bg-emerald-500/[0.08] text-text-primary';
  }
  return 'border-border-ide bg-bg-canvas text-text-secondary';
}

function describePlanChangeBadgeClass(
  change: AgentConfirmationRequestMessage['targets'][number]['change'],
): string {
  if (change === 'created') {
    return 'border-emerald-400/25 bg-emerald-500/[0.08] text-text-primary';
  }
  if (change === 'deleted') {
    return 'border-red-400/25 bg-red-500/[0.08] text-text-primary';
  }
  return 'border-amber-400/25 bg-amber-500/[0.08] text-text-primary';
}

function getPlanDocTypeOrder(
  docType: AgentConfirmationRequestMessage['targets'][number]['docType'],
): number {
  if (docType === 'page') {
    return 0;
  }
  if (docType === 'api') {
    return 1;
  }
  if (docType === 'model') {
    return 2;
  }
  return 3;
}

function getGroupedPlanTargets(targets: AgentConfirmationRequestMessage['targets']) {
  const grouped = new Map<
    AgentConfirmationRequestMessage['targets'][number]['docType'],
    AgentConfirmationRequestMessage['targets']
  >();

  for (const target of targets) {
    const current = grouped.get(target.docType) ?? [];
    grouped.set(target.docType, [...current, target]);
  }

  return [...grouped.entries()]
    .sort(([leftType], [rightType]) => getPlanDocTypeOrder(leftType) - getPlanDocTypeOrder(rightType))
    .map(([docType, items]) => ({ docType, items }));
}

function PendingIndicator() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
      <span>等待确认中</span>
    </span>
  );
}

function ElapsedSecondsLabel({
  startTimestamp,
  mode,
}: {
  startTimestamp: number;
  mode: 'waiting' | 'running';
}) {
  const [elapsedSeconds, setElapsedSeconds] = useState(() =>
    Math.max(0, Math.floor((Date.now() - startTimestamp) / 1000)),
  );

  useEffect(() => {
    setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startTimestamp) / 1000)));
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startTimestamp) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [startTimestamp]);

  return (
    <div className="mt-1 text-[11px] leading-4 text-text-secondary">
      {mode === 'waiting' ? '已等待' : '已运行'} {elapsedSeconds}s
    </div>
  );
}

function AssistantMarkdown({ content }: { content: string }) {
  return (
    <div
      className={[
        'markdown-body whitespace-normal text-[12px] leading-5 text-text-primary',
        '[&_p]:mb-2 [&_p:last-child]:mb-0',
        '[&_ul]:mb-2 [&_ul]:list-disc [&_ul]:pl-5',
        '[&_ol]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5',
        '[&_li]:mb-0.5 [&_li:last-child]:mb-0',
        '[&_li>p]:mb-0 [&_li>p]:leading-5',
        '[&_strong]:font-semibold',
        '[&_em]:italic',
        '[&_a]:text-primary [&_a]:underline',
        '[&_code]:rounded [&_code]:bg-bg-canvas [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[11px]',
        '[&_pre]:mb-3 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:border [&_pre]:border-border-ide [&_pre]:bg-bg-canvas [&_pre]:p-3',
        '[&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-[11px]',
        '[&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-border-ide [&_blockquote]:pl-3 [&_blockquote]:text-text-secondary',
        '[&_hr]:my-3 [&_hr]:border-border-ide',
      ].join(' ')}
      dangerouslySetInnerHTML={{ __html: markdownRenderer.render(content) }}
    />
  );
}

function resolveFailureRecommendedAction(failureReason?: string): string {
  if (!failureReason) {
    return '先查看当前 trace 的问题 turn，再决定是否直接重试。';
  }
  if (/数据库/u.test(failureReason)) {
    return '先补齐目标数据库文档或明确数据库选择，再重试执行。';
  }
  if (/Tool\s+"[^"]+"/iu.test(failureReason) || /tool/i.test(failureReason)) {
    return '打开诊断页检查失败工具的输入与返回，再决定是否重试。';
  }
  if (/json|格式|parse|解析/iu.test(failureReason)) {
    return '先查看原始返回并收紧格式约束，再决定是否重试。';
  }
  if (/timeout|超时|latency|延迟/iu.test(failureReason)) {
    return '缩小任务范围或拆分步骤，避免单次执行过重。';
  }
  return '先打开诊断页定位问题 turn，再决定是否直接重试。';
}

function parseFailedAssistantMessage(content: string): {
  result: string;
  failureReason?: string;
  debugLogName?: string;
  recommendedAction: string;
} {
  const lines = content
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const result = lines[0] ?? '本轮未完整完成。';
  const failureReason = lines
    .find((line) => line.startsWith('失败原因：'))
    ?.slice('失败原因：'.length)
    .trim();
  const debugLogName = lines
    .find((line) => line.startsWith('调试日志：'))
    ?.slice('调试日志：'.length)
    .trim()
    .split('（本地：')[0]
    ?.trim();

  return {
    result,
    ...(failureReason ? { failureReason } : {}),
    ...(debugLogName ? { debugLogName } : {}),
    recommendedAction: resolveFailureRecommendedAction(failureReason),
  };
}

function ConversationMessageCard({
  message,
  onRetryFailedTurn,
  onOpenTraceAnalysis,
}: {
  message: AgentUserTextMessage | AgentAssistantTextMessage;
  onRetryFailedTurn?: () => void;
  onOpenTraceAnalysis?: () => void;
}) {
  const isUser = message.role === 'user';
  if (!isUser && !message.content) {
    return null;
  }
  const isSuccessfulAssistant =
    message.role === 'assistant'
    && (
      /^本轮已完成/u.test(message.content)
      || /^已完成(?:创建|修改|删除)/u.test(message.content)
    )
    && !/本轮已完成分析/u.test(message.content);
  const isFailedAssistant =
    message.role === 'assistant'
    && /^本轮未完整完成/u.test(message.content)
    && /失败原因：/u.test(message.content);
  const parsedFailure = isFailedAssistant ? parseFailedAssistantMessage(message.content) : null;
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[92%] rounded-lg border px-3 py-2 text-[12px] leading-5 ${
          isUser
            ? 'border-primary/40 bg-primary/12 text-text-primary whitespace-pre-wrap'
            : isSuccessfulAssistant
              ? 'border-emerald-400/40 bg-emerald-500/[0.08] text-text-primary'
            : isFailedAssistant
              ? 'border-red-400/40 bg-red-500/[0.06] text-text-primary'
              : 'border-border-ide bg-bg-panel text-text-primary'
        }`}
      >
        <div className="mb-1 flex items-center justify-between gap-3 text-[10px] uppercase tracking-wider text-text-secondary">
          <span>{describeConversationRole(message)}</span>
          <span>{formatTimestamp(message.timestamp)}</span>
        </div>
        {isUser ? (
          <>
            {message.content ? <div>{message.content}</div> : null}
            {message.attachments && message.attachments.length > 0 ? (
              <MessageAttachmentList attachments={message.attachments} />
            ) : null}
          </>
        ) : isFailedAssistant && parsedFailure ? (
          <div className="space-y-3">
            <div className="rounded border border-red-400/20 bg-red-500/[0.04] px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-text-secondary">结果</div>
              <div className="mt-1 text-[12px] leading-5 text-text-primary">{parsedFailure.result}</div>
            </div>
            <div className="rounded border border-border-ide bg-bg-canvas px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-text-secondary">失败原因</div>
              <div className="mt-1 text-[12px] leading-5 text-text-primary">
                {parsedFailure.failureReason
                  ? `失败原因：${parsedFailure.failureReason}`
                  : '失败原因暂未记录。'}
              </div>
            </div>
            <div className="rounded border border-border-ide bg-bg-canvas px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-text-secondary">建议动作</div>
              <div className="mt-1 text-[12px] leading-5 text-text-primary">
                {parsedFailure.recommendedAction}
              </div>
            </div>
            <div className="rounded border border-border-ide bg-bg-canvas px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-text-secondary">相关 Trace</div>
              <div className="mt-1 text-[12px] leading-5 text-text-primary">
                打开当前 Agent Trace 会话，查看问题 turn 的 prompt、messages 和原始返回。
              </div>
              <div className="mt-3 flex justify-end gap-2">
                {onOpenTraceAnalysis ? (
                  <button
                    type="button"
                    className="rounded border border-border-ide px-2 py-1 text-[11px] text-text-secondary transition-colors hover:bg-bg-panel hover:text-text-primary"
                    onClick={onOpenTraceAnalysis}
                  >
                    查看诊断
                  </button>
                ) : null}
                {onRetryFailedTurn ? (
                  <button
                    type="button"
                    className="rounded px-2 py-1 text-[11px] transition-opacity hover:opacity-90"
                    style={{
                      background: 'var(--color-danger)',
                      color: 'var(--color-text-inverse)',
                    }}
                    onClick={onRetryFailedTurn}
                  >
                    {getRetryLabel()}
                  </button>
                ) : null}
              </div>
            </div>
            {parsedFailure.debugLogName ? (
              <div className="text-[11px] text-text-secondary">
                调试日志：<span className="font-medium text-text-primary">{parsedFailure.debugLogName}</span>
              </div>
            ) : null}
          </div>
        ) : (
          <AssistantMarkdown content={message.content} />
        )}
      </div>
    </div>
  );
}

function MessageAttachmentList({
  attachments,
}: {
  attachments: NonNullable<AgentUserTextMessage['attachments']>;
}) {
  return (
    <div className="mt-2 flex flex-wrap gap-3">
      {attachments.map((attachment) => (
        <MessageAttachmentCard key={attachment.attachmentId} attachment={attachment} />
      ))}
    </div>
  );
}

function MessageAttachmentCard({
  attachment,
}: {
  attachment: NonNullable<AgentUserTextMessage['attachments']>[number];
}) {
  const [downloadUrl, setDownloadUrl] = useState<string | undefined>();
  const [available, setAvailable] = useState(true);

  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;

    void getStoredAttachment(attachment.attachmentId)
      .then((storedAttachment) => {
        if (!active || !storedAttachment) {
          if (active) {
            setAvailable(false);
          }
          return;
        }
        objectUrl = URL.createObjectURL(storedAttachment.blob);
        setDownloadUrl(objectUrl);
        setAvailable(true);
      })
      .catch(() => {
        if (active) {
          setAvailable(false);
        }
      });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [attachment.attachmentId]);

  if (!available) {
    return (
      <div className="rounded border border-border-ide bg-bg-canvas px-3 py-2 text-text-secondary flex items-center gap-2" style={{ fontSize: '11px' }}>
        <TriangleAlert size={12} className="text-amber-400" />
        <span>附件不可用：{attachment.name}</span>
      </div>
    );
  }

  if (attachment.previewable && downloadUrl) {
    return (
      <a
        href={downloadUrl}
        target="_blank"
        rel="noreferrer"
        className="w-[148px] rounded border border-border-ide bg-bg-canvas p-2 flex flex-col gap-2 hover:border-primary transition-colors"
      >
        <img src={downloadUrl} alt={attachment.name} className="h-24 w-full rounded object-cover bg-black/10" />
        <div className="flex items-center gap-1.5 text-text-primary" style={{ fontSize: '11px' }}>
          <FileImage size={12} />
          <span className="truncate" title={attachment.name}>{attachment.name}</span>
        </div>
      </a>
    );
  }

  if (!downloadUrl) {
    return (
      <div className="rounded border border-border-ide bg-bg-canvas px-3 py-2 flex items-center gap-2 text-text-secondary" style={{ fontSize: '11px' }}>
        <FileText size={12} />
        <span className="truncate max-w-[220px]" title={attachment.name}>{attachment.name}</span>
      </div>
    );
  }

  return (
    <a
      href={downloadUrl}
      download={attachment.name}
      className="rounded border border-border-ide bg-bg-canvas px-3 py-2 flex items-center gap-2 text-text-primary hover:border-primary transition-colors"
      style={{ fontSize: '11px' }}
    >
      <FileText size={12} />
      <span className="truncate max-w-[220px]" title={attachment.name}>{attachment.name}</span>
    </a>
  );
}

function StatusLogCard({ message }: { message: AgentStatusLogMessage }) {
  const textClassName =
    message.level === 'error'
      ? 'text-red-400'
      : message.level === 'success'
        ? 'text-text-primary'
        : 'text-text-secondary';

  return (
    <div className="ml-2 border-l border-border-ide/80 pl-3">
      <div className="rounded-lg border border-border-ide bg-bg-canvas px-3 py-2">
        <div className="mb-1 flex items-center justify-between gap-3 text-[10px] uppercase tracking-wider text-text-secondary">
          <span>{describeStatusLevel(message.level)}</span>
          <span>{formatTimestamp(message.timestamp)}</span>
        </div>
        <div className={`text-[12px] leading-5 whitespace-pre-wrap ${textClassName}`}>{message.content}</div>
      </div>
    </div>
  );
}

function createActorKey(message: ActorScopedMessage): string {
  return `${message.agentRole}:${message.taskId ?? 'session'}`;
}

function stripActorSuffix(title: string): string {
  return title.replace(/\s*·\s*(思考过程|执行过程)\s*$/u, '');
}

function describeActorState(messages: ActorScopedMessage[]): {
  label: string;
  icon: ReactElement;
  waiting: boolean;
  running: boolean;
} {
  const latestActivity = [...messages]
    .reverse()
    .find((message): message is AgentTurnActivityMessage => message.kind === 'turn_activity');
  const latestThought = [...messages]
    .reverse()
    .find((message): message is AgentThoughtTraceMessage => message.kind === 'thought_trace');

  if (latestActivity?.status === 'waiting') {
    return {
      label: '等待确认',
      icon: <PauseCircle size={14} className="text-amber-400" />,
      waiting: true,
      running: false,
    };
  }
  if (latestActivity?.status === 'running' || latestThought?.phase === 'streaming') {
    return {
      label: '执行中',
      icon: <LoaderCircle size={14} className="animate-spin text-cyan-400" />,
      waiting: false,
      running: true,
    };
  }
  if (latestActivity?.status === 'failed') {
    return {
      label: '失败',
      icon: <CircleAlert size={14} className="text-red-400" />,
      waiting: false,
      running: false,
    };
  }
  if (latestActivity?.status === 'cancelled') {
    return {
      label: '已取消',
      icon: <CircleAlert size={14} className="text-slate-400" />,
      waiting: false,
      running: false,
    };
  }
  return {
    label: '已完成',
    icon: <CheckCircle2 size={14} className="text-emerald-400" />,
    waiting: false,
    running: false,
  };
}

function describeActorSummary(messages: ActorScopedMessage[]): string {
  const latestActivity = [...messages]
    .reverse()
    .find((message): message is AgentTurnActivityMessage => message.kind === 'turn_activity');
  if (latestActivity) {
    return latestActivity.summary;
  }
  const latestThought = [...messages]
    .reverse()
    .find((message): message is AgentThoughtTraceMessage => message.kind === 'thought_trace');
  if (!latestThought) {
    return '处理中';
  }
  return latestThought.phase === 'streaming' ? '思考中...' : '查看下面的系统说明';
}

function ThoughtDetails({
  message,
  onToggleThought,
}: {
  message: AgentThoughtTraceMessage;
  onToggleThought: ((messageId: string) => void) | undefined;
}) {
  return (
    <div className="pt-1">
      <button
        type="button"
        className="flex w-full items-start gap-2 px-1 py-1.5 text-left"
        onClick={() => onToggleThought?.(message.id)}
        aria-label={message.collapsed ? '展开思考' : '收起思考'}
      >
        {message.collapsed ? (
          <ChevronRight size={13} className="mt-0.5 shrink-0 text-text-secondary" />
        ) : (
          <ChevronDown size={13} className="mt-0.5 shrink-0 text-text-secondary" />
        )}
        <Brain size={12} className="mt-0.5 shrink-0 text-cyan-400" />
        <div className="min-w-0 flex-1">
          <div className="text-[10px] tracking-wide text-text-secondary">{message.title}</div>
          <div className="text-[12px] leading-5 text-text-primary">{message.summary}</div>
        </div>
        {message.phase === 'streaming' ? (
          <LoaderCircle size={12} className="mt-0.5 animate-spin text-cyan-400" />
        ) : null}
      </button>
      {!message.collapsed ? (
        <div className="ml-5 rounded-md border border-cyan-500/15 bg-cyan-500/[0.03] px-2.5 py-2 text-[12px] leading-5 whitespace-pre-wrap text-text-secondary">
          {message.content}
        </div>
      ) : null}
    </div>
  );
}

function ActivityDetails({
  message,
  onToggleActivity,
}: {
  message: AgentTurnActivityMessage;
  onToggleActivity: ((messageId: string) => void) | undefined;
}) {
  const renderableEntries = (() => {
    const hasCompletedTool = message.entries.some(
      (entry) => entry.kind === 'tool' && entry.status === 'completed',
    );
    return message.entries.filter((entry) => {
      if (
        message.status === 'completed'
        && hasCompletedTool
        && entry.kind === 'status'
        && /开始执行/u.test(entry.label)
      ) {
        return false;
      }
      return true;
    });
  })();
  const hasRunningEntry = message.entries.some((entry) => entry.status === 'running');
  const shouldShowPendingEntry = (message.status === 'running' || message.status === 'waiting') && !hasRunningEntry;
  const pendingLabel = message.status === 'waiting' ? '等待确认' : '正在准备下一步';
  const pendingDetail = message.status === 'waiting' ? '等待你确认后继续执行后续步骤。' : '正在生成并执行下一步操作，请稍候。';

  return (
    <div className="pt-1">
      <button
        type="button"
        className="flex w-full items-start gap-2 px-1 py-1.5 text-left"
        onClick={() => onToggleActivity?.(message.id)}
        aria-label={message.collapsed ? '展开执行细节' : '收起执行细节'}
      >
        {message.collapsed ? (
          <ChevronRight size={13} className="mt-0.5 shrink-0 text-text-secondary" />
        ) : (
          <ChevronDown size={13} className="mt-0.5 shrink-0 text-text-secondary" />
        )}
        <CheckCircle2 size={12} className="mt-0.5 shrink-0 text-emerald-400" />
        <div className="min-w-0 flex-1">
          <div className="text-[10px] tracking-wide text-text-secondary">执行步骤</div>
        </div>
      </button>
      {!message.collapsed ? (
        <div className="ml-5 flex flex-col gap-1.5">
          {renderableEntries.map((entry) => (
            <div
              key={entry.id}
              className={`rounded-md border px-2.5 py-1.5 ${
                entry.status === 'failed'
                  ? 'border-red-400/30 bg-red-500/5'
                  : entry.status === 'running'
                    ? 'border-cyan-400/20 bg-cyan-500/5'
                    : 'border-border-ide bg-bg-panel'
              }`}
            >
              <div className="text-[11px] leading-4 text-text-primary">{entry.label}</div>
              <div className="mt-0.5 text-[11px] leading-4 text-text-secondary">{entry.detail}</div>
            </div>
          ))}
          {shouldShowPendingEntry ? (
            <div className="rounded-md border border-cyan-400/20 bg-cyan-500/5 px-2.5 py-1.5">
              <div className="flex items-center gap-2 text-[11px] leading-4 text-text-primary">
                <LoaderCircle size={12} className="animate-spin text-cyan-400" />
                <span>{pendingLabel}</span>
              </div>
              <div className="mt-0.5 text-[11px] leading-4 text-text-secondary">{pendingDetail}</div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ActorTimelineNode({
  messages,
  onToggleThought,
  onToggleActivity,
}: {
  messages: ActorScopedMessage[];
  onToggleThought: ((messageId: string) => void) | undefined;
  onToggleActivity: ((messageId: string) => void) | undefined;
}) {
  const latestTimestamp = messages[messages.length - 1]?.timestamp ?? Date.now();
  const firstTitle = messages[0]?.title ?? '执行节点';
  const actorTitle = stripActorSuffix(firstTitle);
  const { label, icon, waiting, running } = describeActorState(messages);
  const summary = describeActorSummary(messages);
  const latestActivity = [...messages]
    .reverse()
    .find((message): message is AgentTurnActivityMessage => message.kind === 'turn_activity');
  const activeStartTimestamp = latestActivity?.timestamp ?? latestTimestamp;

  return (
    <section className="ml-2 border-l border-border-ide/80 pl-3">
      <div className="rounded-lg border border-border-ide bg-bg-canvas px-3 py-2.5">
        <div className="flex items-start gap-2">
          {icon}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[10px] tracking-wide text-text-secondary">
              <span>{actorTitle}</span>
              <span>{label}</span>
              {waiting ? <PendingIndicator /> : null}
            </div>
            <div className="mt-0.5 text-[12px] leading-5 text-text-primary">{summary}</div>
            {(waiting || running) ? (
              <ElapsedSecondsLabel
                startTimestamp={activeStartTimestamp}
                mode={waiting ? 'waiting' : 'running'}
              />
            ) : null}
          </div>
          <span className="shrink-0 text-[10px] tracking-wide text-text-secondary">
            {formatTimestamp(latestTimestamp)}
          </span>
        </div>

        <div className="mt-2.5 flex flex-col gap-2">
          {messages.map((message) => (
            message.kind === 'turn_activity' ? (
              <ActivityDetails
                key={message.id}
                message={message}
                onToggleActivity={onToggleActivity}
              />
            ) : (
              <ThoughtDetails
                key={message.id}
                message={message}
                onToggleThought={onToggleThought}
              />
            )
          ))}
        </div>
      </div>
    </section>
  );
}

function ConfirmationTimelineNode({
  message,
  onOpenFile,
  onConfirmRequest,
  onCancelRequest,
  onSelectRequest,
}: {
  message: AgentConfirmationRequestMessage;
  onOpenFile: ((file: AgentSummaryFileChange) => void) | undefined;
  onConfirmRequest: ((messageId: string) => void) | undefined;
  onCancelRequest: ((messageId: string) => void) | undefined;
  onSelectRequest: ((messageId: string, fileId: string) => void) | undefined;
}) {
  const isDatabaseSelection = message.requestType === 'database_selection';
  const isDangerous = isDangerousConfirmation(message);
  const groupedTargets = getGroupedPlanTargets(message.targets);
  const pageCount = message.targets.filter((target) => target.docType === 'page').length;
  const apiCount = message.targets.filter((target) => target.docType === 'api').length;
  const modelCount = message.targets.filter((target) => target.docType === 'model').length;
  const unknownCount = message.targets.filter((target) => target.docType === 'unknown').length;
  const selectionMissing = isDatabaseSelection && !message.selectedTargetFileId;

  return (
    <section className="ml-2 border-l border-border-ide/80 pl-3">
      <div className="rounded-lg border border-amber-500/20 bg-bg-panel px-3 py-2.5">
        <div className="flex items-start justify-between gap-3 text-[10px] tracking-wide text-text-secondary">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-medium text-text-primary">{message.title}</span>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] ${
                  message.state === 'pending'
                    ? 'border-amber-500/30 bg-amber-500/[0.08] text-text-primary'
                    : message.state === 'confirmed'
                      ? 'border-emerald-400/25 bg-emerald-500/[0.08] text-text-primary'
                      : 'border-border-ide bg-bg-canvas text-text-secondary'
                }`}
              >
                {message.state === 'pending' ? '待确认' : message.state === 'confirmed' ? '已确认' : '已取消'}
              </span>
              {message.state === 'pending' ? <PendingIndicator /> : null}
            </div>
            <div className="mt-1 text-[12px] leading-5 text-text-primary">{message.description}</div>
          </div>
          <span className="shrink-0 pt-0.5 text-[10px] tracking-wide text-text-secondary">
            {formatTimestamp(message.timestamp)}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {isDatabaseSelection ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/[0.08] px-2 py-0.5 text-[10px] text-text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>数据库 {message.targets.length}</span>
            </span>
          ) : null}
          {pageCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/25 bg-sky-500/[0.08] px-2 py-0.5 text-[10px] text-text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
              <span>页面 {pageCount}</span>
            </span>
          ) : null}
          {apiCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/25 bg-violet-500/[0.08] px-2 py-0.5 text-[10px] text-text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
              <span>接口 {apiCount}</span>
            </span>
          ) : null}
          {modelCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/[0.08] px-2 py-0.5 text-[10px] text-text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>模型 {modelCount}</span>
            </span>
          ) : null}
          {unknownCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border-ide bg-bg-canvas px-2 py-0.5 text-[10px] text-text-secondary">
              <span className="h-1.5 w-1.5 rounded-full bg-text-secondary" />
              <span>其他 {unknownCount}</span>
            </span>
          ) : null}
        </div>

        <div className="mt-2.5 flex flex-col gap-1.5">
          {groupedTargets.map(({ docType, items }) => (
            <div key={docType} className="overflow-hidden rounded-md border border-border-ide bg-bg-canvas">
              <div className="flex items-center justify-between border-b border-border-ide/70 px-2.5 py-1.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex rounded-full border px-1.5 py-0.5 text-[10px] tracking-wide ${describePlanDocTypeBadgeClass(docType)}`}
                  >
                    {describePlanDocType(docType)}
                  </span>
                  <span className="text-[11px] text-text-secondary">{items.length} 项</span>
                </div>
              </div>
              <div className="divide-y divide-border-ide/60">
                {items.map((target) => {
                  const isSelected =
                    isDatabaseSelection &&
                    Boolean(target.fileId) &&
                    target.fileId === message.selectedTargetFileId;
                  const canOpenTarget =
                    !isDatabaseSelection &&
                    Boolean(onOpenFile && target.fileId) &&
                    (target.change === 'modified' || target.change === 'deleted');

                  const content = (
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex rounded-full border px-1.5 py-0.5 text-[10px] tracking-wide ${describePlanChangeBadgeClass(target.change)}`}
                          >
                            {describePlanChange(target.change)}
                          </span>
                          <div className="min-w-0 truncate font-mono text-[12px] leading-4.5 text-text-primary">
                            {target.name}
                          </div>
                        </div>
                        {target.purpose ? (
                          <div className="mt-1 text-[11px] leading-4.5 text-text-secondary">
                            {target.purpose}
                          </div>
                        ) : null}
                        {isDatabaseSelection && isSelected ? (
                          <div className="mt-1 text-[11px] leading-4.5 text-emerald-400">已选中此数据库</div>
                        ) : null}
                      </div>
                    </div>
                  );

                  const selectionWrapperClass = isSelected
                    ? 'border border-emerald-400/35 bg-emerald-500/[0.08]'
                    : 'hover:bg-bg-panel';

                  return (
                    <div key={`${target.change}-${target.name}`} className="px-2.5 py-1.5">
                      {isDatabaseSelection && target.fileId ? (
                        <button
                          type="button"
                          className={`block w-full cursor-pointer rounded-md px-1.5 py-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/40 ${selectionWrapperClass}`}
                          onClick={() => onSelectRequest?.(message.id, target.fileId!)}
                        >
                          {content}
                        </button>
                      ) : canOpenTarget ? (
                        <button
                          type="button"
                          className="block w-full cursor-pointer rounded-md px-1.5 py-1 text-left transition-colors hover:bg-bg-panel focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/40"
                          onClick={() =>
                            onOpenFile?.({
                              fileId: target.fileId!,
                              name: target.name,
                              docType: target.docType,
                              change: target.change,
                            })
                          }
                        >
                          {content}
                        </button>
                      ) : (
                        <div className="cursor-pointer rounded-md px-1.5 py-1 transition-colors hover:bg-bg-panel">
                          {content}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {message.note ? (
          <div className="mt-3 rounded-lg border border-border-ide/70 bg-bg-canvas/70 px-3 py-2 text-[11px] leading-5 text-text-secondary">
            {message.note}
          </div>
        ) : null}
        {message.state === 'pending' ? (
          <ElapsedSecondsLabel startTimestamp={message.timestamp} mode="waiting" />
        ) : null}
        {message.resultMessage ? (
          <div className="mt-2 rounded-lg border border-border-ide/70 bg-bg-canvas/70 px-3 py-2 text-[11px] leading-5 text-text-secondary">
            {message.resultMessage}
          </div>
        ) : null}
        {message.state === 'pending' ? (
          <div className="mt-2.5 flex items-center justify-end gap-2">
            <button
              type="button"
              className="rounded-md border border-border-ide px-2.5 py-1 text-[12px] text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
              onClick={() => onCancelRequest?.(message.id)}
            >
              {message.cancelLabel}
            </button>
            <button
              type="button"
              className="rounded-md px-2.5 py-1 text-[12px] font-medium transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              style={{
                background: isDangerous ? 'var(--color-danger)' : 'var(--color-primary)',
                color: 'var(--color-text-inverse)',
              }}
              disabled={selectionMissing}
              onClick={() => onConfirmRequest?.(message.id)}
            >
              {message.confirmLabel}
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function AgentMessageList({
  messages,
  onOpenFile,
  onOpenTraceAnalysis,
  onToggleThought,
  onToggleActivity,
  onConfirmRequest,
  onCancelRequest,
  onSelectRequest,
  onRetryFailedTurn,
}: AgentMessageListProps) {
  const blocks: MessageBlock[] = [];

  for (const message of messages) {
    if (message.kind === 'thought_trace' || message.kind === 'turn_activity') {
      const actorKey = createActorKey(message);
      const previous = blocks[blocks.length - 1];
      if (previous?.kind === 'actor' && previous.actorKey === actorKey) {
        previous.messages.push(message);
      } else {
        blocks.push({ kind: 'actor', actorKey, messages: [message] });
      }
      continue;
    }

    if (message.kind === 'confirmation_request') {
      blocks.push({ kind: 'confirmation', message });
      continue;
    }

    if (message.kind === 'status_log') {
      blocks.push({ kind: 'status', message });
      continue;
    }

    blocks.push({ kind: 'single', message });
  }

  return (
    <div className="flex flex-col gap-3">
      {blocks.map((block, index) => {
        switch (block.kind) {
          case 'actor':
            return (
              <ActorTimelineNode
                key={`actor-${index}`}
                messages={block.messages}
                onToggleThought={onToggleThought}
                onToggleActivity={onToggleActivity}
              />
            );
          case 'confirmation':
            return (
              <ConfirmationTimelineNode
                key={block.message.id}
                message={block.message}
                onOpenFile={onOpenFile}
                onConfirmRequest={onConfirmRequest}
                onCancelRequest={onCancelRequest}
                onSelectRequest={onSelectRequest}
              />
            );
          case 'status':
            return <StatusLogCard key={block.message.id} message={block.message} />;
          case 'single': {
            const { message } = block;
            switch (message.kind) {
              case 'user_text':
              case 'assistant_text':
                return (
                  <ConversationMessageCard
                    key={message.id}
                    message={message}
                    {...(onOpenTraceAnalysis ? { onOpenTraceAnalysis } : {})}
                    {...(onRetryFailedTurn ? { onRetryFailedTurn } : {})}
                  />
                );
              case 'turn_summary':
                return (
                  <div key={message.id} className="max-w-[92%]">
                    <AgentTurnSummaryCard
                      summary={message.summary}
                      {...(onOpenFile ? { onOpenFile } : {})}
                    />
                  </div>
                );
              case 'status_log':
              case 'thought_trace':
              case 'turn_activity':
              case 'confirmation_request':
                return null;
              default:
                return null;
            }
          }
          default:
            return null;
        }
      })}
    </div>
  );
}
