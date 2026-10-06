// In-memory browser fixture. No backend access or user workspace persistence is supplied.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import { changeLanguage, useAntdLocale, useCurrentLocale } from '@shenbi/i18n';
import type { PluginContext, WorkbenchViewRenderContext } from '@shenbi/editor-plugin-api';
import { TestCenterWorkbenchView } from '../../../packages/editor-plugins/test-center/src/TestCenterWorkbenchView';
import { createTestCenterStore } from '../../../packages/editor-plugins/test-center/src/test-center-store';
import { i18n } from '../../../packages/editor-plugins/test-center/src/i18n';
import type {
  TestCaseDraft,
  TestRunResult,
} from '../../../packages/editor-plugins/test-center/src/types';
import { LanguageSwitcher } from '../../../packages/editor-ui/src/ui/LanguageSwitcher';
import { monaco } from '../../../packages/monaco-tools/src/monaco-environment';
import 'antd/dist/reset.css';
import '../../../packages/editor-ui/src/styles/editor-ui.css';
import '../../../packages/editor-plugins/test-center/src/styles/test-center.css';

const target = {
  id: 'fixture-api',
  name: 'Inventory API fixture',
  fileType: 'api' as const,
  path: '/fixture/inventory.api.json',
};
const result: TestRunResult = {
  status: 'passed',
  duration: 18,
  logs: [{ level: 'info', message: 'Raw fixture log body', timestamp: '2026-06-26T10:00:00.000Z' }],
  requestLogs: [
    {
      method: 'GET',
      path: '/fixture/query',
      status: 200,
      duration: 12,
      response: { code: 0, data: { list: [] } },
    },
  ],
  assertionResults: [
    { name: '$.code', target: '$.code', operator: 'equals', expected: 0, actual: 0, passed: true },
  ],
  snapshot: { code: 0, data: { list: [] } },
};
const cases: TestCaseDraft[] = ['Inventory query', 'Secondary query'].map((name, index) => ({
  caseId: `fixture-case-${index + 1}`,
  targetFileId: target.id,
  targetFileType: 'api',
  name,
  enabled: true,
  source: 'manual',
  tags: ['fixture'],
  content: {
    kind: 'api',
    executionMode: 'sandbox',
    method: 'GET',
    path: '/fixture/query',
    query: { page: 1, filter: 'raw-query' },
    expected: { status: 200, response: result.snapshot },
    assertions: [{ target: '$.code', operator: 'equals', expected: 0 }],
  },
  lastRun: result,
}));
let documentValue: unknown = { id: target.id, nodes: [], edges: [], tests: cases };
const counters = { reads: 0, writes: 0, executions: 0, mounts: 0 };
const context = {
  filesystem: {
    async readFile() {
      counters.reads += 1;
      return documentValue;
    },
    async writeFile(_fileId: string, content: unknown) {
      counters.writes += 1;
      documentValue = content;
    },
    async executeFile() {
      counters.executions += 1;
      throw new Error('Fixture execution is disabled');
    },
  },
} as unknown as PluginContext;
const store = createTestCenterStore();
store.setTargets([target]);
store.setCases(target.id, cases);
store.setActiveCase(target.id, cases[0]!.caseId);
const tab: WorkbenchViewRenderContext = {
  fileId: 'fixture-tests',
  fileName: target.name,
  viewId: 'test-center',
  instanceId: target.id,
  params: {
    targetFileId: target.id,
    targetFileType: target.fileType,
    targetName: target.name,
    targetPath: target.path,
  },
};

function getInputEditor() {
  return monaco.editor
    .getEditors()
    .find((editor) =>
      document.querySelector('.test-center-input-card')?.contains(editor.getDomNode()),
    );
}
let captured:
  | {
      editor: ReturnType<typeof getInputEditor>;
      model: ReturnType<NonNullable<ReturnType<typeof getInputEditor>>['getModel']>;
      selected: string | undefined;
    }
  | undefined;
window.testCenterE2E = {
  ready: () =>
    Boolean(getInputEditor()) && store.getState().caseLoadStateByTarget[target.id] === 'loaded',
  editInput(value: string) {
    const editor = getInputEditor();
    const model = editor?.getModel();
    if (!editor || !model) throw new Error('Fixture editor is not ready');
    editor.pushUndoStop();
    editor.executeEdits('fixture-draft', [{ range: model.getFullModelRange(), text: value }]);
    editor.pushUndoStop();
    editor.setPosition({ lineNumber: 2, column: 3 });
  },
  capture() {
    const editor = getInputEditor();
    captured = {
      editor,
      model: editor?.getModel() ?? null,
      selected: store.getState().activeCaseIdByTarget[target.id],
    };
    return this.snapshot();
  },
  snapshot() {
    const editor = getInputEditor();
    return {
      ...counters,
      selectedCase: store.getState().activeCaseIdByTarget[target.id],
      savedNames: store.getState().casesByTarget[target.id]?.map((item) => item.name),
      value: editor?.getValue(),
      selection: editor?.getSelection(),
      editorCount: monaco.editor.getEditors().length,
      sameEditor: captured ? captured.editor === editor : true,
      sameModel: captured ? captured.model === editor?.getModel() : true,
      sameSelectedCase: captured
        ? captured.selected === store.getState().activeCaseIdByTarget[target.id]
        : true,
    };
  },
};

declare global {
  interface Window {
    testCenterE2E: {
      ready(): boolean;
      editInput(value: string): void;
      capture(): ReturnType<typeof window.testCenterE2E.snapshot>;
      snapshot(): {
        reads: number;
        writes: number;
        executions: number;
        mounts: number;
        selectedCase: string | undefined;
        savedNames: string[] | undefined;
        value: string | undefined;
        selection: monaco.Selection | null | undefined;
        editorCount: number;
        sameEditor: boolean;
        sameModel: boolean;
        sameSelectedCase: boolean;
      };
    };
  }
}

function Fixture() {
  const locale = useCurrentLocale();
  const antdLocale = useAntdLocale();
  React.useEffect(() => {
    counters.mounts += 1;
  }, []);
  return (
    <ConfigProvider locale={antdLocale}>
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            height: 44,
            flex: 'none',
            padding: '0 14px',
          }}
        >
          <strong>{i18n.t('title', { ns: 'pluginTestCenter' })}</strong>
          <LanguageSwitcher
            locale={locale}
            onChangeLocale={(next) => {
              void changeLanguage(next);
            }}
          />
        </header>
        <main style={{ flex: 1, minHeight: 0 }}>
          <TestCenterWorkbenchView context={context} tab={tab} store={store} />
        </main>
      </div>
    </ConfigProvider>
  );
}

await changeLanguage('zh-CN');
document.documentElement.classList.add('theme-light');
createRoot(document.getElementById('root')!).render(<Fixture />);
