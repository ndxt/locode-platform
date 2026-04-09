import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { DatabaseZap } from 'lucide-react';
import { DatabaseSidebarPanel } from './panels/DatabaseSidebarPanel';
import { ERCanvasRenderer } from './components/ErCanvas';

export const databaseErPlugin = defineEditorPlugin({
  id: 'database-er',
  name: 'Database ER Diagram',
  contributes: {
    activityBarItems: [
      {
        id: 'data',
        order: 30,
        label: '数据库',
        icon: DatabaseZap,
        target: { type: 'panel', panelId: 'data' },
      },
    ],
    primaryPanels: [
      {
        id: 'data',
        label: '数据库',
        render: (context) => <DatabaseSidebarPanel context={context} />,
      },
    ],
    canvasRenderers: [
      {
        id: 'database-er-canvas',
        fileTypes: ['db'],
        render: (context) => <ERCanvasRenderer context={context} />,
      },
    ],
  },
});
