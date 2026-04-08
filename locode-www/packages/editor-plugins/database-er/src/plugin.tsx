import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { Database } from 'lucide-react';
import { DatabaseSidebarPanel } from './panels/DatabaseSidebarPanel';
import { ERCanvasRenderer } from './components/ErCanvas';

export const databaseErPlugin = defineEditorPlugin({
  id: 'database-er',
  name: 'Database ER Diagram',
  contributes: {
    activityBarItems: [
      {
        id: 'database.sidebar',
        order: 150,
        label: 'Database',
        icon: Database,
        target: { type: 'panel', panelId: 'database.sidebar' },
      },
    ],
    primaryPanels: [
      {
        id: 'database.sidebar',
        label: 'Database Resource',
        render: (context) => <DatabaseSidebarPanel context={context} />,
      },
    ],
    canvasRenderers: [
      {
        id: 'database-er-canvas',
        fileTypes: ['database-er', 'database'], /* Handles files with .database extension if they existed */
        render: (context) => <ERCanvasRenderer context={context} />,
      },
    ],
  },
});
