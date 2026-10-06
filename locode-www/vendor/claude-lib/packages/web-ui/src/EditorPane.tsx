import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import type { KeyboardEvent, MouseEvent } from 'react';
import { FileCode2, Plus, Save, X } from 'lucide-react';
import { CodeEditor, type CodeEditorStatus } from './CodeEditor.js';
import type { WebUiEventBus } from './protocol.js';
import { FileIcon } from './workspace/FileSidebar.js';
import type { EditorTab } from './workspace/editorTabs.js';
import { fileLanguage } from './workspace/fileMeta.js';

export interface EditorPaneSnapshot {
  visibleTabs: EditorTab[];
  overflowTabs: EditorTab[];
  activeTabPath?: string;
  activeContent?: string;
  activeLineEndings?: 'LF' | 'CRLF';
  dirty: boolean;
  tabDirtyPaths: ReadonlySet<string>;
  editorStatus: CodeEditorStatus;
  tabsOverflowOpen: boolean;
  tabContextMenu?: { path: string; x: number; y: number };
}

export function EditorPane({
  snapshot,
  bus,
}: {
  snapshot: EditorPaneSnapshot;
  bus: WebUiEventBus;
}) {
  useCurrentLocale();
  const {
    visibleTabs,
    overflowTabs,
    activeTabPath,
    activeContent,
    activeLineEndings,
    dirty,
    tabDirtyPaths,
    editorStatus,
    tabsOverflowOpen,
    tabContextMenu,
  } = snapshot;
  const activeLineEnding = activeLineEndings ?? editorStatus.lineEndings;
  return (
    <section className="editor-pane">
      <div className="editor-tabs">
        {visibleTabs.map((tab) => (
          <EditorTabButton
            active={tab.path === activeTabPath}
            dirty={tabDirtyPaths.has(tab.path)}
            key={tab.path}
            tab={tab}
            bus={bus}
          />
        ))}
        {overflowTabs.length > 0 && (
          <div className="editor-tab-overflow-wrap">
            <button
              className="editor-tab overflow-tab"
              onClick={(event) => {
                event.stopPropagation();
                bus.publish({ type: 'editor.tabsOverflow.toggle' });
              }}
              title={i18n.t('workspace.editor.hiddenTabs', {
                ns: 'agentChat',
                count: overflowTabs.length,
              })}
            >
              ...
            </button>
            {tabsOverflowOpen && (
              <div className="tab-overflow-menu" onClick={(event) => event.stopPropagation()}>
                {overflowTabs.map((tab) => (
                  <button
                    className={
                      tab.path === activeTabPath ? 'tab-overflow-item active' : 'tab-overflow-item'
                    }
                    key={tab.path}
                    onClick={() => {
                      bus.publish({ type: 'editor.tab.activate', path: tab.path });
                      bus.publish({ type: 'editor.tabsOverflow.close' });
                    }}
                    onContextMenu={(event) => openTabContextMenu(event, tab.path, bus)}
                    onDoubleClick={() => bus.publish({ type: 'editor.tab.pin', path: tab.path })}
                    title={tab.path}
                  >
                    <FileIcon path={tab.path} />
                    <span>{tab.name}</span>
                    {!tab.pinned && (
                      <span className="preview-marker">
                        {i18n.t('workspace.editor.preview', { ns: 'agentChat' })}
                      </span>
                    )}
                    {tabDirtyPaths.has(tab.path) && <span className="dirty-dot mini" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <button
          className="editor-tab add-tab"
          onClick={() => bus.publish({ type: 'workspace.file.create' })}
          title={i18n.t('workspace.newFile', { ns: 'agentChat' })}
        >
          <Plus size={16} />
        </button>
      </div>

      <div className="editor-toolbar">
        <div className="file-title">
          <FileCode2 size={17} />
          <strong>{activeTabPath ?? i18n.t('workspace.editor.noFile', { ns: 'agentChat' })}</strong>
        </div>
        <button
          className="primary-button save-button"
          disabled={!activeTabPath || !dirty}
          onClick={() => bus.publish({ type: 'editor.save' })}
        >
          <Save size={16} /> {i18n.t('workspace.editor.save', { ns: 'agentChat' })}{' '}
        </button>
      </div>

      {activeTabPath && activeContent !== undefined ? (
        <CodeEditor
          path={activeTabPath}
          value={activeContent}
          lineEndings={activeLineEnding}
          onChange={(value) => bus.publish({ type: 'editor.text.change', value })}
          onStatusChange={(status) => bus.publish({ type: 'editor.status.change', status })}
        />
      ) : (
        <div className="empty-editor">
          <FileCode2 size={26} />
          <span>{i18n.t('workspace.editor.empty', { ns: 'agentChat' })}</span>
        </div>
      )}

      <div className="editor-statusbar">
        <span>
          {i18n.t('workspace.editor.position', {
            ns: 'agentChat',
            line: editorStatus.line,
            column: editorStatus.column,
          })}
        </span>
        <span>{i18n.t('workspace.editor.spaces', { ns: 'agentChat' })}</span>
        <span>UTF-8</span>
        <span>{activeLineEnding}</span>
        <span>{activeTabPath ? fileLanguage(activeTabPath) : editorStatus.language}</span>
        <span className="status-ok">
          {i18n.t('workspace.editor.noErrors', { ns: 'agentChat' })}
        </span>
      </div>

      {tabContextMenu && (
        <div
          className="tab-context-menu"
          onClick={(event) => event.stopPropagation()}
          style={{ left: tabContextMenu.x, top: tabContextMenu.y }}
        >
          <button
            onClick={() => bus.publish({ type: 'editor.tab.close', path: tabContextMenu.path })}
          >
            {i18n.t('workspace.editor.close', { ns: 'agentChat' })}
          </button>
          <button
            onClick={() =>
              bus.publish({ type: 'editor.tabs.closeOther', path: tabContextMenu.path })
            }
          >
            {i18n.t('workspace.editor.closeOthers', { ns: 'agentChat' })}
          </button>
          <button onClick={() => bus.publish({ type: 'editor.tabs.closeAll' })}>
            {i18n.t('workspace.editor.closeAll', { ns: 'agentChat' })}
          </button>
        </div>
      )}
    </section>
  );
}

function EditorTabButton({
  tab,
  active,
  dirty,
  bus,
}: {
  tab: EditorTab;
  active: boolean;
  dirty: boolean;
  bus: WebUiEventBus;
}) {
  useCurrentLocale();
  const tabClassName = ['editor-tab', active ? 'active' : '', tab.pinned ? 'pinned' : 'preview']
    .filter(Boolean)
    .join(' ');
  return (
    <button
      className={tabClassName}
      onClick={() => bus.publish({ type: 'editor.tab.activate', path: tab.path })}
      onContextMenu={(event) => openTabContextMenu(event, tab.path, bus)}
      onDoubleClick={() => bus.publish({ type: 'editor.tab.pin', path: tab.path })}
      title={tab.path}
    >
      <FileIcon path={tab.path} />
      <span>{tab.name}</span>
      {dirty && <span className="dirty-dot mini" />}
      <span
        className="tab-close"
        role="button"
        tabIndex={0}
        onClick={(event) => {
          event.stopPropagation();
          bus.publish({ type: 'editor.tab.close', path: tab.path });
        }}
        onKeyDown={(event) => closeTabWithKeyboard(event, tab.path, bus)}
      >
        <X size={13} />
      </span>
    </button>
  );
}

function openTabContextMenu(event: MouseEvent, path: string, bus: WebUiEventBus) {
  event.preventDefault();
  event.stopPropagation();
  bus.publish({ type: 'editor.tab.contextMenu', path, x: event.clientX, y: event.clientY });
}

function closeTabWithKeyboard(event: KeyboardEvent, path: string, bus: WebUiEventBus) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  event.stopPropagation();
  bus.publish({ type: 'editor.tab.close', path });
}
