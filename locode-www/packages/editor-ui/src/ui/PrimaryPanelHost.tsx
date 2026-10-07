import React from 'react';
import type { PrimaryPanelContribution, SidebarTabRenderContext } from '@shenbi/editor-plugin-api';

export function PrimaryPanelHost({
  panels,
  activePanelId,
  context,
}: {
  panels: PrimaryPanelContribution[];
  activePanelId: string | undefined;
  context: SidebarTabRenderContext;
}) {
  const [activatedPanels, setActivatedPanels] = React.useState<Set<PrimaryPanelContribution>>(
    () => new Set(),
  );

  React.useEffect(() => {
    setActivatedPanels((previous) => {
      const next = new Set(
        [...previous].filter((panel) => panel.keepAlive && panels.includes(panel)),
      );
      const activePanel = panels.find((panel) => panel.id === activePanelId);
      if (activePanel?.keepAlive) next.add(activePanel);
      if (next.size === previous.size && [...next].every((panel) => previous.has(panel))) {
        return previous;
      }
      return next;
    });
  }, [activePanelId, panels]);

  return panels
    .filter(
      (panel) => panel.id === activePanelId || (panel.keepAlive && activatedPanels.has(panel)),
    )
    .map((panel) => {
      const active = panel.id === activePanelId;
      return (
        <div
          key={panel.id}
          hidden={!active}
          style={active ? undefined : { display: 'none' }}
          className="h-full min-h-0"
        >
          {panel.render(context)}
        </div>
      );
    });
}
