import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ContractProp,
  type ComponentContract,
} from '../../../types/contract';
import { paginationShape } from '../navigation/navigation';

export const rowSelectionShape: Record<string, ContractProp> = {
  align: {
    type: 'enum',
    enum: ['left', 'center', 'right'],
  },
  type: {
    type: 'enum',
    enum: ['checkbox', 'radio'],
  },
  selectedRowKeys: {
    type: 'array',
    allowExpression: true,
  },
  defaultSelectedRowKeys: {
    type: 'array',
    allowExpression: true,
  },
  preserveSelectedRowKeys: {
    type: 'boolean',
    allowExpression: true,
  },
  checkStrictly: {
    type: 'boolean',
    allowExpression: true,
  },
  columnWidth: {
    type: 'number',
    allowExpression: true,
  },
  columnTitle: {
    type: 'any',
    allowExpression: true,
  },
  fixed: {
    type: 'boolean',
    allowExpression: true,
  },
  getCheckboxProps: {
    type: 'any',
    allowExpression: true,
  },
  getTitleCheckboxProps: {
    type: 'any',
    allowExpression: true,
  },
  hideSelectAll: {
    type: 'boolean',
    allowExpression: true,
  },
  renderCell: {
    type: 'any',
    allowExpression: true,
  },
  selections: {
    type: 'any',
    allowExpression: true,
  },
  onCell: {
    type: 'any',
    allowExpression: true,
  },
};

