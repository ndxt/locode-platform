import React from 'react';
import { useTranslation } from '@shenbi/i18n';
import { useBackgroundTaskStore } from '../store/backgroundTaskStore';
import { useDiagnosticStore } from '../store/diagnosticStore';

function formatBackgroundTaskMessage(task: {
  kind: string;
  status: string;
  current: number;
  total: number;
  message?: string;
}) {
  if (task.message) {
    return task.message;
  }
  if (task.kind === 'database-diff') {
    if (task.status === 'running') {
      return `数据库 Diff ${task.current}/${task.total}`;
    }
    if (task.status === 'success') {
      return `数据库 Diff 完成 ${task.current}/${task.total}`;
    }
    return `数据库 Diff 失败 ${task.current}/${task.total}`;
  }
  return '';
}

export function StatusBar() {
  const { t } = useTranslation('editorUi');
  const files = useDiagnosticStore((state) => state.files);
  const tasks = useBackgroundTaskStore((state) => state.tasks);
  const summary = React.useMemo(() => {
    const visited = new Set<string>();
    const result = {
      errors: 0,
      warnings: 0,
      infos: 0,
    };

    for (const fileState of Object.values(files)) {
      for (const providerState of Object.values(fileState.providers)) {
        for (const diagnostic of providerState.diagnostics) {
          if (visited.has(diagnostic.id)) {
            continue;
          }
          visited.add(diagnostic.id);
          if (diagnostic.level === 'error') {
            result.errors += 1;
          } else if (diagnostic.level === 'warning') {
            result.warnings += 1;
          } else {
            result.infos += 1;
          }
        }
      }
    }

    return result;
  }, [files]);
  const activeBackgroundTask = React.useMemo(() => {
    const items = Object.values(tasks).filter((task) => task.kind === 'database-diff');
    if (items.length === 0) {
      return undefined;
    }
    const runningTask = [...items]
      .filter((task) => task.status === 'running')
      .sort((left, right) => right.updatedAt - left.updatedAt)[0];
    if (runningTask) {
      return runningTask;
    }
    return [...items].sort((left, right) => right.updatedAt - left.updatedAt)[0];
  }, [tasks]);

  return (
    <div className="h-[22px] bg-bg-status-bar border-t border-border-ide flex items-center justify-between px-3 text-[12px] text-white shrink-0">
      <div className="flex items-center gap-4">
        {activeBackgroundTask ? (
          <span>{formatBackgroundTaskMessage(activeBackgroundTask)}</span>
        ) : null}
        <span>{t('statusBar.ready')}</span>
        <span>{t('statusBar.errors')}: {summary.errors}</span>
        <span>{t('statusBar.warnings')}: {summary.warnings}</span>
      </div>
      <div className="flex items-center gap-4">
        <span>Schema: v1.0</span>
        <span>UTF-8</span>
        <span>TypeScript React</span>
      </div>
    </div>
  );
}
