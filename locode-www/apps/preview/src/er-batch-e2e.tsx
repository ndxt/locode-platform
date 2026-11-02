// Production canvas and batch panel, with an HTTP-controlled fixture host. No live DB writes.
import { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import 'antd/dist/reset.css';
import '../../../packages/editor-ui/src/styles/editor-ui.css';
import { ErConsoleFixture } from './er-console-fixture';
import { compareDatabaseSchemas } from '../../../packages/editor-plugins/database-er/src/compare';
import { useDatabaseErStore } from '../../../packages/editor-plugins/database-er/src/store';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { erBatchFixture, erMultiBatchFixture } from '../e2e/fixtures/er-batch-data';

const { document: initialDocument, bundle } = new URLSearchParams(location.search).has('multi')
  ? erMultiBatchFixture()
  : erBatchFixture();
const echoWorkingContent = new URLSearchParams(location.search).has('echo');
useDatabaseErStore.getState().setDocument('local-db-file', initialDocument);
useDatabaseErStore.getState().setCompareResult(
  'local-db-file',
  compareDatabaseSchemas(initialDocument, bundle.metadata, {
    draftSnapshot: bundle.draft,
    physicalDrift: bundle.physicalDrift,
    scannedAt: bundle.scannedAt,
  }),
);
useDatabaseErStore.getState().setSelectedGroup('local-db-file', 'group-1');

function Fixture() {
  const [notice, setNotice] = useState('');
  const [workingContent, setWorkingContent] =
    useState<CanvasRendererRenderContext['content']>(initialDocument);
  const baseContext = useMemo(
    () =>
      ({
        file: { id: 'local-db-file', name: initialDocument.name, type: 'db' },
        content: initialDocument,
        surface: {},
        environment: {
          pluginContext: {
            commands: {
              execute: async (command: string, payload: unknown) => {
                if (command === 'locode.database.listFieldTypeLabels') return { int: '整数' };
                const response = await fetch('/__er_fixture__/command', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ command, payload }),
                });
                const value = await response.json();
                if (!response.ok)
                  throw Object.assign(new Error(value.message), {
                    status: response.status,
                    // Mirrors the production host's normalized error contract; never publishes
                    // through a real API. Tests control every response at this fixture route.
                    ...(value.publicationReceipt
                      ? { publicationReceipt: value.publicationReceipt }
                      : {}),
                  });
                return value;
              },
            },
            notifications: { warning: setNotice, error: setNotice, success: setNotice },
          },
        },
        canvasHost: {
          selection: {},
          editing: {},
          overlay: {},
          interaction: { onRuntimeReady: () => {} },
        },
        document: {
          markDirty: () => {},
          replaceDocument: (content: CanvasRendererRenderContext['content']) => {
            if (echoWorkingContent) setWorkingContent(() => content);
          },
          onSaveRequest: () => () => {},
          onUndoRequest: () => () => {},
          onRedoRequest: () => () => {},
          reportUndoRedoState: () => {},
        },
      }) as unknown as CanvasRendererRenderContext,
    [],
  );
  const context = useMemo(
    () => ({ ...baseContext, content: workingContent }),
    [baseContext, workingContent],
  );
  return (
    <ConfigProvider locale={zhCN}>
      <div role="status" style={{ height: 36, padding: '8px 16px', color: '#b54708' }}>
        {notice || '批量操作验收 · 当前分组：出库申请'}
      </div>
      <div style={{ height: 'calc(100vh - 36px)', position: 'relative' }}>
        <ErConsoleFixture context={context} />
      </div>
    </ConfigProvider>
  );
}
document.documentElement.classList.add('theme-light');
createRoot(document.getElementById('root')!).render(<Fixture />);
