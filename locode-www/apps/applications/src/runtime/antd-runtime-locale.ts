import type { Locale } from 'antd/es/locale';

export const zhCNRuntimeLocale: Locale = {
  locale: 'zh-cn',
  global: {
    placeholder: '请选择',
    close: '关闭',
    sortable: '可排序',
  },
  Empty: {
    description: '暂无数据',
  },
  Form: {
    optional: '（可选）',
    defaultValidateMessages: {
      required: '请输入${label}',
      types: {
        email: '${label}不是有效的邮箱',
        number: '${label}不是有效的数字',
      },
    },
  },
  Modal: {
    okText: '确定',
    cancelText: '取消',
    justOkText: '知道了',
  },
  Popconfirm: {
    okText: '确定',
    cancelText: '取消',
  },
  Table: {
    filterTitle: '筛选',
    filterConfirm: '确定',
    filterReset: '重置',
    filterEmptyText: '无筛选项',
    filterCheckAll: '全选',
    filterSearchPlaceholder: '在筛选项中搜索',
    emptyText: '暂无数据',
    selectAll: '全选当页',
    selectInvert: '反选当页',
    selectNone: '清空所有',
    selectionAll: '全选所有',
    sortTitle: '排序',
    expand: '展开行',
    collapse: '关闭行',
    triggerDesc: '点击降序',
    triggerAsc: '点击升序',
    cancelSort: '取消排序',
  },
};
