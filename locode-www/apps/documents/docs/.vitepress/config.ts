import { defineConfig } from 'vitepress';

const base = process.env.VITEPRESS_BASE ?? '/documents/';

export default defineConfig({
  title: 'Locode IDE',
  description: 'Locode IDE 用户操作指南',
  base,
  lang: 'zh-CN',
  cleanUrls: true,
  lastUpdated: true,
  themeConfig: {
    logo: '/logo.svg',
    siteTitle: 'Locode IDE',
    outline: {
      label: '本页目录',
      level: [2, 3],
    },
    nav: [
      { text: '功能目录', link: '/guide/ide-overview' },
      { text: '常见问题', link: '/faq' },
    ],
    sidebar: [
      {
        text: '基础操作',
        items: [
          { text: 'IDE 整体操作', link: '/guide/ide-overview' },
          { text: '布局开关', link: '/reference/top-bar/layout-switches' },
          { text: '命令、搜索、文档', link: '/reference/top-bar/commands-help' },
        ],
      },
      {
        text: '项目与资源',
        items: [
          { text: '项目菜单', link: '/reference/top-bar/project-menu' },
          { text: '后台资源', link: '/reference/top-bar/backend-resource' },
          {
            text: '文件管理',
            link: '/reference/files-tabs',
            collapsed: true,
            items: [
              { text: '总览', link: '/reference/files-tabs' },
              { text: '文件树', link: '/reference/files-tabs/file-tree' },
              { text: '文件树工具栏', link: '/reference/files-tabs/file-tree-toolbar' },
              { text: '文件类型与过滤', link: '/reference/files-tabs/file-types-filter' },
              { text: '右键菜单与拖拽', link: '/reference/files-tabs/context-drag' },
              { text: '编辑器标签页', link: '/reference/files-tabs/editor-tabs' },
              { text: '文件操作', link: '/reference/files-tabs/file-actions' },
            ],
          },
          {
            text: '文件资源',
            link: '/reference/console/file-resources',
            collapsed: true,
            items: [
              { text: '总览', link: '/reference/console/file-resources' },
              { text: '资源目录', link: '/reference/console/file-resources/categories' },
              { text: '上传与新建', link: '/reference/console/file-resources/upload-create' },
              { text: '搜索排序筛选', link: '/reference/console/file-resources/filter-sort' },
              { text: '资源操作', link: '/reference/console/file-resources/actions' },
              { text: '存储使用', link: '/reference/console/file-resources/storage' },
            ],
          },
        ],
      },
      {
        text: '页面设计',
        items: [
          {
            text: '页面设计器',
            link: '/guide/page-designer',
            collapsed: false,
            items: [
              { text: '总览', link: '/guide/page-designer' },
              { text: '组件', link: '/guide/page-designer/components' },
              { text: '大纲', link: '/guide/page-designer/outline' },
              { text: '子视图', link: '/guide/page-designer/subviews' },
              { text: '上下文', link: '/guide/page-designer/context' },
              { text: '画布操作', link: '/guide/page-designer/canvas' },
              {
                text: '右侧栏',
                link: '/guide/page-designer/inspector',
                collapsed: true,
                items: [
                  { text: '总览', link: '/guide/page-designer/inspector' },
                  { text: '属性', link: '/guide/page-designer/inspector/props' },
                  { text: '事件', link: '/guide/page-designer/inspector/events' },
                  { text: '高级', link: '/guide/page-designer/inspector/logic' },
                  { text: '样式', link: '/guide/page-designer/inspector/style' },
                ],
              },
            ],
          },
        ],
      },
      {
        text: '接口与流程',
        items: [
          {
            text: '接口编排',
            link: '/guide/api-gateway',
            collapsed: true,
            items: [
              { text: '总览', link: '/guide/api-gateway' },
              { text: '节点组件', link: '/reference/file-context/api-components' },
              { text: '接口大纲', link: '/reference/file-context/api-outline' },
              { text: '接口上下文', link: '/reference/file-context/api-context' },
              { text: '节点属性', link: '/reference/inspector/api-props' },
              { text: '节点逻辑', link: '/reference/inspector/api-logic' },
            ],
          },
          {
            text: '流程管理',
            link: '/guide/admin-tools/flow',
            collapsed: true,
            items: [
              { text: '总览', link: '/guide/admin-tools/flow' },
              { text: '节点组件', link: '/reference/file-context/flow-components' },
              { text: '流程大纲', link: '/reference/file-context/flow-outline' },
              { text: '流程上下文', link: '/reference/file-context/flow-context' },
              { text: '节点属性', link: '/reference/inspector/flow-props' },
              { text: '节点逻辑', link: '/reference/inspector/flow-logic' },
            ],
          },
        ],
      },
      {
        text: '数据与权限',
        items: [
          {
            text: '数据库与数据模型',
            link: '/guide/database-modeling',
            collapsed: true,
            items: [
              { text: '总览', link: '/guide/database-modeling' },
              { text: '数据库入口', link: '/reference/activity-bar/database' },
              { text: '分组面板', link: '/reference/file-context/database-groups' },
            ],
          },
          {
            text: '数据字典',
            link: '/guide/admin-tools/dictionary',
            collapsed: true,
            items: [
              { text: '总览', link: '/guide/admin-tools/dictionary' },
              { text: '字典列表', link: '/guide/admin-tools/dictionary/dicts' },
              { text: '校验规则', link: '/guide/admin-tools/dictionary/validation' },
              {
                text: '权限表达式',
                link: '/guide/admin-tools/dictionary/permission-expressions',
              },
              { text: '常量', link: '/guide/admin-tools/dictionary/constants' },
            ],
          },
          {
            text: '权限管理',
            link: '/guide/admin-tools/permission',
            collapsed: true,
            items: [
              { text: '总览', link: '/guide/admin-tools/permission' },
              { text: '菜单配置', link: '/guide/admin-tools/permission/menu' },
              { text: '角色管理', link: '/guide/admin-tools/permission/roles' },
              { text: '权限授权', link: '/guide/admin-tools/permission/grants' },
              { text: '机构管理', link: '/guide/admin-tools/permission/orgs' },
              { text: '人员管理', link: '/guide/admin-tools/permission/users' },
            ],
          },
        ],
      },
      {
        text: '运行与调试',
        items: [
          { text: '问题诊断', link: '/reference/console/problems' },
          {
            text: '接口日志',
            link: '/reference/console/api-logs',
            collapsed: true,
            items: [
              { text: '总览', link: '/reference/console/api-logs' },
              { text: '历史记录', link: '/reference/console/api-logs/history' },
              { text: '执行详情', link: '/reference/console/api-logs/detail' },
              { text: '步骤数据', link: '/reference/console/api-logs/step-data' },
            ],
          },
          { text: '页面调试', link: '/reference/console/debug' },
          { text: '终端输出', link: '/reference/console/terminal' },
        ],
      },
      {
        text: '系统与扩展',
        items: [
          { text: '网站地图', link: '/reference/activity-bar/sitemap' },
          { text: '发布管理', link: '/reference/activity-bar/release' },
          { text: '插件管理', link: '/reference/activity-bar/extensions' },
          { text: '设置', link: '/reference/activity-bar/settings' },
          { text: '本地数据库', link: '/reference/top-bar/local-database' },
          { text: '语言、主题、用户', link: '/reference/top-bar/preferences-user' },
        ],
      },
      {
        text: '帮助',
        items: [{ text: '常见问题', link: '/faq' }],
      },
    ],
    search: {
      provider: 'local',
      options: {
        locales: {
          root: {
            translations: {
              button: {
                buttonText: '搜索',
                buttonAriaLabel: '搜索文档',
              },
              modal: {
                noResultsText: '没有找到相关内容',
                resetButtonTitle: '清除搜索',
                footer: {
                  selectText: '选择',
                  navigateText: '切换',
                  closeText: '关闭',
                },
              },
            },
          },
        },
      },
    },
    docFooter: {
      prev: '上一页',
      next: '下一页',
    },
    lastUpdated: {
      text: '最后更新',
      formatOptions: {
        dateStyle: 'short',
        timeStyle: 'short',
      },
    },
    footer: {
      message: '面向 IDE 使用者的操作指南',
      copyright: 'Copyright © Centit',
    },
  },
});
