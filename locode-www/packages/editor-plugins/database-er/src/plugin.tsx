import { erText } from './i18n';
import type { DatabaseEditSessions } from './edit-sessions';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { DatabaseGroupPanel } from './panels/DatabaseGroupPanel';
import { ERCanvasRenderer } from './components/ErCanvas';
import { DatabaseDesignPanels, DatabaseDesignPanel, DATABASE_DESIGN_TAB_ID } from './design-panel';
import {
  DatabaseProblems,
  createDatabaseProblemsProvider,
  databaseProblemCount,
  isDatabaseProblemDiagnostic,
} from './database-problems';
import { DatabaseProblemsPanel } from './components/DatabaseProblemsPanel';
import {
  OPEN_RESOURCE_EDITOR_COMMAND_ID,
  requestDatabaseResourceEditor,
} from './components/DatabaseResourceEditorHost';

export const createDatabaseErPlugin = (editSessions?: DatabaseEditSessions) => {
  const designPanels = new DatabaseDesignPanels();
  const problems = new DatabaseProblems();
  return defineEditorPlugin({
    id: 'database-er',
    get name() {
      return erText('ui.databaseERDiagram');
    },
    contributes: {
      bottomPanelTabs: [
        {
          id: 'problems',
          get label() {
            return erText('ui.tableProblems');
          },
          fileTypes: ['db'],
          subscribe: problems.subscribe,
          badgeCount: ({ file, diagnostics }) =>
            databaseProblemCount(problems.getReport(file?.id ?? '')) +
            (diagnostics?.filter(
              (item) => item.file.id === file?.id && !isDatabaseProblemDiagnostic(item),
            ).length ?? 0),
          render: ({ file, diagnostics }) =>
            file?.id ? (
              <DatabaseProblemsPanel
                reports={problems}
                fileId={file.id}
                diagnostics={diagnostics}
              />
            ) : null,
        },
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
      diagnosticProviders: [createDatabaseProblemsProvider(problems)],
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
              problems={problems}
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
