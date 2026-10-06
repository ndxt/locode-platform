import type { DefaultTheme } from 'vitepress';
import { documentsResource as documentsText } from '../../src/locale-resources';
import type { SupportedLocale } from '@shenbi/i18n/core';

export function createDocumentsTheme(
  locale: SupportedLocale,
): DefaultTheme.Config & Record<string, unknown> {
  const text = (key: Parameters<typeof documentsText>[0]) => documentsText(key, locale);
  const quickStartSidebar: DefaultTheme.SidebarItem[] = [
    {
      text: text('quickStart'),
      items: [
        { text: text('overview'), link: '/quick-start/' },
        { text: text('openTheIdeForTheFirstTime'), link: '/quick-start/first-open' },
        { text: text('createAndEditAPage'), link: '/quick-start/create-page' },
        { text: text('saveAndRun'), link: '/quick-start/run-save' },
        { text: text('nextSteps'), link: '/quick-start/next' },
      ],
    },
  ];

  const operationSidebar: DefaultTheme.SidebarItem[] = [
    {
      text: text('basicOperations'),
      items: [
        { text: text('ideOverview'), link: '/guide/ide-overview' },
        { text: text('activityBar'), link: '/reference/activity-bar' },
        { text: text('layoutControls'), link: '/reference/top-bar/layout-switches' },
        { text: text('commandsSearchAndDocumentation'), link: '/reference/top-bar/commands-help' },
        { text: text('findFiles'), link: '/reference/activity-bar/search' },
      ],
    },
    {
      text: text('projectsAndResources'),
      items: [
        { text: text('projectMenu'), link: '/reference/top-bar/project-menu' },
        { text: text('backendResources'), link: '/reference/top-bar/backend-resource' },
        {
          text: text('fileManagement'),
          link: '/reference/files-tabs',
          collapsed: true,
          items: [
            { text: text('overview'), link: '/reference/files-tabs' },
            { text: text('fileTree'), link: '/reference/files-tabs/file-tree' },
            { text: text('fileTreeToolbar'), link: '/reference/files-tabs/file-tree-toolbar' },
            { text: text('fileTypesAndFilters'), link: '/reference/files-tabs/file-types-filter' },
            {
              text: text('contextMenusAndDragAndDrop'),
              link: '/reference/files-tabs/context-drag',
            },
            { text: text('editorTabs'), link: '/reference/files-tabs/editor-tabs' },
            { text: text('fileOperations'), link: '/reference/files-tabs/file-actions' },
          ],
        },
        {
          text: text('fileResources'),
          link: '/reference/console/file-resources',
          collapsed: true,
          items: [
            { text: text('overview'), link: '/reference/console/file-resources' },
            { text: text('browseFolders'), link: '/reference/console/file-resources/directories' },
            {
              text: text('uploadAndCreate'),
              link: '/reference/console/file-resources/upload-create',
            },
            { text: text('browseAndRefresh'), link: '/reference/console/file-resources/browse' },
            { text: text('resourceOperations'), link: '/reference/console/file-resources/actions' },
            {
              text: text('filesWithTheSameName'),
              link: '/reference/console/file-resources/versions',
            },
            { text: text('fileCleanup'), link: '/reference/console/file-resources/cleanup' },
          ],
        },
      ],
    },
    {
      text: text('pageDesign'),
      items: [
        { text: text('overview'), link: '/guide/page-designer' },
        { text: text('components'), link: '/guide/page-designer/components' },
        { text: text('outline'), link: '/guide/page-designer/outline' },
        { text: text('subviews'), link: '/guide/page-designer/subviews' },
        { text: text('context'), link: '/guide/page-designer/context' },
        { text: text('canvasOperations'), link: '/guide/page-designer/canvas' },
        { text: text('inspector'), link: '/guide/page-designer/inspector' },
        { text: text('properties'), link: '/guide/page-designer/inspector/props' },
        { text: text('events'), link: '/guide/page-designer/inspector/events' },
        { text: text('advanced'), link: '/guide/page-designer/inspector/logic' },
        { text: text('styles'), link: '/guide/page-designer/inspector/style' },
      ],
    },
    {
      text: text('apiOrchestration'),
      items: [
        { text: text('overview'), link: '/guide/api-gateway' },
        { text: text('nodeComponents'), link: '/reference/file-context/api-components' },
        { text: text('apiOutline'), link: '/reference/file-context/api-outline' },
        { text: text('apiContext'), link: '/reference/file-context/api-context' },
        { text: text('nodeProperties'), link: '/reference/inspector/api-props' },
        { text: text('nodeLogic'), link: '/reference/inspector/api-logic' },
      ],
    },
    {
      text: text('workflowManagement'),
      items: [
        { text: text('overview'), link: '/guide/admin-tools/flow' },
        { text: text('nodeComponents'), link: '/reference/file-context/flow-components' },
        { text: text('workflowOutline'), link: '/reference/file-context/flow-outline' },
        { text: text('workflowContext'), link: '/reference/file-context/flow-context' },
        { text: text('nodeProperties'), link: '/reference/inspector/flow-props' },
        { text: text('nodeLogic'), link: '/reference/inspector/flow-logic' },
      ],
    },
    {
      text: text('dataAndPermissions'),
      items: [
        {
          text: text('databasesAndDataModels'),
          link: '/guide/database-modeling',
          collapsed: true,
          items: [
            { text: text('overview'), link: '/guide/database-modeling' },
            { text: text('groupPanel'), link: '/reference/file-context/database-groups' },
          ],
        },
        {
          text: text('dataDictionaries'),
          link: '/guide/admin-tools/dictionary',
          collapsed: true,
          items: [
            { text: text('overview'), link: '/guide/admin-tools/dictionary' },
            { text: text('dictionaryList'), link: '/guide/admin-tools/dictionary/dicts' },
            { text: text('validationRules'), link: '/guide/admin-tools/dictionary/validation' },
            {
              text: text('permissionExpressions'),
              link: '/guide/admin-tools/dictionary/permission-expressions',
            },
          ],
        },
        {
          text: text('permissionManagement'),
          link: '/guide/admin-tools/permission',
          collapsed: true,
          items: [
            { text: text('overview'), link: '/guide/admin-tools/permission' },
            { text: text('menuConfiguration'), link: '/guide/admin-tools/permission/menu' },
            { text: text('roleManagement'), link: '/guide/admin-tools/permission/roles' },
            { text: text('permissionGrants'), link: '/guide/admin-tools/permission/grants' },
          ],
        },
      ],
    },
    {
      text: text('runAndDebug'),
      items: [
        { text: text('testCenterInIssues'), link: '/reference/activity-bar/debug' },
        { text: text('problemDiagnostics'), link: '/reference/console/problems' },
        {
          text: text('apiLogs'),
          link: '/reference/console/api-logs',
          collapsed: true,
          items: [
            { text: text('overview'), link: '/reference/console/api-logs' },
            { text: text('history'), link: '/reference/console/api-logs/history' },
            { text: text('executionDetails'), link: '/reference/console/api-logs/detail' },
            { text: text('stepData'), link: '/reference/console/api-logs/step-data' },
          ],
        },
        { text: text('pageDebugging'), link: '/reference/console/debug' },
        { text: text('terminalOutput'), link: '/reference/console/terminal' },
      ],
    },
    {
      text: text('versionsAndSystemTools'),
      items: [
        { text: text('versionsAndReleases'), link: '/reference/activity-bar/release' },
        { text: text('settings'), link: '/reference/activity-bar/settings' },
        { text: text('localDatabase'), link: '/reference/top-bar/local-database' },
        { text: text('languageThemeAndUser'), link: '/reference/top-bar/preferences-user' },
      ],
    },
  ];

  const deepSidebar: DefaultTheme.SidebarItem[] = [
    {
      text: text('inDepth'),
      items: [
        { text: text('overview'), link: '/deep/' },
        { text: text('filesAndEditors'), link: '/deep/files-editors' },
        { text: text('pageSchema'), link: '/deep/page-schema' },
        { text: text('pluginsAndWorkspaces'), link: '/deep/plugin-workspace' },
        { text: text('saveAndSync'), link: '/deep/save-sync' },
      ],
    },
  ];

  const faqSidebar: DefaultTheme.SidebarItem[] = [
    {
      text: text('faq'),
      items: [{ text: text('faq'), link: '/faq' }],
    },
  ];

  return {
    sidebarMenuLabel: text('sidebarMenu'),
    skipToContentLabel: text('skipToContent'),
    mainNavigationLabel: text('mainNavigation'),
    sidebarNavigationLabel: text('sidebarNavigation'),
    notFound: {
      title: text('pageNotFound'), quote: text('pageNotFoundDescription'),
      linkLabel: text('goToHome'), linkText: text('goToHome'),
    },
    returnToTopLabel: text('returnToTop'),
    lightModeSwitchTitle: text('lightTheme'),
    darkModeSwitchTitle: text('darkTheme'),
    mobileNavigationLabel: text('mobileNavigation'),
    toggleSectionLabel: text('toggleSection'),
    pagerLabel: text('pager'),
    logo: '/logo.svg',
    siteTitle: 'Locode IDE',
    outline: {
      label: text('onThisPage'),
      level: [2, 3],
    },
    nav: [
      { text: text('quickStart'), link: '/quick-start/', activeMatch: '^/quick-start/' },
      { text: text('userGuide'), link: '/guide/ide-overview', activeMatch: '^/(guide|reference)/' },
      { text: text('inDepth'), link: '/deep/', activeMatch: '^/deep/' },
      { text: text('faq'), link: '/faq', activeMatch: '^/faq' },
    ],
    sidebar: {
      '/quick-start/': quickStartSidebar,
      '/guide/': operationSidebar,
      '/reference/': operationSidebar,
      '/deep/': deepSidebar,
      '/faq': faqSidebar,
    },
    search: {
      provider: 'local',
      options: {
        locales: {
          root: {
            translations: {
              button: {
                buttonText: text('search'),
                buttonAriaLabel: text('searchDocumentation'),
              },
              modal: {
                backButtonTitle: text('backToSearch'),
                displayDetails: text('displayDetails'),
                noResultsText: text('noResultsFound'),
                resetButtonTitle: text('clearSearch'),
                footer: {
                  navigateUpKeyAriaLabel: text('navigateUp'),
                  navigateDownKeyAriaLabel: text('navigateDown'),
                  selectKeyAriaLabel: text('selectKey'),
                  closeKeyAriaLabel: text('closeKey'),
                  selectText: text('select'),
                  navigateText: text('navigate'),
                  closeText: text('close'),
                },
              },
            },
          },
        },
      },
    },
    docFooter: {
      prev: text('previousPage'),
      next: text('nextPage'),
    },
    lastUpdated: {
      text: text('lastUpdated'),
      formatOptions: {
        dateStyle: 'short',
        timeStyle: 'short',
      },
    },
    footer: {
      message: text('aGuideForIdeUsers'),
      copyright: 'Copyright © Centit',
    },
  };
}
