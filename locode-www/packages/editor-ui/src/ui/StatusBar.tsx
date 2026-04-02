import React from 'react';
import { useTranslation } from '@shenbi/i18n';
import { useDiagnosticStore } from '../store/diagnosticStore';

export function StatusBar() {
  const { t } = useTranslation('editorUi');
  const files = useDiagnosticStore((state) => state.files);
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

  return (
    <div className="h-[22px] bg-bg-status-bar border-t border-border-ide flex items-center justify-between px-3 text-[12px] text-white shrink-0">
      <div className="flex items-center gap-4">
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
