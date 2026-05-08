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
      { text: '指南', link: '/guide/ide-overview' },
      { text: '面板速查', link: '/reference/top-bar' },
      { text: '常见问题', link: '/faq' },
    ],
    sidebar: [
      {
        text: '指南',
        items: [
          { text: 'IDE 整体操作', link: '/guide/ide-overview' },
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
          { text: '接口编排', link: '/guide/api-gateway' },
          { text: '数据库与数据模型', link: '/guide/database-modeling' },
          { text: '流程管理', link: '/guide/admin-tools/flow' },
          { text: '数据字典', link: '/guide/admin-tools/dictionary' },
          { text: '权限管理', link: '/guide/admin-tools/permission' },
        ],
      },
      {
        text: '面板速查',
        items: [
          { text: '顶部栏', link: '/reference/top-bar' },
          {
            text: '左侧活动栏',
            link: '/reference/activity-bar',
            collapsed: true,
            items: [
              { text: '总览', link: '/reference/activity-bar' },
              { text: '文件', link: '/reference/activity-bar/files' },
              { text: '网站地图', link: '/reference/activity-bar/sitemap' },
              { text: '流程管理', link: '/reference/activity-bar/workflow' },
              { text: '大纲', link: '/reference/activity-bar/search' },
              { text: '数据库', link: '/reference/activity-bar/database' },
              { text: '数据字典', link: '/reference/activity-bar/dictionary' },
              { text: '权限管理', link: '/reference/activity-bar/permission' },
              { text: '调试', link: '/reference/activity-bar/debug' },
              { text: '发布管理', link: '/reference/activity-bar/release' },
              { text: '插件', link: '/reference/activity-bar/extensions' },
              { text: '设置', link: '/reference/activity-bar/settings' },
            ],
          },
          {
            text: '文件树与标签页',
            link: '/reference/files-tabs',
            collapsed: true,
            items: [
              { text: '总览', link: '/reference/files-tabs' },
              { text: '文件树', link: '/reference/files-tabs/file-tree' },
              { text: '编辑器标签页', link: '/reference/files-tabs/editor-tabs' },
              { text: '文件操作', link: '/reference/files-tabs/file-actions' },
            ],
          },
          {
            text: '文件上下文 TabBar',
            link: '/reference/file-context',
            collapsed: true,
            items: [
              { text: '总览', link: '/reference/file-context' },
              { text: '页面：组件', link: '/reference/file-context/page-components' },
              { text: '页面：大纲', link: '/reference/file-context/page-outline' },
              { text: '页面：子视图', link: '/reference/file-context/page-subviews' },
              { text: '页面：上下文', link: '/reference/file-context/page-context' },
              { text: '接口：组件', link: '/reference/file-context/api-components' },
              { text: '接口：大纲', link: '/reference/file-context/api-outline' },
              { text: '接口：上下文', link: '/reference/file-context/api-context' },
              { text: '流程：组件', link: '/reference/file-context/flow-components' },
              { text: '流程：大纲', link: '/reference/file-context/flow-outline' },
              { text: '流程：上下文', link: '/reference/file-context/flow-context' },
              { text: '数据库：分组', link: '/reference/file-context/database-groups' },
            ],
          },
          {
            text: '右侧 Inspector',
            link: '/reference/inspector',
            collapsed: true,
            items: [
              { text: '总览', link: '/reference/inspector' },
              { text: '页面属性', link: '/reference/inspector/page-props' },
              { text: '页面事件', link: '/reference/inspector/page-events' },
              { text: '页面高级', link: '/reference/inspector/page-logic' },
              { text: '页面样式', link: '/reference/inspector/page-style' },
              { text: '接口节点属性', link: '/reference/inspector/api-props' },
              { text: '接口节点逻辑', link: '/reference/inspector/api-logic' },
              { text: '流程节点属性', link: '/reference/inspector/flow-props' },
              { text: '流程节点逻辑', link: '/reference/inspector/flow-logic' },
            ],
          },
          {
            text: '底部控制台',
            link: '/reference/console-debug',
            collapsed: true,
            items: [
              { text: '总览', link: '/reference/console-debug' },
              { text: '问题', link: '/reference/console/problems' },
              { text: '接口日志', link: '/reference/console/api-logs' },
              { text: '调试', link: '/reference/console/debug' },
              { text: '终端', link: '/reference/console/terminal' },
              { text: '文件资源', link: '/reference/console/file-resources' },
            ],
          },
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
