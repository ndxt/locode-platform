import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import { AppShell, type CanvasDropTarget } from '@shenbi/editor-ui';
import { createPageCanvasPlugin } from '@shenbi/editor-plugin-page-canvas';
import {
  buttonContract,
  createRootContainerPageSchema,
  DEFAULT_PAGE_ROOT_CONTAINER_ID,
  layoutContract,
} from '@shenbi/schema';
import 'antd/dist/reset.css';
import '../../../packages/editor-ui/src/styles/editor-ui.css';

// Exercise the production palette, shell, iframe and drag hooks without a backend or saved files.
const mode = new URLSearchParams(location.search).get('mode') === 'direct' ? 'direct' : 'iframe';
const pageSchema = createRootContainerPageSchema({ id: 'drag-page', name: '拖拽验收' });
const plugins = [createPageCanvasPlugin()];
const contracts = [layoutContract, buttonContract];
const tabs = [
  {
    kind: 'file' as const,
    fileId: 'drag-page',
    filePath: '/drag.page.json',
    fileType: 'page' as const,
    fileName: '拖拽验收',
    schema: pageSchema,
    isDirty: false,
  },
];

function Fixture() {
  const [insertions, setInsertions] = useState<
    { componentType: string; target: CanvasDropTarget }[]
  >([]);
  return (
    <ConfigProvider>
      <div style={{ height: '100vh' }}>
        <AppShell
          workspaceId={`canvas-drag-e2e-${mode}`}
          renderMode={mode}
          tabs={tabs}
          activeTabId="drag-page"
          plugins={plugins}
          sidebarProps={{ contracts, onInsertComponent: () => undefined }}
          selectedNodeSchemaId={DEFAULT_PAGE_ROOT_CONTAINER_ID}
          selectedNodeTreeId="body.0"
          canCanvasDropInsideNode={() => true}
          onCanvasInsertComponent={(componentType, target) =>
            setInsertions((previous) => [...previous, { componentType, target }])
          }
          toolbarExtra={<output data-testid="insertions">{JSON.stringify(insertions)}</output>}
        >
          <div
            data-testid="canvas-root-container"
            data-shenbi-node-id={DEFAULT_PAGE_ROOT_CONTAINER_ID}
            data-shenbi-component-type="Container"
            style={{ width: '100%', height: 800, background: 'white' }}
          />
        </AppShell>
      </div>
    </ConfigProvider>
  );
}

createRoot(document.getElementById('root')!).render(<Fixture />);
