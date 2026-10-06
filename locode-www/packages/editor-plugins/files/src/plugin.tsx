import type React from 'react';
import {
  defineEditorPlugin,
  type EditorPluginManifest,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { FolderOpen } from 'lucide-react';
import { FILE_TYPE_EXTENSIONS } from '@shenbi/editor-core';
import { i18n } from '@shenbi/i18n';
import type { CreateFilesSidebarTabOptions } from './sidebar-tab';
import { FilePanel } from './FilePanel';
import './i18n';

export interface CreateFilesPluginOptions extends CreateFilesSidebarTabOptions {
  id?: string;
  name?: string;
  activityItemId?: string;
  panelId?: string;
  activityLabel?: string;
  panelLabel?: string;
  activityOrder?: number;
  renderPrimaryPanel?: (context: SidebarTabRenderContext) => React.ReactNode;
}

export function createFilesPlugin(options: CreateFilesPluginOptions): EditorPluginManifest {
  const panelId = options.panelId ?? 'files';
  const getPanelLabel = () =>
    options.panelLabel ?? options.label ?? i18n.t('title', { ns: 'pluginFiles' });
  const renderPrimaryPanel =
    options.renderPrimaryPanel ??
    (() => (
      <FilePanel
        files={options.files}
        activeFileId={options.activeFileId}
        status={options.status}
        onOpenFile={options.onOpenFile}
        onSaveFile={options.onSaveFile}
        onSaveAsFile={options.onSaveAsFile}
        onRefresh={options.onRefresh}
      />
    ));
  return defineEditorPlugin({
    id: options.id ?? 'shenbi.plugin.files',
    get name() {
      return options.name ?? i18n.t('pluginName', { ns: 'pluginFiles' });
    },
    contributes: {
      activityBarItems: [
        {
          id: options.activityItemId ?? 'files',
          get label() {
            return options.activityLabel ?? getPanelLabel();
          },
          icon: FolderOpen,
          order: options.activityOrder ?? 30,
          active: true,
          section: 'main',
          target: { type: 'panel', panelId },
          relatedFileTypes: Object.keys(FILE_TYPE_EXTENSIONS),
        },
      ],
      primaryPanels: [
        {
          id: panelId,
          get label() {
            return getPanelLabel();
          },
          order: options.order ?? 35,
          render: renderPrimaryPanel,
        },
      ],
    },
  });
}
