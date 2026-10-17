import { erText } from './i18n';
import type { DatabaseEditSessions } from './edit-sessions';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { DatabaseGroupPanel } from './panels/DatabaseGroupPanel';
import { ERCanvasRenderer } from './components/ErCanvas';
import { DatabaseDesignPanels, DatabaseDesignPanel, DATABASE_DESIGN_TAB_ID } from './design-panel';
import {
  OPEN_RESOURCE_EDITOR_COMMAND_ID,
  requestDatabaseResourceEditor,
} from './components/DatabaseResourceEditorHost';

export const createDatabaseErPlugin = (editSessions?: DatabaseEditSessions) => {
  const designPanels = new DatabaseDesignPanels();
  return defineEditorPlugin({
    id: 'database-er',
    get name() {
      return erText('ui.databaseERDiagram');
    },
    contributes: {
      bottomPanelTabs: [
        {
          id: DATABASE_DESIGN_TAB_ID,
          get label() {
            return erText('ui.design');
          },
          order: 10,
          fileTypes: ['db'],
          onDeactivate: ({ file }) => {
            if (file?.id) designPanels.commitActiveInput(file.id);
          },
          render: ({ file }) =>
            file?.id ? <DatabaseDesignPanel panels={designPanels} fileId={file.id} /> : null,
        },
      ],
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
          render: (context) => (
            <ERCanvasRenderer
              context={context}
              editSessions={editSessions}
              designPanels={designPanels}
            />
          ),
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
};

export const databaseErPlugin = createDatabaseErPlugin();
