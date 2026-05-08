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
              { text: '右侧栏：属性、事件、样式', link: '/guide/page-designer/inspector' },
            ],
          },
          { text: '接口编排', link: '/guide/api-gateway' },
          { text: '数据库与数据模型', link: '/guide/database-modeling' },
          { text: '流程、字典、权限', link: '/guide/admin-tools' },
        ],
      },
      {
        text: '面板速查',
        items: [
          { text: '顶部栏', link: '/reference/top-bar' },
          { text: '左侧活动栏', link: '/reference/activity-bar' },
          { text: '文件树与标签页', link: '/reference/files-tabs' },
          { text: '组件、大纲、子视图、上下文', link: '/reference/page-sidebars' },
          { text: '右侧属性面板', link: '/reference/inspector' },
          { text: '控制台与调试', link: '/reference/console-debug' },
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
