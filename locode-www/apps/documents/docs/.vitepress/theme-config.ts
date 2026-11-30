import type { DefaultTheme } from 'vitepress';
import { documentsResource as documentsText } from '../../src/locale-resources';
import type { SupportedLocale } from '@shenbi/i18n/core';

function makeCollapsible(items: DefaultTheme.SidebarItem[]): DefaultTheme.SidebarItem[] {
  return items.map((item) =>
    item.items?.length ? { ...item, collapsed: false, items: makeCollapsible(item.items) } : item,
  );
}

export function createDocumentsTheme(
  locale: SupportedLocale,
): DefaultTheme.Config & { sidebar: DefaultTheme.SidebarItem[] } & Record<string, unknown> {
  const text = (key: Parameters<typeof documentsText>[0]) => documentsText(key, locale);
  const quickStartSidebar: DefaultTheme.SidebarItem[] = [
    {
      text: text('quickStart'),
      items: [
        { text: text('overview'), link: '/quick-start/' },
        { text: text('registerAndSignIn'), link: '/quick-start/account' },
        { text: text('joinAndManageTenants'), link: '/quick-start/tenants' },
        { text: text('openTheIdeForTheFirstTime'), link: '/quick-start/first-open' },
        { text: text('createAndEditAPage'), link: '/quick-start/create-page' },
        { text: text('saveAndRun'), link: '/quick-start/run-save' },
        { text: text('nextSteps'), link: '/quick-start/next' },
      ],
    },
  ];

  const zeroToOneSidebar: DefaultTheme.SidebarItem[] = [
    {
      text: text('zeroToOneProject'),
      items: [
        { text: text('zeroToOneOverview'), link: '/guide/zero-to-one/' },
        { text: text('zeroToOneStep1'), link: '/guide/zero-to-one/step-1-project-and-ai' },
        { text: text('zeroToOneStep2'), link: '/guide/zero-to-one/step-2-requirements-and-plan' },
        { text: text('zeroToOneStep3'), link: '/guide/zero-to-one/step-3-data-and-ontology' },
        { text: text('zeroToOneStep4'), link: '/guide/zero-to-one/step-4-api-and-workflow' },
        { text: text('zeroToOneStep5'), link: '/guide/zero-to-one/step-5-pc-and-mobile-pages' },
        { text: text('zeroToOneStep6'), link: '/guide/zero-to-one/step-6-permission-and-release' },
        { text: text('zeroToOneStep7'), link: '/guide/zero-to-one/step-7-mobile-shell-and-apk' },
      ],
    },
  ];

  const operationSidebar: DefaultTheme.SidebarItem[] = [
    {
      text: text('basicOperations'),
      items: [
        { text: text('ideOverview'), link: '/guide/ide-overview' },
        { text: text('activityBar'), link: '/reference/activity-bar' },
        { text: text('aiAgentsAndMcp'), link: '/guide/ai-agents-mcp' },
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
        { text: text('mobileAndReactPages'), link: '/guide/page-designer/multi-surface' },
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
        { text: text('configurationAndManagement'), link: '/guide/admin-tools' },
        {
          text: text('databasesAndDataModels'),
          link: '/guide/database-modeling',
          items: [
            { text: text('overview'), link: '/guide/database-modeling' },
            { text: text('groupPanel'), link: '/reference/file-context/database-groups' },
          ],
        },
        { text: text('ontologyModeling'), link: '/guide/ontology-modeling' },
        {
          text: text('dataDictionaries'),
          link: '/guide/admin-tools/dictionary',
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
        { text: text('collaborationAndMonitoring'), link: '/guide/collaboration-monitoring' },
        { text: text('problemDiagnostics'), link: '/reference/console/problems' },
        {
          text: text('apiLogs'),
          link: '/reference/console/api-logs',
          items: [
            { text: text('overview'), link: '/reference/console/api-logs' },
            { text: text('history'), link: '/reference/console/api-logs/history' },
            { text: text('executionDetails'), link: '/reference/console/api-logs/detail' },
            { text: text('stepData'), link: '/reference/console/api-logs/step-data' },
          ],
        },
        { text: text('pageDebugging'), link: '/reference/console/debug' },
      ],
    },
    {
      text: text('typicalScenarios'),
      items: [
        { text: text('fiveApprovalWorkflows'), link: '/guide/scenarios/approval-workflows' },
        { text: text('dataIntegrationAndGovernance'), link: '/guide/scenarios/data-governance' },
        { text: text('businessAssistant'), link: '/guide/scenarios/business-assistant' },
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
    sidebarNavigationLabel: text('sidebarNavigation'),
    notFound: {
      title: text('pageNotFound'),
      quote: text('pageNotFoundDescription'),
      linkLabel: text('goToHome'),
      linkText: text('goToHome'),
    },
    returnToTopLabel: text('returnToTop'),
    lightModeSwitchTitle: text('lightTheme'),
    darkModeSwitchTitle: text('darkTheme'),
    pagerLabel: text('pager'),
    siteTitle: 'Locode IDE',
    aside: false,
    outline: {
      label: text('onThisPage'),
      level: [2, 3],
    },
    sidebar: makeCollapsible([
      ...quickStartSidebar,
      ...zeroToOneSidebar,
      { text: text('userGuide'), items: operationSidebar },
      ...deepSidebar,
      ...faqSidebar,
    ]),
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
    },
    locodePortal: {
      localeLabel: text('interfaceLanguage'),
      enterDevelopmentText: text('enterDevelopmentCenter'),
      loginText: text('login'),
      registerText: text('register'),
      userMenuLabel: text('currentUser'),
    },
  };
}