export const tableContract: ComponentContract = {
  componentType: 'Table',
  runtimeType: 'antd.Table',
  category: 'data-display',
  icon: 'Table',
  usageScenario: '展示多行结构化数据列表，支持分页、排序、筛选',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    rowKey: {
      type: 'any',
      allowExpression: true,
      description: '行主键，支持字符串字段名或函数',
    },
    dataSource: {
      type: 'array',
      allowExpression: true,
    },
    columns: {
      type: 'array',
      allowExpression: true,
      setter: {
        type: 'objectList',
        layout: 'compactList',
        rowTitleKey: 'title',
        rowKeyField: 'field',
        sortable: true,
        confirmDelete: true,
        addLabel: '新增列',
        emptyLabel: '暂无列，点击新增创建。',
        rowTemplate: { title: '列', field: 'field' },
        columns: [
          { key: 'title', label: '标题', prop: { type: 'string', default: '' } },
          { key: 'field', label: '字段', prop: { type: 'string', default: '' } },
          {
            key: 'width',
            label: '宽度',
            placement: 'advanced',
            summary: { prefix: 'w:' },
            prop: { type: 'any' },
          },
          {
            key: 'align',
            label: '对齐',
            placement: 'advanced',
            summary: true,
            prop: { type: 'enum', enum: ['left', 'center', 'right'] },
          },
        ],
      },
    },
    loading: {
      type: 'boolean',
      default: false,
      allowExpression: true,
    },
    bordered: {
      type: 'boolean',
      default: false,
      allowExpression: true,
    },
    size: {
      type: 'enum',
      enum: ['small', 'middle', 'large'],
      allowExpression: true,
    },
    pagination: {
      type: 'any',
      allowExpression: true,
      shape: paginationShape,
      oneOf: [
        {
          type: 'boolean',
          enum: [false],
        },
        {
          type: 'object',
          shape: paginationShape,
        },
      ],
      setter: {
        type: 'object',
        layout: 'compactObject',
        toggleable: true,
        toggleDefaultValue: { current: 1, pageSize: 10 },
        toggleOffValue: false,
        columns: [
          {
            key: 'current',
            label: '当前页',
            prop: { type: 'number', allowExpression: true },
            summary: { prefix: 'p:' },
          },
          {
            key: 'pageSize',
            label: '每页条数',
            prop: { type: 'number', allowExpression: true },
            summary: { prefix: 'size:' },
          },
          {
            key: 'total',
            label: '总数',
            prop: { type: 'number', default: 0, allowExpression: true },
            summary: { prefix: 'total:' },
          },
          {
            key: 'align',
            label: '对齐',
            placement: 'advanced',
            summary: true,
            prop: {
              type: 'enum',
              enum: ['start', 'center', 'end'],
              allowExpression: true,
            },
          },
          {
            key: 'placement',
            label: '位置',
            placement: 'advanced',
            summary: { prefix: 'pos:' },
            prop: {
              type: 'array',
              default: ['bottomEnd'],
              allowExpression: true,
              setter: 'textarea',
            },
          },
          {
            key: 'defaultCurrent',
            label: '默认页',
            placement: 'advanced',
            prop: { type: 'number', default: 1 },
          },
          {
            key: 'defaultPageSize',
            label: '默认条数',
            placement: 'advanced',
            prop: { type: 'number', default: 10 },
          },
          {
            key: 'pageSizeOptions',
            label: '条数选项',
            placement: 'advanced',
            prop: {
              type: 'array',
              default: [10, 20, 50, 100],
              allowExpression: true,
              setter: 'textarea',
            },
          },
          {
            key: 'showSizeChanger',
            label: '切换条数',
            placement: 'advanced',
            summary: true,
            prop: { type: 'any', allowExpression: true, setter: 'textarea' },
          },
          {
            key: 'showQuickJumper',
            label: '快速跳转',
            placement: 'advanced',
            summary: true,
            prop: { type: 'any', allowExpression: true, setter: 'textarea' },
          },
          {
            key: 'hideOnSinglePage',
            label: '单页隐藏',
            placement: 'advanced',
            summary: { hideDefault: true },
            prop: { type: 'boolean', default: false, allowExpression: true },
          },
          {
            key: 'showLessItems',
            label: '精简页码',
            placement: 'advanced',
            summary: { hideDefault: true },
            prop: { type: 'boolean', default: false, allowExpression: true },
          },
          {
            key: 'showTitle',
            label: '页码提示',
            placement: 'advanced',
            summary: { hideDefault: true },
            prop: { type: 'boolean', default: true, allowExpression: true },
          },
          {
            key: 'simple',
            label: '简洁模式',
            placement: 'advanced',
            summary: true,
            prop: { type: 'any', allowExpression: true, setter: 'textarea' },
          },
          {
            key: 'size',
            label: '尺寸',
            placement: 'advanced',
            summary: true,
            prop: {
              type: 'enum',
              enum: ['large', 'medium', 'small'],
              allowExpression: true,
            },
          },
          {
            key: 'disabled',
            label: '禁用',
            placement: 'advanced',
            summary: { hideDefault: true },
            prop: { type: 'boolean', default: false, allowExpression: true },
          },
          {
            key: 'responsive',
            label: '响应式',
            placement: 'advanced',
            summary: true,
            prop: { type: 'boolean', allowExpression: true },
          },
          {
            key: 'totalBoundaryShowSizeChanger',
            label: '条数切换阈值',
            placement: 'advanced',
            summary: { prefix: 'threshold:' },
            prop: { type: 'number', default: 50, allowExpression: true },
          },
          {
            key: 'showTotal',
            label: '总数渲染',
            placement: 'advanced',
            prop: { type: 'function', setter: 'textarea' },
          },
          {
            key: 'itemRender',
            label: '页码渲染',
            placement: 'advanced',
            prop: { type: 'function', setter: 'textarea' },
          },
          {
            key: 'classNames',
            label: '语义类名',
            placement: 'advanced',
            prop: { type: 'any', allowExpression: true, setter: 'textarea' },
          },
          {
            key: 'styles',
            label: '语义样式',
            placement: 'advanced',
            prop: { type: 'any', allowExpression: true, setter: 'textarea' },
          },
        ],
      },
    },
    rowSelection: {
      type: 'object',
      allowExpression: true,
      shape: rowSelectionShape,
      setter: {
        type: 'object',
        layout: 'compactObject',
        toggleable: true,
        toggleDefaultValue: { type: 'checkbox' },
        columns: [
          {
            key: 'type',
            label: '类型',
            prop: { type: 'enum', enum: ['checkbox', 'radio'], default: 'checkbox' },
            summary: { hideDefault: true },
          },
          {
            key: 'selectedRowKeys',
            label: '选中键',
            prop: {
              type: 'any',
              allowExpression: true,
              setter: 'expression',
            },
            summary: true,
          },
          {
            key: 'columnWidth',
            label: '列宽',
            placement: 'advanced',
            summary: { prefix: 'w:' },
            prop: { type: 'any', allowExpression: true },
          },
          {
            key: 'align',
            label: '对齐',
            placement: 'advanced',
            summary: true,
            prop: { type: 'enum', enum: ['left', 'center', 'right'], default: 'left' },
          },
          {
            key: 'fixed',
            label: '固定',
            placement: 'advanced',
            summary: true,
            prop: { type: 'boolean', allowExpression: true, default: false },
          },
          {
            key: 'preserveSelectedRowKeys',
            label: '保留选中',
            placement: 'advanced',
            summary: true,
            prop: { type: 'boolean', allowExpression: true, default: false },
          },
          {
            key: 'checkStrictly',
            label: '严格选择',
            placement: 'advanced',
            summary: { hideDefault: true },
            prop: { type: 'boolean', allowExpression: true, default: true },
          },
          {
            key: 'hideSelectAll',
            label: '隐藏全选',
            placement: 'advanced',
            summary: true,
            prop: { type: 'boolean', allowExpression: true, default: false },
          },
          {
            key: 'defaultSelectedRowKeys',
            label: '默认选中键',
            placement: 'advanced',
            prop: { type: 'any', allowExpression: true, setter: 'expression' },
          },
          {
            key: 'selections',
            label: '选择菜单',
            placement: 'advanced',
            summary: true,
            prop: { type: 'any', allowExpression: true, setter: 'textarea' },
          },
          {
            key: 'columnTitle',
            label: '列标题',
            placement: 'advanced',
            prop: { type: 'any', allowExpression: true, setter: 'textarea' },
          },
          {
            key: 'getCheckboxProps',
            label: '选择属性',
            placement: 'advanced',
            summary: true,
            prop: { type: 'any', allowExpression: true, setter: 'textarea' },
          },
          {
            key: 'getTitleCheckboxProps',
            label: '表头选择属性',
            placement: 'advanced',
            prop: { type: 'any', allowExpression: true, setter: 'textarea' },
          },
          {
            key: 'renderCell',
            label: '渲染选择框',
            placement: 'advanced',
            prop: { type: 'any', allowExpression: true, setter: 'textarea' },
          },
          {
            key: 'onCell',
            label: '单元格属性',
            placement: 'advanced',
            prop: { type: 'any', allowExpression: true, setter: 'textarea' },
          },
        ],
      },
    },
    editable: {
      type: 'object',
      allowExpression: true,
      description: '扩展字段：editingKey 等',
    },
  }),
  events: {
    onChange: {
      params: [
        { name: 'pagination', type: 'any' },
        { name: 'filters', type: 'any' },
        { name: 'sorter', type: 'any' },
        { name: 'extra', type: 'any' },
      ],
    },
    'rowSelection.onChange': {
      params: [
        { name: 'selectedRowKeys', type: 'any[]' },
        { name: 'selectedRows', type: 'any[]' },
        { name: 'info', type: 'any' },
      ],
    },
  },
  slots: {},
  children: {
    type: 'none',
  },
};
