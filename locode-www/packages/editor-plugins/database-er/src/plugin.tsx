import type { DatabaseEditSessions } from './edit-sessions';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { DatabaseZap } from 'lucide-react';
import { DatabaseSidebarPanel } from './panels/DatabaseSidebarPanel';
import { DatabaseGroupPanel } from './panels/DatabaseGroupPanel';
import { ERCanvasRenderer } from './components/ErCanvas';
import {
  DatabaseResourceEditorHost,
  OPEN_RESOURCE_EDITOR_COMMAND_ID,
  requestDatabaseResourceEditor,
} from './components/DatabaseResourceEditorHost';

export const createDatabaseErPlugin = (editSessions?: DatabaseEditSessions) =>
  defineEditorPlugin({
    id: 'database-er',
    name: 'Database ER Diagram',
    contributes: {
      activityBarItems: [
        {
          id: 'data',
          order: 50,
          hidden: true,
          label: '数据库',
          icon: DatabaseZap,
          target: { type: 'panel', panelId: 'data' },
        },
      ],
      primaryPanels: [
        {
          id: 'data',
          label: '数据库',
          // The plugin API has no global overlay contribution point, so the
          // command-driven resource editor modal host is mounted alongside the
          // always-present primary panel.
          render: (context) => (
            <>
              <DatabaseSidebarPanel context={context} />
              <DatabaseResourceEditorHost />
            </>
          ),
        },
      ],
      fileContextPanels: [
        {
          id: 'database.groups',
          label: '分组',
          fileTypes: ['db'],
          defaultActive: true,
          render: (context) => <DatabaseGroupPanel context={context} />,
        },
      ],
      canvasRenderers: [
        {
          id: 'database-er-canvas',
          fileTypes: ['db'],
          render: (context) => <ERCanvasRenderer context={context} editSessions={editSessions} />,
        },
      ],
      commands: [
        {
          id: OPEN_RESOURCE_EDITOR_COMMAND_ID,
          title: '打开数据库资源编辑器',
          category: '数据库',
          description:
            '以全局模态框创建或编辑数据库资源连接；resolve 于模态框关闭时（saved 表示是否保存）。',
          execute: (context, payload) => requestDatabaseResourceEditor(context, payload),
        },
      ],
    },
  });

export const databaseErPlugin = createDatabaseErPlugin();
