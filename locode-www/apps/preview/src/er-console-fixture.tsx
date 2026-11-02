import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { Console } from '@shenbi/editor-ui';
import { createDatabaseErPlugin } from '../../../packages/editor-plugins/database-er/src/plugin';
import { DatabaseEditSessions } from '../../../packages/editor-plugins/database-er/src/edit-sessions';

/** Isolated data hosts still use the production console and ER presentation slot. */
export function ErConsoleFixture({ context }: { context: CanvasRendererRenderContext }) {
  const [plugin] = useState(() =>
    createDatabaseErPlugin(
      new DatabaseEditSessions(
        () => new Set([context.file.id ?? '']),
        () => {},
      ),
    ),
  );
  const [, refreshContributions] = useReducer((revision: number) => revision + 1, 0);
  useEffect(() => {
    const unsubscribes = (plugin.contributes?.bottomPanelTabs ?? []).map((tab) =>
      tab.subscribe?.(refreshContributions),
    );
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe?.());
  }, [plugin]);
  const [selectedTab, setSelectedTab] = useState('problems');
  const [visible, setVisible] = useState(true);
  const selectTab = (id: string) => {
    if (id !== selectedTab)
      plugin.contributes?.bottomPanelTabs
        ?.find((tab) => tab.id === selectedTab)
        ?.onDeactivate?.({ file: context.file });
    setSelectedTab(id);
  };
  const requestBottomPanelTab = useCallback((id: string) => {
    setSelectedTab(id);
    setVisible(true);
  }, []);
  const hostedContext = useMemo(
    () => ({
      ...context,
      canvasHost: {
        ...context.canvasHost,
        interaction: { ...context.canvasHost.interaction, requestBottomPanelTab },
      },
    }),
    [context, requestBottomPanelTab],
  );
  const tabs = useMemo(
    () => [
      ...(plugin.contributes?.bottomPanelTabs ?? []),
      { id: 'file-version', label: '版本管理', render: () => <div>隔离验收版本信息</div> },
    ],
    [plugin],
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {plugin.contributes?.canvasRenderers?.[0]?.render(hostedContext)}
      </div>
      {visible && (
        <div style={{ flex: '0 0 60%', minHeight: 0 }} data-testid="er-fixture-console">
          <Console
            tabs={tabs}
            activeFile={{
              fileId: context.file.id ?? '',
              docType: 'tableDesign',
              ...(context.file.name !== undefined ? { fileName: context.file.name } : {}),
            }}
            panelContext={{ file: context.file }}
            selectedTab={selectedTab}
            onSelectTab={selectTab}
            onClose={() => {
              plugin.contributes?.bottomPanelTabs
                ?.find((tab) => tab.id === selectedTab)
                ?.onDeactivate?.({ file: context.file });
              setVisible(false);
            }}
          />
        </div>
      )}
    </div>
  );
}
