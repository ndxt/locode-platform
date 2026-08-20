import { useEffect, useId, useSyncExternalStore } from 'react';
import { AlertTriangle, Bot, CheckCircle2, Clock3, Trash2, XCircle } from 'lucide-react';
import { MonacoDiffContent } from '@shenbi/monaco-tools';
import type {
  McpActivityController,
  McpActivityOperationRecord,
  McpActivityStoredTarget,
} from './controller';
import './styles.css';

function useActivitySnapshot(controller: McpActivityController) {
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
}

function statusIcon(record: McpActivityOperationRecord) {
  if (record.status === 'conflict') return <AlertTriangle aria-hidden="true" size={14} />;
  if (record.status === 'failed') return <XCircle aria-hidden="true" size={14} />;
  if (record.status === 'started') return <Clock3 aria-hidden="true" size={14} />;
  return <CheckCircle2 aria-hidden="true" size={14} />;
}

const STATUS_LABELS: Record<McpActivityOperationRecord['status'], string> = {
  started: '进行中',
  succeeded: '成功',
  failed: '失败',
  conflict: '存在冲突',
};

function targetLabel(target: McpActivityStoredTarget): string {
  if (target.target.label) return target.target.label;
  if (target.target.kind === 'file') return target.target.fileId;
  if (target.target.kind === 'database') return target.target.tableName ?? target.target.resourceId;
  if (target.target.kind === 'menu') return target.target.menuId ?? '菜单配置';
  return target.target.path ?? target.target.fileId ?? target.target.nodeId ?? '文件节点';
}

const OUTCOME_LABELS: Record<McpActivityStoredTarget['outcome'], string> = {
  pending: '待查看',
  opened: '已打开',
  background: '已后台打开',
  conflict: '本地冲突',
  'not-found': '未找到',
  failed: '失败',
};

export function McpActivityConflictDiffView({
  params,
}: {
  params?: Record<string, unknown> | undefined;
}) {
  const local = typeof params?.local === 'string' ? params.local : '';
  const remote = typeof params?.remote === 'string' ? params.remote : '';
  const language = typeof params?.language === 'string' ? params.language : 'json';
  const localLabel = typeof params?.localLabel === 'string' ? params.localLabel : '本地未保存';
  const remoteLabel = typeof params?.remoteLabel === 'string' ? params.remoteLabel : 'MCP 远端版本';
  return (
    <section className="mcp-activity-diff">
      <header>
        <span>{localLabel}</span>
        <span>{remoteLabel}</span>
      </header>
      <MonacoDiffContent original={local} modified={remote} language={language} />
    </section>
  );
}

export function McpActivityIcon({
  controller,
  size = 20,
}: {
  controller: McpActivityController;
  size?: number;
}) {
  const snapshot = useActivitySnapshot(controller);
  const unreadLabel =
    snapshot.unreadCount > 0 ? `MCP 活动有 ${snapshot.unreadCount} 条未读` : 'MCP 活动已读';
  return (
    <span className="mcp-activity-icon">
      <Bot aria-hidden="true" size={size} />
      {snapshot.unreadCount > 0 ? (
        <span aria-hidden="true" className="mcp-activity-icon__badge">
          {snapshot.unreadCount > 99 ? '99+' : snapshot.unreadCount}
        </span>
      ) : null}
      <span className="mcp-activity-visually-hidden" aria-live="polite">
        {unreadLabel}
      </span>
    </span>
  );
}

