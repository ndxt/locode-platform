import React, { useCallback, useMemo, useState } from 'react';
import { ERCanvasRenderer as Canvas } from '../components/ErCanvas';
import { DatabaseDesignPanel, DatabaseDesignPanels, DATABASE_DESIGN_TAB_ID } from '../design-panel';

/** Exercise the same detached console slot and tab requests as the editor host. */
export function ERCanvasRenderer({
  context,
  ...props
}: Omit<React.ComponentProps<typeof Canvas>, 'designPanels'>) {
  const [panels] = useState(() => new DatabaseDesignPanels());
  const [selectedTab, setSelectedTab] = useState('problems');
  const requestBottomPanelTab = useCallback(
    (id: string) => {
      setSelectedTab(id);
      context.canvasHost.interaction.requestBottomPanelTab?.(id);
    },
    [context.canvasHost.interaction.requestBottomPanelTab],
  );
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
  return (
    <>
      <Canvas {...props} context={hostedContext} designPanels={panels} />
      <div data-testid="host-bottom-panel">
        <div role="tablist" aria-label="控制台">
          {[
            ['problems', '问题'],
            [DATABASE_DESIGN_TAB_ID, '设计'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selectedTab === id}
              onClick={() => {
                if (selectedTab === DATABASE_DESIGN_TAB_ID && id !== DATABASE_DESIGN_TAB_ID)
                  panels.commitActiveInput(context.file.id ?? '');
                setSelectedTab(id!);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {selectedTab === DATABASE_DESIGN_TAB_ID ? (
          <DatabaseDesignPanel panels={panels} fileId={context.file.id ?? ''} />
        ) : (
          <div>当前文件没有问题。</div>
        )}
      </div>
    </>
  );
}
