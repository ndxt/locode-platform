import { useCallback, useMemo, useState } from 'react';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { Console } from '@shenbi/editor-ui';
import { ERCanvasRenderer } from '../../../packages/editor-plugins/database-er/src/components/ErCanvas';
import {
  DatabaseDesignPanel,
  DatabaseDesignPanels,
  DATABASE_DESIGN_TAB_ID,
} from '../../../packages/editor-plugins/database-er/src/design-panel';

/** Isolated data hosts still use the production console and ER presentation slot. */
export function ErConsoleFixture({ context }: { context: CanvasRendererRenderContext }) {
  const [panels] = useState(() => new DatabaseDesignPanels());
  const [selectedTab, setSelectedTab] = useState('problems');
  const [visible, setVisible] = useState(true);
  const selectTab = (id: string) => {
    if (selectedTab === DATABASE_DESIGN_TAB_ID && id !== DATABASE_DESIGN_TAB_ID)
      panels.commitActiveInput(context.file.id ?? '');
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
      {
        id: DATABASE_DESIGN_TAB_ID,
        label: '设计',
        render: () => <DatabaseDesignPanel panels={panels} fileId={context.file.id ?? ''} />,
      },
      { id: 'file-version', label: '版本管理', render: () => <div>隔离验收版本信息</div> },
    ],
    [context.file.id, panels],
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        <ERCanvasRenderer context={hostedContext} designPanels={panels} />
      </div>
      {visible && (
        <div style={{ flex: '0 0 60%', minHeight: 0 }} data-testid="er-fixture-console">
          <Console
            tabs={tabs}
            activeFile={{
              fileId: context.file.id ?? '',
              fileType: 'db',
              ...(context.file.name !== undefined ? { fileName: context.file.name } : {}),
            }}
            panelContext={{ file: context.file }}
            selectedTab={selectedTab}
            onSelectTab={selectTab}
            onClose={() => {
              panels.commitActiveInput(context.file.id ?? '');
              setVisible(false);
            }}
          />
        </div>
      )}
    </div>
  );
}