export function McpActivityPanel({ controller }: { controller: McpActivityController }) {
  const snapshot = useActivitySnapshot(controller);
  const titleId = useId();
  const followDescriptionId = useId();
  useEffect(() => {
    const markVisibleActivitiesRead = () => {
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return;
      if (controller.getSnapshot().unreadCount > 0) controller.markAllRead();
    };
    markVisibleActivitiesRead();
    window.addEventListener('focus', markVisibleActivitiesRead);
    document.addEventListener('visibilitychange', markVisibleActivitiesRead);
    return () => {
      window.removeEventListener('focus', markVisibleActivitiesRead);
      document.removeEventListener('visibilitychange', markVisibleActivitiesRead);
    };
  }, [controller, snapshot.unreadCount]);
  return (
    <section className="mcp-activity-panel" aria-labelledby={titleId}>
      <header className="mcp-activity-panel__header">
        <div>
          <h2 id={titleId}>MCP 活动</h2>
          <span>{snapshot.records.length} 条</span>
        </div>
        <div className="mcp-activity-panel__tools">
          <label>
            <input
              type="checkbox"
              role="switch"
              aria-describedby={followDescriptionId}
              checked={snapshot.followMode === 'smart'}
              onChange={(event) => controller.setFollowMode(event.target.checked ? 'smart' : 'off')}
            />
            智能跟随
          </label>
          <span id={followDescriptionId} className="mcp-activity-visually-hidden">
            自动切换到 MCP 最新完成的资源，输入、弹窗或拖拽操作时暂缓
          </span>
          <button
            type="button"
            aria-label="清空活动"
            title="清空活动"
            disabled={snapshot.records.length === 0}
            onClick={() => controller.clear()}
          >
            <Trash2 aria-hidden="true" size={14} />
          </button>
        </div>
      </header>
      <div
        className="mcp-activity-panel__list"
        role="log"
        aria-label="MCP 活动记录"
        aria-live="polite"
        aria-relevant="additions text"
      >
        {snapshot.records.length === 0 ? (
          <div className="mcp-activity-panel__empty">MCP 写入、发布和建表结果会显示在这里</div>
        ) : (
          snapshot.records.map((record) => (
            <article className={`mcp-activity-card is-${record.status}`} key={record.operationId}>
              <div className="mcp-activity-card__title">
                <span>{statusIcon(record)}</span>
                <strong>{record.toolName}</strong>
                <span className="mcp-activity-card__status">{STATUS_LABELS[record.status]}</span>
                <time dateTime={record.occurredAt}>
                  {new Date(record.occurredAt).toLocaleTimeString()}
                </time>
              </div>
              {record.failure ? (
                <div className="mcp-activity-card__failure">{record.failure}</div>
              ) : null}
              <div className="mcp-activity-card__targets">
                {record.targets.map((storedTarget) => (
                  <div className="mcp-activity-card__target" key={storedTarget.target.targetId}>
                    <button
                      type="button"
                      onClick={() =>
                        void controller.openTarget(record.operationId, storedTarget.target.targetId)
                      }
                    >
                      <span>{targetLabel(storedTarget)}</span>
                      <small>{OUTCOME_LABELS[storedTarget.outcome]}</small>
                    </button>
                    {storedTarget.outcome === 'conflict' ? (
                      <div className="mcp-activity-card__conflict-actions">
                        <button
                          type="button"
                          onClick={() => {
                            void controller
                              .compareConflict(record.operationId, storedTarget.target.targetId)
                              .then((comparison) =>
                                comparison.handled
                                  ? undefined
                                  : controller.executeCommand('workbench.openView', {
                                      viewId: 'mcp-activity.conflict-diff',
                                      instanceId: `${record.operationId}:${storedTarget.target.targetId}`,
                                      label: comparison.title,
                                      preview: false,
                                      params: comparison,
                                    }),
                              );
                          }}
                        >
                          比较
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void controller.resolveConflict(
                              record.operationId,
                              storedTarget.target.targetId,
                              'keep-local',
                            )
                          }
                        >
                          保留本地
                        </button>
                        <button
                          type="button"
                          className="is-danger"
                          onClick={() =>
                            void controller.resolveConflict(
                              record.operationId,
                              storedTarget.target.targetId,
                              'accept-remote',
                            )
                          }
                        >
                          接受远端
                        </button>
                      </div>
                    ) : null}
                    {storedTarget.target.kind === 'file' &&
                    storedTarget.target.action === 'swagger-saved' ? (
                      <button
                        type="button"
                        className="mcp-activity-card__secondary"
                        onClick={() => void controller.executeCommand('workspace.openSwaggerDocs')}
                      >
                        查看 Swagger
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
