import { erText } from './i18n';
import type { DatabaseEditSessions } from './edit-sessions';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { DatabaseGroupPanel } from './panels/DatabaseGroupPanel';
import { ERCanvasRenderer } from './components/ErCanvas';
import {
  OPEN_RESOURCE_EDITOR_COMMAND_ID,
  requestDatabaseResourceEditor,
} from './components/DatabaseResourceEditorHost';

export const createDatabaseErPlugin = (editSessions?: DatabaseEditSessions) =>
  defineEditorPlugin({
    id: 'database-er',
    get name() {
      return erText('ui.databaseERDiagram');
    },
    contributes: {
      fileContextPanels: [
        {
          id: 'database.groups',
          get label() {
            return erText('ui.groups');
          },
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
          get title() {
            return erText('ui.openDatabaseResourceEditor');
          },
          get category() {
            return erText('ui.database');
          },
          get description() {
            return erText('ui.createOrEditDatabaseResourceConnectionsInAGlobalDialogResolvesWhen');
          },
          execute: (context, payload) => requestDatabaseResourceEditor(context, payload),
        },
      ],
    },
  });

export const databaseErPlugin = createDatabaseErPlugin();
