import { issueText } from './i18n';
import React from 'react';
import { BarChart3, CircleDot, FilePlus2, ListFilter } from 'lucide-react';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import {
  ISSUES_ACTIVITY_ITEM_ID,
  ISSUES_COMPOSE_VIEW_ID,
  ISSUES_DETAIL_VIEW_ID,
  ISSUES_LIST_VIEW_ID,
  ISSUES_PRIMARY_PANEL_ID,
  ISSUES_SAVE_COMMAND_ID,
  ISSUES_STATS_VIEW_ID,
} from './constants';
import { IssueSaveRegistry } from './save-registry';
import { IssueStore } from './store';
import { IssuesSidebarSections } from './IssuesSidebarSections';
import type { CreateIssuesPluginOptions } from './types';
import {
  IssueComposeView,
  IssueDetailView,
  IssuesListView,
  IssuesSidebar,
  IssuesStatsView,
} from './views';
import './styles.css';

export function createIssuesPlugin(options: CreateIssuesPluginOptions = {}): EditorPluginManifest {
  const store = new IssueStore();
  const saveRegistry = new IssueSaveRegistry();
  return defineEditorPlugin({
    id: 'shenbi.plugin.issues',
    get name() {
      return issueText('navigation.issues');
    },
    version: '0.1.0',
    contributes: {
      activityBarItems: [
        {
          id: ISSUES_ACTIVITY_ITEM_ID,
          get label() {
            return issueText('navigation.issues');
          },
          icon: CircleDot,
          order: options.activityOrder ?? 90,
          section: 'main',
          target: {
            type: 'workbenchMode',
            modeId: 'ide',
            panelId: ISSUES_PRIMARY_PANEL_ID,
            viewId: ISSUES_LIST_VIEW_ID,
            get label() {
              return issueText('navigation.list');
            },
          },
          relatedViewIds: [
            ISSUES_LIST_VIEW_ID,
            ISSUES_STATS_VIEW_ID,
            ISSUES_DETAIL_VIEW_ID,
            ISSUES_COMPOSE_VIEW_ID,
            ...(options.relatedViewIds ?? []),
          ],
        },
      ],
      primaryPanels: [
        {
          id: ISSUES_PRIMARY_PANEL_ID,
          modeId: 'ide',
          get label() {
            return issueText('navigation.issues');
          },
          order: options.panelOrder ?? 50,
          render: (context) =>
            options.secondarySection ? (
              <IssuesSidebarSections context={context} secondary={options.secondarySection}>
                <IssuesSidebar context={context} store={store} compact />
              </IssuesSidebarSections>
            ) : (
              <IssuesSidebar context={context} store={store} />
            ),
        },
      ],
      workbenchViews: [
        {
          id: ISSUES_LIST_VIEW_ID,
          modeId: 'ide',
          useViewLabelForTab: true,
          get label() {
            return issueText('navigation.list');
          },
          icon: ListFilter,
          order: 50,
          render: (context, tab) => <IssuesListView context={context} tab={tab} store={store} />,
        },
        {
          id: ISSUES_STATS_VIEW_ID,
          modeId: 'ide',
          useViewLabelForTab: true,
          get label() {
            return issueText('navigation.stats');
          },
          icon: BarChart3,
          order: 51,
          render: (context) => <IssuesStatsView context={context} store={store} />,
        },
        {
          id: ISSUES_DETAIL_VIEW_ID,
          modeId: 'ide',
          get label() {
            return issueText('navigation.detail');
          },
          icon: CircleDot,
          order: 52,
          render: (context, tab) => (
            <IssueDetailView
              context={context}
              tab={tab}
              store={store}
              saveRegistry={saveRegistry}
            />
          ),
        },
        {
          id: ISSUES_COMPOSE_VIEW_ID,
          modeId: 'ide',
          useViewLabelForTab: true,
          get label() {
            return issueText('navigation.create');
          },
          icon: FilePlus2,
          order: 53,
          render: (context, tab) => (
            <IssueComposeView
              context={context}
              tab={tab}
              store={store}
              saveRegistry={saveRegistry}
            />
          ),
        },
      ],
      commands: [
        {
          id: ISSUES_SAVE_COMMAND_ID,
          get title() {
            return issueText('commands.save');
          },
          get category() {
            return issueText('navigation.issues');
          },
          execute: () => saveRegistry.saveActive(),
        },
      ],
    },
  });
}
