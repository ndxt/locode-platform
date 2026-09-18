// Browser fixture: production publication UI/controller, with a small editable workspace.
// Playwright owns the HTTP backend. This fixture is not a production build entry.
import { StrictMode, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, ConfigProvider, Input, Space } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import 'antd/dist/reset.css';
import '../../../packages/editor-ui/src/styles/editor-ui.css';
import {
  ResourcePublicationBadge,
  ResourcePublicationPanel,
  ResourcePublicationToolbar,
  PublicationEntry,
} from './components/ResourcePublication';
import { useResourcePublication } from './hooks/useResourcePublication';
import {
  needsResourcePublication,
  type PublicationVfs,
} from '../../locode-shell/src/locode/resource-publication';
import type { WorkspaceFileSyncState } from '@shenbi/editor-core';

const nodes = [
  { id: 'local-pc', remoteId: 'remote-pc', name: '业务助手', fileType: 'page' },
  { id: 'local-mobile', remoteId: 'remote-mobile', name: '移动工作台', fileType: 'mobile' },
  { id: 'local-react', remoteId: 'remote-react', name: 'React 看板', fileType: 'react-page' },
  { id: 'local-api', remoteId: 'remote-api', name: '出库申请查询', fileType: 'api' },
];

function Fixture() {
  const [activeId, setActiveId] = useState('local-pc');
  const [dirtyIds, setDirtyIds] = useState(new Set<string>());
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [previewId, setPreviewId] = useState('');
  const dirty = useRef(dirtyIds);
  dirty.current = dirtyIds;
  const contents = useRef(values);
  contents.current = values;
  const versions = useRef(new Map<string, number>());
  const sync = useRef(
    new Map(
      nodes.map((node) => [
        node.id,
        {
          fileId: node.id,
          remoteId: node.remoteId,
          status: 'metadata-only',
          localRevision: 0,
          remoteContentRevision: '1',
          updatedAt: 0,
        } as WorkspaceFileSyncState,
      ]),
    ),
  );
  const vfs = useMemo(
    () =>
      ({
        listTree: async () =>
          nodes.map((node) => ({ ...node, type: 'file', path: `/${node.name}`, parentId: null })),
        getFileSyncState: async (_project: string, fileId: string) => sync.current.get(fileId),
        getResourcePublicationFileIds: async (_project: string, fileId: string) => [fileId],
        flushPendingChanges: async () => {},
        readFile: async (_project: string, fileId: string) => contents.current[fileId] ?? '',
        writeFile: async () => {},
      }) as unknown as PublicationVfs,
    [],
  );
  const publication = useResourcePublication({
    enabled: true,
    applicationId: 'TestOnt01',
    projectId: 'fixture',
    activeFileId: activeId,
    vfs,
    getDirtyFileIds: () => dirty.current,
    getFileRevision: (fileId) => versions.current.get(fileId) ?? 0,
    saveFile: async (fileId) => {
      const node = nodes.find((item) => item.id === fileId)!;
      const response = await fetch('/__publication_fixture__/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resourceId: node.remoteId,
          content: contents.current[fileId] ?? '',
        }),
      });
      if (!response.ok) throw new Error('保存失败');
      const saved = (await response.json()) as { contentRevision: string };
      sync.current.set(fileId, {
        ...sync.current.get(fileId)!,
        status: 'clean',
        remoteContentRevision: saved.contentRevision,
        localRevision: versions.current.get(fileId) ?? 0,
      });
      const remaining = new Set(dirty.current);
      remaining.delete(fileId);
      dirty.current = remaining;
      setDirtyIds(remaining);
    },
  });
  const target = publication.targets.find((item) => item.fileId === activeId);
  const run = (operation: Promise<unknown>) => {
    void operation.catch((failure) => setError(String(failure)));
  };
  return (
    <div style={{ maxWidth: 1250, margin: '24px auto', fontFamily: 'sans-serif' }}>
      <header
        style={{
          display: 'flex',
          gap: 16,
          alignItems: 'center',
          padding: 16,
          borderBottom: '1px solid #ddd',
        }}
      >
        <strong>TestOnt01</strong>
        <PublicationEntry
          onClick={() => publication.setOpen(true)}
          unknown={Boolean(publication.error)}
          count={
            publication.targets.filter((item) => needsResourcePublication(item, dirtyIds)).length
          }
        />
      </header>
      <div style={{ display: 'flex', minHeight: 500 }}>
        <aside style={{ width: 280, padding: 16, borderRight: '1px solid #ddd' }}>
          <Space orientation="vertical" style={{ width: '100%' }}>
            {publication.targets.map((item) => (
              <div key={item.resourceId} data-testid={`tree-${item.resourceId}`}>
                <Button
                  type={item.fileId === activeId ? 'primary' : 'text'}
                  onClick={() => setActiveId(item.fileId!)}
                >
                  {item.name}
                </Button>
                <ResourcePublicationBadge target={item} dirty={dirtyIds.has(item.fileId!)} />
              </div>
            ))}
          </Space>
        </aside>
        <main style={{ padding: 20, flex: 1 }}>
          <div
            data-testid="page-toolbar"
            style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 32 }}
          >
            <ResourcePublicationToolbar
              target={target}
              dirty={dirtyIds.has(activeId)}
              busy={publication.busy}
              onSave={() => target && run(publication.saveDraft(target))}
              onPreview={() =>
                target &&
                run(
                  publication
                    .preparePreview(target)
                    .then((saved) => setPreviewId(saved.resourceId)),
                )
              }
              onViewPublished={() => setPreviewId(`formal:${target?.resourceId}`)}
              onPublish={() => target && run(publication.publish([target]))}
              onRefresh={() => run(publication.refresh())}
            />
          </div>
          <h2>{target?.name}</h2>
          <Input
            aria-label="页面内容"
            value={values[activeId] ?? ''}
            onChange={(event) => {
              setValues((previous) => ({ ...previous, [activeId]: event.target.value }));
              versions.current.set(activeId, (versions.current.get(activeId) ?? 0) + 1);
              setDirtyIds((previous) => new Set([...previous, activeId]));
            }}
          />
          <output data-testid="preview-id">{previewId}</output>
          {error ? <p role="alert">{error}</p> : null}
        </main>
      </div>
      <ResourcePublicationPanel
        open={publication.open}
        targets={publication.targets}
        dirtyIds={dirtyIds}
        loading={publication.loading}
        busy={publication.busy}
        error={publication.error}
        results={publication.results}
        onClose={() => publication.setOpen(false)}
        onRefresh={() => run(publication.refresh())}
        onPublish={(selection) => run(publication.publish(selection))}
      />
    </div>
  );
}

document.documentElement.classList.add('theme-light');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfigProvider locale={zhCN}>
      <Fixture />
    </ConfigProvider>
  </StrictMode>,
);
